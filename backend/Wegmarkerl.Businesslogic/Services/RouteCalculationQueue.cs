using System.Threading.Channels;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Businesslogic.Services;

public sealed class RouteCalculationQueue(
    IServiceScopeFactory scopeFactory,
    ISettingsStore settingsStore,
    IRoutingProviderResolver routingResolver,
    IMemoryCache cache,
    ILogger<RouteCalculationQueue> logger) : BackgroundService, IRouteCalculationQueue
{
    private const int WorkerCount = 4;

    private sealed class ActiveLegState(int routeVersion, CancellationTokenSource cts)
    {
        public int RouteVersion { get; } = routeVersion;
        public CancellationTokenSource Cts { get; } = cts;
        public bool PickedUp { get; set; }
    }

    private readonly Channel<RouteCalculationJob> _channel = Channel.CreateUnbounded<RouteCalculationJob>(
        new UnboundedChannelOptions { SingleReader = false, SingleWriter = false });

    private readonly object _stateLock = new();
    private readonly Dictionary<Guid, ActiveLegState> _activeLegs = new();
    private int _pendingCount;
    private TaskCompletionSource _idleTcs = CreateCompletedTcs();
    private CancellationToken _hostStoppingToken = CancellationToken.None;

    private static TaskCompletionSource CreateCompletedTcs()
    {
        var tcs = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        tcs.SetResult();
        return tcs;
    }

    public void Enqueue(RouteCalculationJob job)
    {
        ActiveLegState? superseded = null;

        lock (_stateLock)
        {
            if (_hostStoppingToken.IsCancellationRequested)
            {
                return;
            }

            if (_activeLegs.TryGetValue(job.LegId, out var existing))
            {
                if (existing.RouteVersion > job.ExpectedRouteVersion)
                {
                    return;
                }

                superseded = existing;
            }

            var linkedCts = _hostStoppingToken.CanBeCanceled
                ? CancellationTokenSource.CreateLinkedTokenSource(_hostStoppingToken)
                : new CancellationTokenSource();

            _activeLegs[job.LegId] = new ActiveLegState(job.ExpectedRouteVersion, linkedCts);

            if (_pendingCount == 0)
            {
                _idleTcs = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            }
            _pendingCount++;
        }

        if (superseded is not null)
        {
            SafeCancel(superseded.Cts);
            if (!superseded.PickedUp)
            {
                SafeDispose(superseded.Cts);
            }
        }
        _channel.Writer.TryWrite(job);
    }

    public void Cancel(Guid legId)
    {
        ActiveLegState? removed = null;

        lock (_stateLock)
        {
            if (_activeLegs.Remove(legId, out var existing))
            {
                removed = existing;
            }
        }

        if (removed is not null)
        {
            SafeCancel(removed.Cts);
            if (!removed.PickedUp)
            {
                SafeDispose(removed.Cts);
            }
        }
    }

    public void CancelMany(IEnumerable<Guid> legIds)
    {
        List<ActiveLegState>? removed = null;

        lock (_stateLock)
        {
            foreach (var legId in legIds)
            {
                if (_activeLegs.Remove(legId, out var existing))
                {
                    removed ??= [];
                    removed.Add(existing);
                }
            }
        }

        if (removed is not null)
        {
            foreach (var state in removed)
            {
                SafeCancel(state.Cts);
                if (!state.PickedUp)
                {
                    SafeDispose(state.Cts);
                }
            }
        }
    }

    public Task WaitForIdleAsync(CancellationToken cancellationToken = default)
    {
        Task idleTask;
        lock (_stateLock)
        {
            idleTask = _idleTcs.Task;
        }

        return idleTask.WaitAsync(cancellationToken);
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        lock (_stateLock)
        {
            _hostStoppingToken = stoppingToken;
        }

        using var stopRegistration = stoppingToken.Register(CancelAllActive);

        await RecoverPendingLegsAsync(stoppingToken);

        var workers = new Task[WorkerCount];
        for (var i = 0; i < WorkerCount; i++)
        {
            workers[i] = RunWorkerAsync(stoppingToken);
        }

        try
        {
            await Task.WhenAll(workers);
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            // Normal shutdown
        }
    }

    private async Task RunWorkerAsync(CancellationToken stoppingToken)
    {
        try
        {
            await foreach (var job in _channel.Reader.ReadAllAsync(stoppingToken))
            {
                await ProcessJobAsync(job, stoppingToken);
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            // Normal shutdown
        }
    }

    private async Task RecoverPendingLegsAsync(CancellationToken stoppingToken)
    {
        try
        {
            using var scope = scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<IWegmarkerlDbContext>();

            var pendingLegs = await db.TravelLegs
                .AsNoTracking()
                .Where(l => l.RoutingStatus == RouteCalculationStatus.Pending && !l.IsManualOverride)
                .Select(l => new
                {
                    l.Id,
                    l.RouteVersion,
                    l.Mode,
                    l.FromStopId,
                    l.ToStopId,
                    l.DepartureTime,
                    DayDate = l.TripDay != null ? l.TripDay.Date : null
                })
                .ToListAsync(stoppingToken);

            if (pendingLegs.Count == 0)
            {
                return;
            }

            var stopIds = pendingLegs
                .SelectMany(l => new[] { l.FromStopId, l.ToStopId })
                .Distinct()
                .ToList();

            var stopCoords = await db.TripStops
                .AsNoTracking()
                .Where(s => stopIds.Contains(s.Id))
                .Select(s => new { s.Id, s.Latitude, s.Longitude })
                .ToDictionaryAsync(s => s.Id, stoppingToken);

            var settingsVersion = settingsStore.Version;
            var orphanedLegIds = new List<Guid>();

            foreach (var leg in pendingLegs)
            {
                if (stopCoords.TryGetValue(leg.FromStopId, out var from) &&
                    stopCoords.TryGetValue(leg.ToStopId, out var to) &&
                    from.Latitude.HasValue && from.Longitude.HasValue &&
                    to.Latitude.HasValue && to.Longitude.HasValue)
                {
                    Enqueue(new RouteCalculationJob(
                        leg.Id,
                        leg.RouteVersion,
                        settingsVersion,
                        leg.Mode,
                        from.Latitude.Value,
                        from.Longitude.Value,
                        to.Latitude.Value,
                        to.Longitude.Value,
                        BypassCache: false,
                        DepartureTimeUtc: RoutingService.ResolveDepartureTimeUtc(
                            leg.Mode, leg.DepartureTime, leg.DayDate, from.Longitude.Value)));
                }
                else
                {
                    orphanedLegIds.Add(leg.Id);
                }
            }

            if (orphanedLegIds.Count > 0)
            {
                await db.TravelLegs
                    .Where(l => orphanedLegIds.Contains(l.Id) && l.RoutingStatus == RouteCalculationStatus.Pending)
                    .ExecuteUpdateAsync(s => s
                        .SetProperty(l => l.RoutingStatus, RouteCalculationStatus.None),
                        stoppingToken);
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            // Normal shutdown
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Failed to recover pending travel legs on startup.");
        }
    }

    private async Task ProcessJobAsync(RouteCalculationJob job, CancellationToken stoppingToken)
    {
        ActiveLegState? myState = null;

        try
        {
            lock (_stateLock)
            {
                if (!_activeLegs.TryGetValue(job.LegId, out var active) ||
                    active.RouteVersion != job.ExpectedRouteVersion)
                {
                    return;
                }

                active.PickedUp = true;
                myState = active;
            }

            var jobCt = myState.Cts.Token;
            if (jobCt.IsCancellationRequested || stoppingToken.IsCancellationRequested)
            {
                return;
            }

            var outcome = await ComputeOutcomeAsync(job, jobCt);
            if (outcome is null || jobCt.IsCancellationRequested || stoppingToken.IsCancellationRequested)
            {
                return;
            }

            if (!IsStillCurrent(job.LegId, job.ExpectedRouteVersion))
            {
                return;
            }

            await CommitOutcomeAsync(job, outcome, stoppingToken);
        }
        catch (OperationCanceledException)
        {
            // Leg was cancelled/superseded or host is shutting down. Do not touch DB.
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Unexpected error while calculating route for leg {LegId}.", job.LegId);
        }
        finally
        {
            CancellationTokenSource? toDispose = null;

            lock (_stateLock)
            {
                if (myState is not null &&
                    _activeLegs.TryGetValue(job.LegId, out var current) &&
                    ReferenceEquals(current, myState))
                {
                    _activeLegs.Remove(job.LegId);
                    toDispose = myState.Cts;
                }
                else if (myState is not null)
                {
                    toDispose = myState.Cts;
                }

                _pendingCount--;
                if (_pendingCount <= 0)
                {
                    _pendingCount = 0;
                    _idleTcs.TrySetResult();
                }
            }

            SafeDispose(toDispose);
        }
    }

    private sealed record RouteOutcome(
        bool UpdateEstimates,
        int? DurationMinutes,
        int? DistanceMeters,
        string? RouteGeoJson,
        DateTimeOffset? RouteComputedAt,
        RouteCalculationStatus Status);

    private async Task<RouteOutcome?> ComputeOutcomeAsync(RouteCalculationJob job, CancellationToken jobCt)
    {
        RuntimeSettings settings;
        long activeSettingsVersion;
        IRoutingProvider? provider;
        string providerBaseUrl;
        string? providerApiKey;

        try
        {
            settings = await settingsStore.GetAsync(jobCt);
            activeSettingsVersion = settingsStore.Version;
            (provider, providerBaseUrl, providerApiKey) = RoutingService.ResolveProviderForMode(routingResolver, settings, job.Mode);
        }
        catch (OperationCanceledException) when (jobCt.IsCancellationRequested)
        {
            return null;
        }
        catch
        {
            return BuildFallbackOrNoneOutcome(job, RouteCalculationStatus.Fallback, RouteCalculationStatus.Fallback);
        }

        if (provider is null)
        {
            return BuildFallbackOrNoneOutcome(job, RouteCalculationStatus.Fallback, RouteCalculationStatus.None);
        }

        var isGoogle = string.Equals(provider.ProviderKey, RoutingService.GoogleProviderKey, StringComparison.OrdinalIgnoreCase);

        // Check in-memory route cache for non-Google providers unless explicitly bypassed.
        string? cacheKey = null;
        if (!isGoogle)
        {
            cacheKey = RoutingService.BuildRouteCacheKey(
                activeSettingsVersion,
                provider.ProviderKey,
                job.Mode,
                job.FromLat,
                job.FromLon,
                job.ToLat,
                job.ToLon,
                job.DepartureTimeUtc);

            if (!job.BypassCache && cache.TryGetValue(cacheKey, out RouteResult? cached) && cached is not null)
            {
                return new RouteOutcome(
                    UpdateEstimates: true,
                    DurationMinutes: cached.DurationMinutes,
                    DistanceMeters: cached.DistanceMeters,
                    RouteGeoJson: cached.RouteGeoJson,
                    RouteComputedAt: DateTimeOffset.UtcNow,
                    Status: RouteCalculationStatus.Calculated);
            }
        }

        try
        {
            var result = await provider.CalculateRouteAsync(
                new RouteRequest(
                    job.FromLat,
                    job.FromLon,
                    job.ToLat,
                    job.ToLon,
                    job.Mode,
                    providerBaseUrl,
                    providerApiKey,
                    job.DepartureTimeUtc),
                jobCt);

            if (jobCt.IsCancellationRequested)
            {
                return null;
            }

            if (result is not null)
            {
                // Guard against admin switching away from Google mid-flight (Google ToS compliance).
                if (isGoogle && settingsStore.Version != activeSettingsVersion)
                {
                    var latestSettings = await settingsStore.GetAsync(jobCt);
                    if (!string.Equals(latestSettings.RoutingProvider, RoutingService.GoogleProviderKey, StringComparison.OrdinalIgnoreCase))
                    {
                        return BuildFallbackOrNoneOutcome(job, RouteCalculationStatus.Fallback, RouteCalculationStatus.None);
                    }
                }

                if (cacheKey is not null)
                {
                    RoutingService.StoreCachedRoute(cache, cacheKey, result);
                }

                var geoJson = isGoogle && result.RouteGeoJson is not null
                    ? RouteGeometry.TagProvider(result.RouteGeoJson, RoutingService.GoogleProviderKey)
                    : result.RouteGeoJson;

                return new RouteOutcome(
                    UpdateEstimates: true,
                    DurationMinutes: result.DurationMinutes,
                    DistanceMeters: result.DistanceMeters,
                    RouteGeoJson: geoJson,
                    RouteComputedAt: DateTimeOffset.UtcNow,
                    Status: RouteCalculationStatus.Calculated);
            }

            return BuildFallbackOrNoneOutcome(job, RouteCalculationStatus.Fallback, RouteCalculationStatus.Fallback);
        }
        catch (OperationCanceledException) when (jobCt.IsCancellationRequested)
        {
            return null;
        }
        catch
        {
            return BuildFallbackOrNoneOutcome(job, RouteCalculationStatus.Fallback, RouteCalculationStatus.Fallback);
        }
    }

    private static RouteOutcome BuildFallbackOrNoneOutcome(
        RouteCalculationJob job,
        RouteCalculationStatus roadStatus,
        RouteCalculationStatus nonRoadStatus)
    {
        if (RoutingService.IsRoadMode(job.Mode))
        {
            var (duration, distance) = RoutingService.ComputeStraightLineEstimate(
                job.Mode, job.FromLat, job.FromLon, job.ToLat, job.ToLon);
            return new RouteOutcome(
                UpdateEstimates: true,
                DurationMinutes: duration,
                DistanceMeters: distance,
                RouteGeoJson: null,
                RouteComputedAt: null,
                Status: roadStatus);
        }

        return new RouteOutcome(
            UpdateEstimates: false,
            DurationMinutes: null,
            DistanceMeters: null,
            RouteGeoJson: null,
            RouteComputedAt: null,
            Status: nonRoadStatus);
    }

    private async Task CommitOutcomeAsync(
        RouteCalculationJob job,
        RouteOutcome outcome,
        CancellationToken stoppingToken)
    {
        using var scope = scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<IWegmarkerlDbContext>();

        if (outcome.UpdateEstimates)
        {
            await db.TravelLegs
                .Where(l =>
                    l.Id == job.LegId &&
                    l.RouteVersion == job.ExpectedRouteVersion &&
                    !l.IsManualOverride &&
                    l.Mode == job.Mode)
                .ExecuteUpdateAsync(s => s
                    .SetProperty(l => l.DurationMinutes, outcome.DurationMinutes)
                    .SetProperty(l => l.DistanceMeters, outcome.DistanceMeters)
                    .SetProperty(l => l.RouteGeoJson, outcome.RouteGeoJson)
                    .SetProperty(l => l.RouteComputedAt, outcome.RouteComputedAt)
                    .SetProperty(l => l.RoutingStatus, outcome.Status),
                    stoppingToken);
        }
        else
        {
            await db.TravelLegs
                .Where(l =>
                    l.Id == job.LegId &&
                    l.RouteVersion == job.ExpectedRouteVersion &&
                    !l.IsManualOverride &&
                    l.Mode == job.Mode)
                .ExecuteUpdateAsync(s => s
                    .SetProperty(l => l.RouteGeoJson, outcome.RouteGeoJson)
                    .SetProperty(l => l.RouteComputedAt, outcome.RouteComputedAt)
                    .SetProperty(l => l.RoutingStatus, outcome.Status),
                    stoppingToken);
        }
    }

    private bool IsStillCurrent(Guid legId, int expectedRouteVersion)
    {
        lock (_stateLock)
        {
            return _activeLegs.TryGetValue(legId, out var current) &&
                   current.RouteVersion == expectedRouteVersion &&
                   !current.Cts.IsCancellationRequested;
        }
    }

    private void CancelAllActive()
    {
        List<ActiveLegState> all;
        lock (_stateLock)
        {
            all = _activeLegs.Values.ToList();
            _activeLegs.Clear();
        }

        foreach (var state in all)
        {
            SafeCancel(state.Cts);
            if (!state.PickedUp)
            {
                SafeDispose(state.Cts);
            }
        }
    }

    private static void SafeCancel(CancellationTokenSource? cts)
    {
        if (cts is null) return;
        try
        {
            cts.Cancel();
        }
        catch (ObjectDisposedException)
        {
        }
    }

    private static void SafeDispose(CancellationTokenSource? cts)
    {
        if (cts is null) return;
        try
        {
            cts.Dispose();
        }
        catch (ObjectDisposedException)
        {
        }
    }
}
