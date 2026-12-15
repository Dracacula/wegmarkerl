using System.Diagnostics;
using Microsoft.Extensions.Caching.Memory;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities.DTOs;

namespace Wegmarkerl.Businesslogic.Services;

public sealed class GeocodingService(
    ISettingsStore settingsStore,
    IGeocodingProviderResolver resolver,
    IMemoryCache cache)
{
    public const int MaxQueryLength = 200;
    private static readonly TimeSpan CacheTtl = TimeSpan.FromMinutes(5);
    private static readonly TimeSpan NominatimMinInterval = TimeSpan.FromSeconds(1);
    private static readonly SemaphoreSlim NominatimThrottleLock = new(1, 1);
    private static long _lastNominatimRequestTicks;

    public async Task<IReadOnlyList<GeocodingResult>> SearchAsync(
        string query,
        string lang,
        CancellationToken cancellationToken = default)
    {
        var trimmed = query?.Trim() ?? string.Empty;
        if (trimmed.Length < 2)
        {
            return [];
        }

        if (trimmed.Length > MaxQueryLength)
        {
            trimmed = trimmed[..MaxQueryLength];
        }

        var normalizedLang = string.Equals(lang, "de", StringComparison.OrdinalIgnoreCase) ? "de" : "en";
        var settings = await settingsStore.GetAsync(cancellationToken);
        var providerKey = settings.GeocodingProvider.Trim().ToLowerInvariant();
        var cacheKey = $"geocode:{settingsStore.Version}:{providerKey}:{normalizedLang}:{trimmed.ToLowerInvariant()}";

        if (cache.TryGetValue(cacheKey, out IReadOnlyList<GeocodingResult>? cached) && cached is not null)
        {
            return cached;
        }

        var provider = resolver.Resolve(settings.GeocodingProvider);
        var apiKey = string.Equals(providerKey, "google", StringComparison.Ordinal)
            ? settings.GoogleApiKey
            : null;

        if (string.Equals(providerKey, "nominatim", StringComparison.Ordinal))
        {
            await NominatimThrottleLock.WaitAsync(cancellationToken);
            try
            {
                if (cache.TryGetValue(cacheKey, out IReadOnlyList<GeocodingResult>? afterWait) && afterWait is not null)
                {
                    return afterWait;
                }

                var lastTicks = Volatile.Read(ref _lastNominatimRequestTicks);
                if (lastTicks != 0)
                {
                    var remaining = NominatimMinInterval - Stopwatch.GetElapsedTime(lastTicks);
                    if (remaining > TimeSpan.Zero)
                    {
                        await Task.Delay(remaining, cancellationToken);
                    }
                }

                Volatile.Write(ref _lastNominatimRequestTicks, Stopwatch.GetTimestamp());
                return await ExecuteAndCacheAsync(provider, cacheKey, trimmed, normalizedLang, settings.GeocodingBaseUrl, apiKey, cancellationToken);
            }
            catch
            {
                return [];
            }
            finally
            {
                NominatimThrottleLock.Release();
            }
        }

        try
        {
            return await ExecuteAndCacheAsync(provider, cacheKey, trimmed, normalizedLang, settings.GeocodingBaseUrl, apiKey, cancellationToken);
        }
        catch
        {
            return [];
        }
    }

    private async Task<IReadOnlyList<GeocodingResult>> ExecuteAndCacheAsync(
        IGeocodingProvider provider,
        string cacheKey,
        string trimmedQuery,
        string normalizedLang,
        string baseUrl,
        string? apiKey,
        CancellationToken cancellationToken)
    {
        var results = await provider.SearchAsync(trimmedQuery, normalizedLang, baseUrl, apiKey, cancellationToken);
        cache.Set(cacheKey, results, new MemoryCacheEntryOptions
        {
            AbsoluteExpirationRelativeToNow = CacheTtl,
            Size = 1
        });
        return results;
    }
}
