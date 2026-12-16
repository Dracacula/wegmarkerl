using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Businesslogic.Routing;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Wegmarkerl.Entities.Helpers;

namespace Wegmarkerl.Businesslogic.Services;

public sealed class RoutingService(
    IWegmarkerlDbContext db,
    ITripAuthorizationService auth,
    ISettingsStore settingsStore,
    IRoutingProviderResolver routingResolver,
    IMemoryCache? cache = null,
    IRouteCalculationQueue? routeQueue = null,
    RoutingCallBudget? callBudget = null,
    OutboundUrlOptions? urlOptions = null)
{
    public const string GoogleProviderKey = "google";
    public const string NoneProviderKey = "none";
    public const string MotisProviderKey = "motis";
    public const int MaxPublicBulkRecalculateLegs = 100;
    private static readonly TimeSpan RouteCacheDuration = TimeSpan.FromMinutes(20);

    public async Task<TravelLegDto> UpdateLegAsync(
        Guid tripId,
        Guid legId,
        Guid userId,
        UpdateLegRequest request,
        CancellationToken cancellationToken = default)
    {
        await auth.EnsureCanEditAsync(tripId, userId, cancellationToken);

        var leg = await db.TravelLegs
            .Include(l => l.TripDay)
            .FirstOrDefaultAsync(l => l.Id == legId && l.TripDay != null && l.TripDay.TripId == tripId, cancellationToken)
            ?? throw new NotFoundException("Travel leg not found.");

        var previousMode = leg.Mode;
        var previousDepartureTime = leg.DepartureTime;
        var wasManual = leg.IsManualOverride;

        leg.Mode = request.Mode;
        leg.IsManualOverride = request.IsManualOverride;
        leg.Carrier = request.Carrier;
        leg.LineOrFlightNumber = request.LineOrFlightNumber;
        leg.DepartureTime = request.DepartureTime;
        leg.ArrivalTime = request.ArrivalTime;
        leg.BookingRef = request.BookingRef;
        leg.Notes = request.Notes;

        RouteCalculationJob? pendingJob = null;
        var shouldCancelExisting = false;

        if (request.IsManualOverride)
        {
            leg.DurationMinutes = request.DurationMinutes;
            leg.DistanceMeters = request.DistanceMeters;
            leg.RoutingStatus = RouteCalculationStatus.Manual;
            leg.RouteVersion++;
            if (previousMode != request.Mode)
            {
                leg.RouteGeoJson = null;
                leg.RouteComputedAt = null;
            }
            else
            {
                ClearIfGoogleRouteExpired(leg);
            }
            shouldCancelExisting = true;
        }
        else if (request.ForceRecalculate ||
                 wasManual ||
                 previousMode != request.Mode ||
                 (leg.Mode is TravelMode.Transit or TravelMode.Train && previousDepartureTime != request.DepartureTime) ||
                 leg.RoutingStatus is RouteCalculationStatus.None or RouteCalculationStatus.Pending)
        {
            var stops = await db.TripStops
                .AsNoTracking()
                .Where(s => s.Id == leg.FromStopId || s.Id == leg.ToStopId)
                .ToDictionaryAsync(s => s.Id, cancellationToken);

            if (stops.TryGetValue(leg.FromStopId, out var fromStop) &&
                stops.TryGetValue(leg.ToStopId, out var toStop))
            {
                pendingJob = await PrepareLegForRouteAsync(
                    leg,
                    fromStop,
                    toStop,
                    cancellationToken,
                    bypassCache: request.ForceRecalculate,
                    budgetUserId: userId,
                    modeChanged: previousMode != request.Mode,
                    dayDate: leg.TripDay?.Date);
                shouldCancelExisting = pendingJob is null;
            }
            else
            {
                leg.DurationMinutes = null;
                leg.DistanceMeters = null;
                leg.RouteGeoJson = null;
                leg.RouteComputedAt = null;
                leg.RoutingStatus = RouteCalculationStatus.None;
                leg.RouteVersion++;
                shouldCancelExisting = true;
            }
        }

        await db.SaveChangesAsync(cancellationToken);

        if (pendingJob is not null)
        {
            routeQueue?.Enqueue(pendingJob);
        }
        else if (shouldCancelExisting)
        {
            routeQueue?.Cancel(leg.Id);
        }

        return DtoMapper.ToDto(leg);
    }

    public async Task<IReadOnlyList<TravelLegDto>> RecalculateDayLegsAsync(
        Guid tripId,
        Guid dayId,
        Guid userId,
        CancellationToken cancellationToken = default,
        string? onlyProvider = null)
    {
        if (onlyProvider is not null && onlyProvider != GoogleProviderKey)
        {
            throw new ValidationException("onlyProvider supports only 'google'.");
        }

        await auth.EnsureCanEditAsync(tripId, userId, cancellationToken);

        var day = await db.TripDays
            .Include(d => d.Stops)
            .Include(d => d.Legs)
            .FirstOrDefaultAsync(d => d.Id == dayId && d.TripId == tripId, cancellationToken)
            ?? throw new NotFoundException("Day not found.");

        var stopsById = day.Stops.ToDictionary(s => s.Id);
        var jobsToEnqueue = new List<RouteCalculationJob>();
        var legsToCancel = new List<Guid>();

        var candidates = day.Legs
            .Where(l => !l.IsManualOverride &&
                        (onlyProvider is null || RouteGeometry.IsFromProvider(l.RouteGeoJson, onlyProvider)))
            .Select(l => (Leg: l,
                From: stopsById.GetValueOrDefault(l.FromStopId),
                To: stopsById.GetValueOrDefault(l.ToStopId)))
            .Where(c => c.From is not null && c.To is not null)
            .ToList();

        // An explicit recalculation must never downgrade existing routes to straight lines, so the
        // whole day's provider calls are reserved up front or the request is refused unchanged.
        // Only legs that will actually make an outbound provider call to a non-trusted host consume permits.
        var settings = await settingsStore.GetAsync(cancellationToken);
        if (callBudget is not null)
        {
            var providerCallCount = 0;
            foreach (var c in candidates)
            {
                if (!c.From!.Latitude.HasValue || !c.From.Longitude.HasValue ||
                    !c.To!.Latitude.HasValue || !c.To.Longitude.HasValue)
                {
                    continue;
                }

                var (legProvider, legBaseUrl, _) = ResolveProviderForMode(routingResolver, settings, c.Leg.Mode);
                if (legProvider is not null && !IsTrustedLocalRouter(legProvider, legBaseUrl))
                {
                    providerCallCount++;
                }
            }

            if (providerCallCount > 0 && !callBudget.TryConsume(userId, providerCallCount))
            {
                throw new TooManyRequestsException("Routing limit reached. Try again in a minute.");
            }
        }

        foreach (var (leg, fromStop, toStop) in candidates)
        {
            var job = await PrepareLegForRouteAsync(
                leg,
                fromStop!,
                toStop!,
                cancellationToken,
                bypassCache: onlyProvider is null,
                permitsReserved: true,
                dayDate: day.Date);

            if (job is not null)
            {
                jobsToEnqueue.Add(job);
            }
            else
            {
                legsToCancel.Add(leg.Id);
            }
        }

        foreach (var leg in day.Legs)
        {
            ClearIfGoogleRouteExpired(leg);
        }

        await db.SaveChangesAsync(cancellationToken);

        if (legsToCancel.Count > 0)
        {
            routeQueue?.CancelMany(legsToCancel);
        }

        foreach (var job in jobsToEnqueue)
        {
            routeQueue?.Enqueue(job);
        }

        var stopIndex = day.Stops.OrderBy(s => s.SortOrder).Select((s, i) => (s.Id, i)).ToDictionary(x => x.Id, x => x.i);
        return day.Legs
            .OrderBy(l => stopIndex.TryGetValue(l.FromStopId, out var idx) ? idx : int.MaxValue)
            .Select(l => DtoMapper.ToDto(l))
            .ToList();
    }

    /// <summary>
    /// Admin bulk recalculation across all trips (either retrying only <see cref="RouteCalculationStatus.Fallback"/>
    /// legs or refreshing every non-manual routable leg). Caps public fair-use providers at
    /// <see cref="MaxPublicBulkRecalculateLegs"/> per trigger; trusted self-hosted routers are uncapped.
    /// </summary>
    public async Task<BulkRouteRecalculateResponse> RecalculateAllTripsAsync(
        bool onlyFallback = true,
        CancellationToken cancellationToken = default)
    {
        var settings = await settingsStore.GetAsync(cancellationToken);

        var query = db.TravelLegs
            .Include(l => l.TripDay)
            .Where(l => !l.IsManualOverride);

        if (onlyFallback)
        {
            query = query.Where(l => l.RoutingStatus == RouteCalculationStatus.Fallback);
        }

        var legs = await query
            .OrderBy(l => l.TripDayId)
            .ThenBy(l => l.Id)
            .ToListAsync(cancellationToken);

        if (legs.Count == 0)
        {
            return new BulkRouteRecalculateResponse(0, 0, false);
        }

        var stopIds = legs.SelectMany(l => new[] { l.FromStopId, l.ToStopId }).Distinct().ToList();
        var stopsById = await db.TripStops
            .AsNoTracking()
            .Where(s => stopIds.Contains(s.Id))
            .ToDictionaryAsync(s => s.Id, cancellationToken);

        var jobsToEnqueue = new List<RouteCalculationJob>();
        var legsToCancel = new List<Guid>();
        var publicQueued = 0;
        var skipped = 0;
        var truncated = false;

        foreach (var leg in legs)
        {
            if (!stopsById.TryGetValue(leg.FromStopId, out var fromStop) ||
                !stopsById.TryGetValue(leg.ToStopId, out var toStop) ||
                !fromStop.Latitude.HasValue || !fromStop.Longitude.HasValue ||
                !toStop.Latitude.HasValue || !toStop.Longitude.HasValue)
            {
                skipped++;
                continue;
            }

            var (provider, baseUrl, _) = ResolveProviderForMode(routingResolver, settings, leg.Mode);
            if (provider is null)
            {
                skipped++;
                continue;
            }

            var isTrustedLocal = IsTrustedLocalRouter(provider, baseUrl);
            if (!isTrustedLocal)
            {
                if (publicQueued >= MaxPublicBulkRecalculateLegs ||
                    (callBudget is not null && !callBudget.TryConsume(userId: null, count: 1)))
                {
                    truncated = true;
                    skipped++;
                    continue;
                }
            }

            var job = await PrepareLegForRouteAsync(
                leg,
                fromStop,
                toStop,
                cancellationToken,
                bypassCache: true,
                permitsReserved: true,
                dayDate: leg.TripDay?.Date);

            if (job is not null)
            {
                jobsToEnqueue.Add(job);
                if (!isTrustedLocal)
                {
                    publicQueued++;
                }
            }
            else
            {
                legsToCancel.Add(leg.Id);
            }
        }

        await db.SaveChangesAsync(cancellationToken);

        if (legsToCancel.Count > 0)
        {
            routeQueue?.CancelMany(legsToCancel);
        }

        foreach (var job in jobsToEnqueue)
        {
            routeQueue?.Enqueue(job);
        }

        return new BulkRouteRecalculateResponse(jobsToEnqueue.Count, skipped, truncated);
    }

    /// <summary>
    /// Synchronously prepares a travel leg for deferred route calculation without making any
    /// outbound HTTP calls. Returns a <see cref="RouteCalculationJob"/> to enqueue after
    /// <c>SaveChangesAsync</c>, or <c>null</c> if the leg was already resolved locally/from cache.
    /// </summary>
    public async Task<RouteCalculationJob?> PrepareLegForRouteAsync(
        TravelLeg leg,
        TripStop fromStop,
        TripStop toStop,
        CancellationToken cancellationToken = default,
        bool bypassCache = false,
        Guid? budgetUserId = null,
        bool permitsReserved = false,
        bool modeChanged = false,
        DateOnly? dayDate = null)
    {
        leg.RouteVersion++;

        if (leg.IsManualOverride)
        {
            leg.RoutingStatus = RouteCalculationStatus.Manual;
            ClearIfGoogleRouteExpired(leg);
            return null;
        }

        if (!fromStop.Latitude.HasValue || !fromStop.Longitude.HasValue ||
            !toStop.Latitude.HasValue || !toStop.Longitude.HasValue)
        {
            leg.DurationMinutes = null;
            leg.DistanceMeters = null;
            leg.RouteGeoJson = null;
            leg.RouteComputedAt = null;
            leg.RoutingStatus = RouteCalculationStatus.None;
            return null;
        }

        RuntimeSettings settings;
        long settingsVersion;
        IRoutingProvider? provider;
        string providerBaseUrl;

        try
        {
            settings = await settingsStore.GetAsync(cancellationToken);
            settingsVersion = settingsStore.Version;
            (provider, providerBaseUrl, _) = ResolveProviderForMode(routingResolver, settings, leg.Mode);
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            throw;
        }
        catch
        {
            if (IsRoadMode(leg.Mode))
            {
                ApplyStraightLineFallback(leg, fromStop, toStop);
                leg.RoutingStatus = RouteCalculationStatus.Fallback;
            }
            else
            {
                ClearIfGoogleRouteExpired(leg);
                leg.RoutingStatus = RouteCalculationStatus.Fallback;
            }
            return null;
        }

        if (provider is null)
        {
            if (IsRoadMode(leg.Mode))
            {
                ApplyStraightLineFallback(leg, fromStop, toStop);
                leg.RoutingStatus = RouteCalculationStatus.Fallback;
            }
            else
            {
                ClearUnsupportedModeRoute(leg, clearEstimates: modeChanged);
                leg.RoutingStatus = RouteCalculationStatus.None;
            }
            return null;
        }

        var isGoogle = string.Equals(provider.ProviderKey, GoogleProviderKey, StringComparison.OrdinalIgnoreCase);
        var departureTimeUtc = ResolveDepartureTimeUtc(leg.Mode, leg.DepartureTime, dayDate, fromStop.Longitude.Value);

        if (!bypassCache && !isGoogle && cache is not null)
        {
            var cacheKey = BuildRouteCacheKey(
                settingsVersion,
                provider.ProviderKey,
                leg.Mode,
                fromStop.Latitude.Value,
                fromStop.Longitude.Value,
                toStop.Latitude.Value,
                toStop.Longitude.Value,
                departureTimeUtc);

            if (cache.TryGetValue(cacheKey, out RouteResult? cached) && cached is not null)
            {
                leg.DurationMinutes = cached.DurationMinutes;
                leg.DistanceMeters = cached.DistanceMeters;
                leg.RouteGeoJson = cached.RouteGeoJson;
                leg.RouteComputedAt = DateTimeOffset.UtcNow;
                leg.RoutingStatus = RouteCalculationStatus.Calculated;
                return null;
            }
        }

        // Provider calls draw on the instance-wide budget and, for edits, the editing user's budget
        // (cache hits above and trusted self-hosted routers are free). Once spent, fall back
        // exactly as if the provider had failed so the edit still goes through.
        if (!permitsReserved && !IsTrustedLocalRouter(provider, providerBaseUrl) && callBudget is not null && !callBudget.TryConsume(budgetUserId))
        {
            ApplyProviderFailureFallback(leg, fromStop, toStop);
            return null;
        }

        // If no background queue is wired (e.g., direct unit-test instantiation), calculate inline.
        if (routeQueue is null)
        {
            await PopulateRouteAsync(leg, fromStop, toStop, cancellationToken, modeChanged, dayDate);
            return null;
        }

        // Clear any stale or forbidden provider geometry immediately, keep an immediate Haversine
        // placeholder for road modes, and mark Pending so the background worker computes the route.
        leg.RouteGeoJson = null;
        leg.RouteComputedAt = null;
        if (IsRoadMode(leg.Mode))
        {
            ApplyStraightLineFallback(leg, fromStop, toStop);
        }

        leg.RoutingStatus = RouteCalculationStatus.Pending;
        return new RouteCalculationJob(
            leg.Id,
            leg.RouteVersion,
            settingsVersion,
            leg.Mode,
            fromStop.Latitude.Value,
            fromStop.Longitude.Value,
            toStop.Latitude.Value,
            toStop.Longitude.Value,
            BypassCache: bypassCache,
            DepartureTimeUtc: departureTimeUtc);
    }

    public async Task PopulateRouteAsync(
        TravelLeg leg,
        TripStop fromStop,
        TripStop toStop,
        CancellationToken cancellationToken = default,
        bool modeChanged = false,
        DateOnly? dayDate = null)
    {
        if (leg.IsManualOverride)
        {
            leg.RoutingStatus = RouteCalculationStatus.Manual;
            ClearIfGoogleRouteExpired(leg);
            return;
        }

        if (!fromStop.Latitude.HasValue || !fromStop.Longitude.HasValue ||
            !toStop.Latitude.HasValue || !toStop.Longitude.HasValue)
        {
            leg.DurationMinutes = null;
            leg.DistanceMeters = null;
            leg.RouteGeoJson = null;
            leg.RouteComputedAt = null;
            leg.RoutingStatus = RouteCalculationStatus.None;
            return;
        }

        RuntimeSettings settings;
        IRoutingProvider? provider;
        string providerBaseUrl;
        string? providerApiKey;
        try
        {
            settings = await settingsStore.GetAsync(cancellationToken);
            (provider, providerBaseUrl, providerApiKey) = ResolveProviderForMode(routingResolver, settings, leg.Mode);
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            throw;
        }
        catch
        {
            if (IsRoadMode(leg.Mode))
            {
                ApplyStraightLineFallback(leg, fromStop, toStop);
            }
            else
            {
                ClearIfGoogleRouteExpired(leg);
            }
            leg.RoutingStatus = RouteCalculationStatus.Fallback;
            return;
        }

        if (provider is null)
        {
            if (IsRoadMode(leg.Mode))
            {
                ApplyStraightLineFallback(leg, fromStop, toStop);
                leg.RoutingStatus = RouteCalculationStatus.Fallback;
            }
            else
            {
                ClearUnsupportedModeRoute(leg, clearEstimates: modeChanged);
                leg.RoutingStatus = RouteCalculationStatus.None;
            }
            return;
        }

        var isGoogle = string.Equals(provider.ProviderKey, GoogleProviderKey, StringComparison.OrdinalIgnoreCase);

        try
        {
            var departureTimeUtc = ResolveDepartureTimeUtc(leg.Mode, leg.DepartureTime, dayDate, fromStop.Longitude.Value);
            var result = await provider.CalculateRouteAsync(
                new RouteRequest(
                    fromStop.Latitude.Value,
                    fromStop.Longitude.Value,
                    toStop.Latitude.Value,
                    toStop.Longitude.Value,
                    leg.Mode,
                    providerBaseUrl,
                    providerApiKey,
                    departureTimeUtc),
                cancellationToken);

            if (result is not null)
            {
                leg.DurationMinutes = result.DurationMinutes;
                leg.DistanceMeters = result.DistanceMeters;
                leg.RouteGeoJson = isGoogle && result.RouteGeoJson is not null
                    ? RouteGeometry.TagProvider(result.RouteGeoJson, GoogleProviderKey)
                    : result.RouteGeoJson;
                leg.RouteComputedAt = DateTimeOffset.UtcNow;
                leg.RoutingStatus = RouteCalculationStatus.Calculated;
            }
            else if (IsRoadMode(leg.Mode))
            {
                ApplyStraightLineFallback(leg, fromStop, toStop);
                leg.RoutingStatus = RouteCalculationStatus.Fallback;
            }
            else
            {
                ClearIfGoogleRouteExpired(leg);
                leg.RoutingStatus = RouteCalculationStatus.Fallback;
            }
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            throw;
        }
        catch
        {
            ApplyProviderFailureFallback(leg, fromStop, toStop);
        }
    }

    // Graceful fallback when routing provider is unavailable (or the user's call budget is spent);
    // a straight line at walking speed would be misleading for transit, so those keep their values.
    private static void ApplyProviderFailureFallback(TravelLeg leg, TripStop fromStop, TripStop toStop)
    {
        if (IsRoadMode(leg.Mode))
        {
            ApplyStraightLineFallback(leg, fromStop, toStop);
        }
        else
        {
            ClearIfGoogleRouteExpired(leg);
        }
        leg.RoutingStatus = RouteCalculationStatus.Fallback;
    }

    public static readonly TimeSpan GoogleRouteMaxAge = TimeSpan.FromDays(30);

    public static bool IsGoogleRouteExpired(TravelLeg leg, DateTimeOffset now)
    {
        if (!RouteGeometry.IsFromProvider(leg.RouteGeoJson, GoogleProviderKey))
        {
            return false;
        }

        return !leg.RouteComputedAt.HasValue || (now - leg.RouteComputedAt.Value) > GoogleRouteMaxAge;
    }

    public static bool ClearIfGoogleRouteExpired(TravelLeg leg, DateTimeOffset? now = null)
    {
        if (!IsGoogleRouteExpired(leg, now ?? DateTimeOffset.UtcNow))
        {
            return false;
        }

        leg.RouteGeoJson = null;
        leg.RouteComputedAt = null;
        return true;
    }

    internal static (IRoutingProvider? Provider, string BaseUrl, string? ApiKey) ResolveProviderForMode(
        IRoutingProviderResolver resolver,
        RuntimeSettings settings,
        TravelMode mode)
    {
        var isGoogleConfigured = string.Equals(settings.RoutingProvider, GoogleProviderKey, StringComparison.OrdinalIgnoreCase);
        if (mode is TravelMode.Transit or TravelMode.Train)
        {
            if (isGoogleConfigured)
            {
                var google = resolver.Resolve(GoogleProviderKey);
                if (google.SupportsMode(mode))
                {
                    return (google, settings.RoutingBaseUrl, settings.GoogleApiKey);
                }
            }

            if (string.Equals(settings.TransitRoutingProvider, MotisProviderKey, StringComparison.OrdinalIgnoreCase) &&
                !string.IsNullOrWhiteSpace(settings.TransitRoutingBaseUrl))
            {
                var motis = resolver.Resolve(MotisProviderKey);
                if (motis.SupportsMode(mode))
                {
                    return (motis, settings.TransitRoutingBaseUrl, null);
                }
            }

            return (null, string.Empty, null);
        }

        if (string.Equals(settings.RoutingProvider, NoneProviderKey, StringComparison.OrdinalIgnoreCase))
        {
            return (null, string.Empty, null);
        }

        var roadProvider = resolver.Resolve(settings.RoutingProvider);
        if (!roadProvider.SupportsMode(mode))
        {
            return (null, string.Empty, null);
        }

        var isGoogle = string.Equals(roadProvider.ProviderKey, GoogleProviderKey, StringComparison.OrdinalIgnoreCase);
        return (roadProvider, settings.RoutingBaseUrl, isGoogle ? settings.GoogleApiKey : settings.RoutingApiKey);
    }

    private bool IsTrustedLocalRouter(IRoutingProvider provider, string baseUrl) =>
        !string.Equals(provider.ProviderKey, GoogleProviderKey, StringComparison.OrdinalIgnoreCase) &&
        urlOptions?.IsTrustedHostUrl(baseUrl) == true;

    public static TravelMode InferDefaultMode(TripStop? fromStop, TripStop? toStop)
    {
        if (fromStop?.Latitude is not { } fLat || fromStop.Longitude is not { } fLon ||
            toStop?.Latitude is not { } tLat || toStop.Longitude is not { } tLon)
        {
            return TravelMode.Walk;
        }

        var meters = ComputeHaversineMeters(fLat, fLon, tLat, tLon);
        return meters switch
        {
            <= 3_000 => TravelMode.Walk,
            <= 300_000 => TravelMode.Car,
            _ => TravelMode.Flight
        };
    }

    internal static bool IsRoadMode(TravelMode mode) =>
        mode is TravelMode.Walk or TravelMode.Bike or TravelMode.Car;

    private static void ClearUnsupportedModeRoute(TravelLeg leg, bool clearEstimates)
    {
        leg.RouteGeoJson = null;
        leg.RouteComputedAt = null;
        if (clearEstimates)
        {
            leg.DurationMinutes = null;
            leg.DistanceMeters = null;
        }
    }

    /// <summary>
    /// Converts a leg's wall-clock <see cref="TravelLeg.DepartureTime"/> into an approximate UTC
    /// instant using the origin stop's longitude-derived timezone offset (coarse approximation;
    /// ignores DST and political timezone boundaries, avoiding a timezone database dependency).
    /// Returns <c>null</c> for non-transit modes or past times.
    /// </summary>
    public static DateTimeOffset? ResolveDepartureTimeUtc(
        TravelMode mode,
        TimeOnly? departureTime,
        DateOnly? dayDate,
        double fromLongitude,
        DateTimeOffset? nowUtc = null)
    {
        if (mode is not (TravelMode.Transit or TravelMode.Train) || !departureTime.HasValue)
        {
            return null;
        }

        var now = nowUtc ?? DateTimeOffset.UtcNow;
        var offsetHours = Math.Clamp((int)Math.Round(fromLongitude / 15.0, MidpointRounding.AwayFromZero), -12, 14);
        var offset = TimeSpan.FromHours(offsetHours);

        if (dayDate.HasValue)
        {
            var scheduled = new DateTimeOffset(dayDate.Value.ToDateTime(departureTime.Value), offset).ToUniversalTime();
            return scheduled > now ? scheduled : null;
        }

        var localDate = DateOnly.FromDateTime(now.ToOffset(offset).DateTime);
        var candidate = new DateTimeOffset(localDate.ToDateTime(departureTime.Value), offset).ToUniversalTime();
        if (candidate > now)
        {
            return candidate;
        }

        return new DateTimeOffset(localDate.AddDays(1).ToDateTime(departureTime.Value), offset).ToUniversalTime();
    }

    public static string BuildRouteCacheKey(
        long settingsVersion,
        string providerKey,
        TravelMode mode,
        double fromLat,
        double fromLon,
        double toLat,
        double toLon,
        DateTimeOffset? departureTimeUtc = null)
    {
        var depSuffix = departureTimeUtc.HasValue
            ? $":{departureTimeUtc.Value.ToUniversalTime().ToString("yyyyMMddHHmm", CultureInfo.InvariantCulture)}"
            : string.Empty;
        return string.Create(
            CultureInfo.InvariantCulture,
            $"route:{settingsVersion}:{providerKey.ToLowerInvariant()}:{mode}:{Math.Round(fromLat, 4):F4},{Math.Round(fromLon, 4):F4}->{Math.Round(toLat, 4):F4},{Math.Round(toLon, 4):F4}{depSuffix}");
    }

    internal static void StoreCachedRoute(IMemoryCache cache, string key, RouteResult result)
    {
        cache.Set(key, result, new MemoryCacheEntryOptions
        {
            AbsoluteExpirationRelativeToNow = RouteCacheDuration,
            Size = 1
        });
    }

    internal static (int DurationMinutes, int DistanceMeters) ComputeStraightLineEstimate(
        TravelMode mode,
        double fromLat,
        double fromLon,
        double toLat,
        double toLon)
    {
        var meters = ComputeHaversineMeters(fromLat, fromLon, toLat, toLon);
        var speedMetersPerMin = mode switch
        {
            TravelMode.Walk => 80.0,
            TravelMode.Bike => 250.0,
            TravelMode.Car => 800.0,
            _ => 80.0
        };

        return (
            Math.Max(1, (int)Math.Ceiling(meters / speedMetersPerMin)),
            (int)Math.Round(meters));
    }

    private static void ApplyStraightLineFallback(TravelLeg leg, TripStop fromStop, TripStop toStop)
    {
        var (duration, distance) = ComputeStraightLineEstimate(
            leg.Mode,
            fromStop.Latitude!.Value,
            fromStop.Longitude!.Value,
            toStop.Latitude!.Value,
            toStop.Longitude!.Value);

        leg.DistanceMeters = distance;
        leg.DurationMinutes = duration;
        leg.RouteGeoJson = null;
        leg.RouteComputedAt = null;
    }

    internal static double ComputeHaversineMeters(double lat1, double lon1, double lat2, double lon2)
    {
        const double r = 6371000.0;
        var dLat = (lat2 - lat1) * Math.PI / 180.0;
        var dLon = (lon2 - lon1) * Math.PI / 180.0;
        var a = Math.Sin(dLat / 2) * Math.Sin(dLat / 2) +
                Math.Cos(lat1 * Math.PI / 180.0) * Math.Cos(lat2 * Math.PI / 180.0) *
                Math.Sin(dLon / 2) * Math.Sin(dLon / 2);
        return r * 2 * Math.Atan2(Math.Sqrt(a), Math.Sqrt(1 - a));
    }
}
