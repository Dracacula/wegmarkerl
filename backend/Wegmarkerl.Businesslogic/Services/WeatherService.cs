using System.Collections.Concurrent;
using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging;
using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.DTOs;

namespace Wegmarkerl.Businesslogic.Services;

public sealed record CachedWeatherEntry(
    LocationDayWeather? Forecast,
    DateTimeOffset FetchedAt,
    bool IsNegative);

public sealed class WeatherRequestCoalescer
{
    private readonly ConcurrentDictionary<string, Lazy<Task<CachedWeatherEntry>>> _inFlight = new(StringComparer.Ordinal);

    public async Task<CachedWeatherEntry> GetOrRunAsync(
        string key,
        Func<Task<CachedWeatherEntry>> factory,
        CancellationToken cancellationToken)
    {
        var lazy = _inFlight.GetOrAdd(key, static (k, state) =>
        {
            Lazy<Task<CachedWeatherEntry>>? self = null;
            self = new Lazy<Task<CachedWeatherEntry>>(
                async () =>
                {
                    try
                    {
                        return await state.Factory();
                    }
                    finally
                    {
                        state.Map.TryRemove(new KeyValuePair<string, Lazy<Task<CachedWeatherEntry>>>(k, self!));
                    }
                },
                LazyThreadSafetyMode.ExecutionAndPublication);
            return self;
        }, (Map: _inFlight, Factory: factory));

        return await lazy.Value.WaitAsync(cancellationToken);
    }
}

public sealed class WeatherService(
    IWegmarkerlDbContext db,
    ITripAuthorizationService auth,
    ISettingsStore settingsStore,
    IWeatherProviderResolver providerResolver,
    IMemoryCache cache,
    WeatherRequestCoalescer coalescer,
    DayWeatherRecorder recorder,
    ILogger<WeatherService> logger)
{
    private const int MaxBucketsPerDay = 6;
    private static readonly int[] TargetSlotHours = [6, 9, 12, 15, 18, 21];
    private static readonly TimeSpan PositiveCacheTtl = TimeSpan.FromMinutes(45);
    private static readonly TimeSpan NegativeCacheTtl = TimeSpan.FromMinutes(3);

    public async Task<DayWeatherDto> GetTripDayWeatherAsync(
        Guid tripId,
        Guid dayId,
        Guid userId,
        CancellationToken cancellationToken = default)
    {
        await auth.EnsureCanReadAsync(tripId, userId, cancellationToken);

        var day = await db.TripDays
            .AsNoTracking()
            .Include(d => d.Stops)
            .FirstOrDefaultAsync(d => d.Id == dayId && d.TripId == tripId, cancellationToken)
            ?? throw new NotFoundException("Day not found.");

        var weather = await BuildDayWeatherAsync(day.Date, OrderedStops(day), cancellationToken);
        await StoreSnapshotAsync(day, weather, cancellationToken);
        return weather;
    }

    public async Task<bool> IsProviderConfiguredAsync(CancellationToken cancellationToken = default)
    {
        var settings = await settingsStore.GetAsync(cancellationToken);
        if (string.Equals(settings.WeatherProvider, "disabled", StringComparison.OrdinalIgnoreCase))
        {
            return false;
        }

        var provider = providerResolver.Resolve(settings.WeatherProvider);
        return provider is not null && !(provider.RequiresApiKey && string.IsNullOrWhiteSpace(settings.WeatherApiKey));
    }

    // No authorization: for the background capture only, never for a user request.
    public async Task<bool> CaptureDayAsync(Guid dayId, CancellationToken cancellationToken = default)
    {
        var day = await db.TripDays
            .AsNoTracking()
            .Include(d => d.Stops)
            .FirstOrDefaultAsync(d => d.Id == dayId, cancellationToken);
        if (day is null)
        {
            return false;
        }

        var weather = await BuildDayWeatherAsync(day.Date, OrderedStops(day), cancellationToken);
        return await StoreSnapshotAsync(day, weather, cancellationToken);
    }

    private static List<TripStop> OrderedStops(TripDay day) => day.Stops.OrderBy(s => s.SortOrder).ToList();

    private Task<bool> StoreSnapshotAsync(TripDay day, DayWeatherDto weather, CancellationToken cancellationToken) =>
        weather is { Available: true, DaySummary: { } summary }
            ? recorder.RecordAsync(day.Id, day.Date, summary, cancellationToken)
            : Task.FromResult(false);

    public async Task<DayWeatherDto> GetSharedDayWeatherAsync(
        string token,
        Guid dayId,
        CancellationToken cancellationToken = default)
    {
        var share = await db.ShareLinks
            .AsNoTracking()
            .FirstOrDefaultAsync(s => s.Token == token, cancellationToken)
            ?? throw new NotFoundException("Share link not found.");

        if (!ShareScopeRules.IsActive(share, DateTimeOffset.UtcNow))
        {
            throw new NotFoundException("Share link is expired or revoked.");
        }

        var trip = await db.Trips
            .AsNoTracking()
            .Include(t => t.Days)
                .ThenInclude(d => d.Stops)
            .FirstOrDefaultAsync(t => t.Id == share.TripId, cancellationToken)
            ?? throw new NotFoundException("Trip not found.");

        var projection = ShareScopeRules.Project(trip, share);
        var projectedDay = projection.Days.FirstOrDefault(d => d.Day.Id == dayId)
            ?? throw new NotFoundException("Day not found in share scope.");

        var visibleStops = projectedDay.Stops.Select(ps => ps.Stop).ToList();
        return await BuildDayWeatherAsync(projectedDay.Day.Date, visibleStops, cancellationToken);
    }

    private async Task<DayWeatherDto> BuildDayWeatherAsync(
        DateOnly? date,
        IReadOnlyList<TripStop> orderedStops,
        CancellationToken cancellationToken)
    {
        var settings = await settingsStore.GetAsync(cancellationToken);
        var settingsVersion = settingsStore.Version;
        var providerKey = settings.WeatherProvider;
        var now = DateTimeOffset.UtcNow;

        if (string.Equals(providerKey, "disabled", StringComparison.OrdinalIgnoreCase))
        {
            return Unavailable(providerKey, date, now);
        }

        var provider = providerResolver.Resolve(providerKey);
        if (provider is null || date is null)
        {
            return Unavailable(providerKey, date, now);
        }

        if (provider.RequiresApiKey && string.IsNullOrWhiteSpace(settings.WeatherApiKey))
        {
            return Unavailable(provider.ProviderKey, date, now);
        }

        var geocodedStops = orderedStops
            .Where(s => s.Latitude.HasValue && s.Longitude.HasValue)
            .ToList();

        if (geocodedStops.Count == 0)
        {
            return Unavailable(provider.ProviderKey, date, now);
        }

        var (stopBuckets, uniqueBuckets) = AssignBuckets(geocodedStops);

        var baseUrl = settings.WeatherBaseUrl?.Trim() ?? string.Empty;
        var targetDate = date.Value;

        var fetchTasks = uniqueBuckets.Select(bucket =>
            FetchBucketAsync(
                settingsVersion,
                provider,
                baseUrl,
                settings.WeatherApiKey,
                bucket.Lat,
                bucket.Lng,
                targetDate,
                cancellationToken)).ToArray();

        var results = await Task.WhenAll(fetchTasks);
        var forecastByBucket = new Dictionary<(double Lat, double Lng), CachedWeatherEntry>(uniqueBuckets.Count);
        for (var i = 0; i < uniqueBuckets.Count; i++)
        {
            forecastByBucket[uniqueBuckets[i]] = results[i];
        }

        return ToDayWeather(provider.ProviderKey, targetDate, stopBuckets, forecastByBucket)
            ?? Unavailable(provider.ProviderKey, date, now);
    }

    private static (List<(TripStop Stop, (double Lat, double Lng) Bucket)> Stops, List<(double Lat, double Lng)> Unique)
        AssignBuckets(IReadOnlyList<TripStop> geocodedStops)
    {
        var stopBuckets = new List<(TripStop Stop, (double Lat, double Lng) Bucket)>(geocodedStops.Count);
        var uniqueBuckets = new List<(double Lat, double Lng)>(MaxBucketsPerDay);
        var seenBuckets = new HashSet<(double Lat, double Lng)>();

        foreach (var stop in geocodedStops)
        {
            var bucket = BucketCoordinates(stop.Latitude!.Value, stop.Longitude!.Value);
            stopBuckets.Add((stop, bucket));
            if (seenBuckets.Count < MaxBucketsPerDay && seenBuckets.Add(bucket))
            {
                uniqueBuckets.Add(bucket);
            }
        }

        return (stopBuckets, uniqueBuckets);
    }

    /// The day is summarised from the first stop that got a forecast; null when none did.
    private static DayWeatherDto? ToDayWeather(
        string providerKey,
        DateOnly date,
        IReadOnlyList<(TripStop Stop, (double Lat, double Lng) Bucket)> stopBuckets,
        IReadOnlyDictionary<(double Lat, double Lng), CachedWeatherEntry> forecastByBucket)
    {
        var stopsDto = new Dictionary<Guid, StopWeatherDto>();
        TripStop? anchorStop = null;
        CachedWeatherEntry? anchorEntry = null;

        foreach (var (stop, bucket) in stopBuckets)
        {
            if (!forecastByBucket.TryGetValue(bucket, out var entry) || entry.Forecast is null)
            {
                continue;
            }

            if (anchorStop is null)
            {
                anchorStop = stop;
                anchorEntry = entry;
            }

            stopsDto[stop.Id] = MatchStopWeather(entry.Forecast, stop.StartTime);
        }

        if (anchorStop is null || anchorEntry?.Forecast is null)
        {
            return null;
        }

        var anchorForecast = anchorEntry.Forecast;
        var daySummary = new DayWeatherSummaryDto(
            anchorForecast.Condition,
            anchorForecast.TempMinC,
            anchorForecast.TempMaxC,
            anchorForecast.PrecipitationProbability,
            anchorForecast.WindSpeedKmh,
            anchorStop.Title,
            ExtractDaytimeSlots(anchorForecast.Hours));

        return new DayWeatherDto(
            Available: true,
            Provider: providerKey,
            Date: date,
            FetchedAt: anchorEntry.FetchedAt,
            DaySummary: daySummary,
            Stops: stopsDto);
    }

    private async Task<CachedWeatherEntry> FetchBucketAsync(
        long settingsVersion,
        IWeatherProvider provider,
        string baseUrl,
        string? apiKey,
        double bucketLat,
        double bucketLng,
        DateOnly date,
        CancellationToken cancellationToken)
    {
        var cacheKey = BuildCacheKey(settingsVersion, provider.ProviderKey, baseUrl, bucketLat, bucketLng, date);

        if (cache.TryGetValue(cacheKey, out CachedWeatherEntry? cached) && cached is not null)
        {
            return cached;
        }

        return await coalescer.GetOrRunAsync(
            cacheKey,
            async () =>
            {
                if (cache.TryGetValue(cacheKey, out CachedWeatherEntry? existing) && existing is not null)
                {
                    return existing;
                }

                try
                {
                    var forecast = await provider.GetDayForecastAsync(
                        new WeatherRequest(bucketLat, bucketLng, date, baseUrl, apiKey),
                        CancellationToken.None);

                    var now = DateTimeOffset.UtcNow;
                    if (forecast is not null)
                    {
                        var positive = new CachedWeatherEntry(forecast, now, IsNegative: false);
                        cache.Set(cacheKey, positive, new MemoryCacheEntryOptions
                        {
                            AbsoluteExpirationRelativeToNow = PositiveCacheTtl,
                            Size = 1
                        });
                        return positive;
                    }

                    var negative = new CachedWeatherEntry(null, now, IsNegative: true);
                    cache.Set(cacheKey, negative, new MemoryCacheEntryOptions
                    {
                        AbsoluteExpirationRelativeToNow = NegativeCacheTtl,
                        Size = 1
                    });
                    return negative;
                }
                catch (Exception ex)
                {
                    logger.LogWarning(
                        ex,
                        "Weather fetch failed for provider {Provider} at ({Lat:F2},{Lng:F2}) on {Date}",
                        provider.ProviderKey,
                        bucketLat,
                        bucketLng,
                        date);

                    var negative = new CachedWeatherEntry(null, DateTimeOffset.UtcNow, IsNegative: true);
                    cache.Set(cacheKey, negative, new MemoryCacheEntryOptions
                    {
                        AbsoluteExpirationRelativeToNow = NegativeCacheTtl,
                        Size = 1
                    });
                    return negative;
                }
            },
            cancellationToken);
    }

    public static (double Lat, double Lng) BucketCoordinates(double latitude, double longitude)
    {
        var lat = Math.Round(latitude * 20.0, MidpointRounding.AwayFromZero) / 20.0;
        var lng = Math.Round(longitude * 20.0, MidpointRounding.AwayFromZero) / 20.0;
        if (lat == 0.0) lat = 0.0;
        if (lng == 0.0) lng = 0.0;
        return (lat, lng);
    }

    public static string BuildCacheKey(
        long settingsVersion,
        string providerKey,
        string baseUrl,
        double bucketLat,
        double bucketLng,
        DateOnly date) =>
        string.Create(
            CultureInfo.InvariantCulture,
            $"weather:{settingsVersion}:{providerKey}:{baseUrl}:{bucketLat:F2}:{bucketLng:F2}:{date:yyyy-MM-dd}");

    public static int RoundToNearestHour(TimeOnly time) =>
        time.Minute >= 30 ? Math.Min(23, time.Hour + 1) : time.Hour;

    public static IReadOnlyList<WeatherSlotDto> ExtractDaytimeSlots(IReadOnlyList<WeatherHourSlot> hours)
    {
        if (hours.Count == 0)
        {
            return [];
        }

        var ordered = hours.OrderBy(h => h.Hour).ToList();
        var byHour = new Dictionary<int, WeatherHourSlot>(ordered.Count);
        foreach (var slot in ordered)
        {
            byHour.TryAdd(slot.Hour, slot);
        }

        var isCoarseGrid = IsCoarseHourGrid(ordered);
        var usedHours = new HashSet<int>();
        var result = new List<WeatherSlotDto>(TargetSlotHours.Length);

        foreach (var targetHour in TargetSlotHours)
        {
            WeatherHourSlot? match = null;

            if (byHour.TryGetValue(targetHour, out var exact) && usedHours.Add(exact.Hour))
            {
                match = exact;
            }
            else if (isCoarseGrid)
            {
                match = ordered
                    .Where(h => Math.Abs(h.Hour - targetHour) <= 1 && !usedHours.Contains(h.Hour))
                    .OrderBy(h => Math.Abs(h.Hour - targetHour))
                    .ThenBy(h => h.Hour)
                    .FirstOrDefault();

                if (match is not null)
                {
                    usedHours.Add(match.Hour);
                }
            }

            if (match is not null)
            {
                result.Add(new WeatherSlotDto(
                    match.Hour,
                    match.TemperatureC,
                    match.FeelsLikeC,
                    match.Condition,
                    match.PrecipitationProbability,
                    match.WindSpeedKmh));
            }
        }

        return result;
    }

    public static StopWeatherDto MatchStopWeather(LocationDayWeather forecast, TimeOnly? startTime)
    {
        if (startTime.HasValue && forecast.Hours.Count > 0)
        {
            var targetHour = RoundToNearestHour(startTime.Value);
            var matched = forecast.Hours
                .OrderBy(h => Math.Abs(h.Hour - targetHour))
                .ThenBy(h => h.Hour)
                .First();

            return new StopWeatherDto(
                IsHourly: true,
                MatchedHour: matched.Hour,
                TemperatureC: matched.TemperatureC,
                TempMinC: forecast.TempMinC,
                TempMaxC: forecast.TempMaxC,
                FeelsLikeC: matched.FeelsLikeC,
                Condition: matched.Condition,
                PrecipitationProbability: matched.PrecipitationProbability,
                WindSpeedKmh: matched.WindSpeedKmh);
        }

        return new StopWeatherDto(
            IsHourly: false,
            MatchedHour: null,
            TemperatureC: forecast.TempMaxC,
            TempMinC: forecast.TempMinC,
            TempMaxC: forecast.TempMaxC,
            FeelsLikeC: null,
            Condition: forecast.Condition,
            PrecipitationProbability: forecast.PrecipitationProbability,
            WindSpeedKmh: forecast.WindSpeedKmh);
    }

    private static bool IsCoarseHourGrid(IReadOnlyList<WeatherHourSlot> ordered)
    {
        if (ordered.Count <= 1 || ordered.Count > 8)
        {
            return false;
        }

        for (var i = 1; i < ordered.Count; i++)
        {
            if (ordered[i].Hour - ordered[i - 1].Hour < 2)
            {
                return false;
            }
        }

        return true;
    }

    private static DayWeatherDto Unavailable(string provider, DateOnly? date, DateTimeOffset fetchedAt) => new(
        Available: false,
        Provider: provider,
        Date: date,
        FetchedAt: fetchedAt,
        DaySummary: null,
        Stops: new Dictionary<Guid, StopWeatherDto>());
}
