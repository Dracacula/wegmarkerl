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
    RoutingCallBudget? callBudget = null)
{
    public const string GoogleProviderKey = "google";
    public const string NoneProviderKey = "none";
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
            ClearIfGoogleRouteExpired(leg);
            shouldCancelExisting = true;
        }
        else if (wasManual ||
                 previousMode != request.Mode ||
                 leg.RoutingStatus is RouteCalculationStatus.None or RouteCalculationStatus.Pending)
        {
            var stops = await db.TripStops
                .AsNoTracking()
                .Where(s => s.Id == leg.FromStopId || s.Id == leg.ToStopId)
                .ToDictionaryAsync(s => s.Id, cancellationToken);

            if (stops.TryGetValue(leg.FromStopId, out var fromStop) &&
                stops.TryGetValue(leg.ToStopId, out var toStop))
            {
                pendingJob = await PrepareLegForRouteAsync(leg, fromStop, toStop, cancellationToken, budgetUserId: userId);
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
        var settings = await settingsStore.GetAsync(cancellationToken);
        var callsProvider = !string.Equals(settings.RoutingProvider, NoneProviderKey, StringComparison.OrdinalIgnoreCase);
        if (callsProvider && callBudget is not null && !callBudget.TryConsume(userId, candidates.Count))
        {
            throw new TooManyRequestsException("Routing limit reached. Try again in a minute.");
        }

        foreach (var (leg, fromStop, toStop) in candidates)
        {
            var job = await PrepareLegForRouteAsync(
                leg,
                fromStop!,
                toStop!,
                cancellationToken,
                bypassCache: onlyProvider is null,
                permitsReserved: true);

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
        bool permitsReserved = false)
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
        IRoutingProvider provider;

        try
        {
            settings = await settingsStore.GetAsync(cancellationToken);
            settingsVersion = settingsStore.Version;

            if (string.Equals(settings.RoutingProvider, NoneProviderKey, StringComparison.OrdinalIgnoreCase))
            {
                if (IsRoadMode(leg.Mode))
                {
                    ApplyStraightLineFallback(leg, fromStop, toStop);
                    leg.RoutingStatus = RouteCalculationStatus.Fallback;
                }
                else
                {
                    if (RouteGeometry.IsFromProvider(leg.RouteGeoJson, GoogleProviderKey))
                    {
                        leg.RouteGeoJson = null;
                        leg.RouteComputedAt = null;
                    }
                    leg.RoutingStatus = RouteCalculationStatus.None;
                }
                return null;
            }

            provider = routingResolver.Resolve(settings.RoutingProvider);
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

        var isGoogle = string.Equals(provider.ProviderKey, GoogleProviderKey, StringComparison.OrdinalIgnoreCase);
        if (!provider.SupportsMode(leg.Mode))
        {
            if (!isGoogle && RouteGeometry.IsFromProvider(leg.RouteGeoJson, GoogleProviderKey))
            {
                leg.RouteGeoJson = null;
                leg.RouteComputedAt = null;
            }
            else
            {
                ClearIfGoogleRouteExpired(leg);
            }
            leg.RoutingStatus = RouteCalculationStatus.None;
            return null;
        }

        if (!bypassCache && !isGoogle && cache is not null)
        {
            var cacheKey = BuildRouteCacheKey(
                settingsVersion,
                provider.ProviderKey,
                leg.Mode,
                fromStop.Latitude.Value,
                fromStop.Longitude.Value,
                toStop.Latitude.Value,
                toStop.Longitude.Value);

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
        // (cache hits above are free). Once spent, fall back exactly as if the provider had failed so
        // the edit still goes through.
        if (!permitsReserved && callBudget is not null && !callBudget.TryConsume(budgetUserId))
        {
            ApplyProviderFailureFallback(leg, fromStop, toStop);
            return null;
        }

        // If no background queue is wired (e.g., direct unit-test instantiation), calculate inline.
        if (routeQueue is null)
        {
            await PopulateRouteAsync(leg, fromStop, toStop, cancellationToken);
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
            toStop.Longitude.Value);
    }

    public async Task PopulateRouteAsync(
        TravelLeg leg,
        TripStop fromStop,
        TripStop toStop,
        CancellationToken cancellationToken = default)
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
        IRoutingProvider provider;
        try
        {
            settings = await settingsStore.GetAsync(cancellationToken);
            if (string.Equals(settings.RoutingProvider, NoneProviderKey, StringComparison.OrdinalIgnoreCase))
            {
                if (IsRoadMode(leg.Mode))
                {
                    ApplyStraightLineFallback(leg, fromStop, toStop);
                    leg.RoutingStatus = RouteCalculationStatus.Fallback;
                }
                else
                {
                    if (RouteGeometry.IsFromProvider(leg.RouteGeoJson, GoogleProviderKey))
                    {
                        leg.RouteGeoJson = null;
                        leg.RouteComputedAt = null;
                    }
                    leg.RoutingStatus = RouteCalculationStatus.None;
                }
                return;
            }
            provider = routingResolver.Resolve(settings.RoutingProvider);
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

        // OSM routers only handle road/path modes; Google also routes Transit/Train.
        // Unsupported modes (Flight/Custom, or Transit on OSM routers) keep their values.
        var isGoogle = string.Equals(provider.ProviderKey, GoogleProviderKey, StringComparison.OrdinalIgnoreCase);
        if (!provider.SupportsMode(leg.Mode))
        {
            // A Google line may not stay on a non-Google map; time and distance stay.
            if (!isGoogle && RouteGeometry.IsFromProvider(leg.RouteGeoJson, GoogleProviderKey))
            {
                leg.RouteGeoJson = null;
                leg.RouteComputedAt = null;
            }
            else
            {
                ClearIfGoogleRouteExpired(leg);
            }
            leg.RoutingStatus = RouteCalculationStatus.None;
            return;
        }

        try
        {
            var result = await provider.CalculateRouteAsync(
                new RouteRequest(
                    fromStop.Latitude.Value,
                    fromStop.Longitude.Value,
                    toStop.Latitude.Value,
                    toStop.Longitude.Value,
                    leg.Mode,
                    settings.RoutingBaseUrl,
                    isGoogle ? settings.GoogleApiKey : settings.RoutingApiKey),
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

    internal static bool IsRoadMode(TravelMode mode) =>
        mode is TravelMode.Walk or TravelMode.Bike or TravelMode.Car;

    internal static string BuildRouteCacheKey(
        long settingsVersion,
        string providerKey,
        TravelMode mode,
        double fromLat,
        double fromLon,
        double toLat,
        double toLon) =>
        string.Create(
            CultureInfo.InvariantCulture,
            $"route:{settingsVersion}:{providerKey.ToLowerInvariant()}:{mode}:{Math.Round(fromLat, 4):F4},{Math.Round(fromLon, 4):F4}->{Math.Round(toLat, 4):F4},{Math.Round(toLon, 4):F4}");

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

    private static double ComputeHaversineMeters(double lat1, double lon1, double lat2, double lon2)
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
