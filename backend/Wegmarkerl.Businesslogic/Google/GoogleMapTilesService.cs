using System.Collections.Concurrent;
using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities.DTOs;

namespace Wegmarkerl.Businesslogic.Google;

/// <summary>
/// Proxies Google Map Tiles API (2D tiles). Sessions are cached per (map type, language, key)
/// until shortly before they expire; a rejected session is refreshed once and the request retried.
/// </summary>
public sealed class GoogleMapTilesService(IHttpClientFactory httpClientFactory, ISettingsStore settingsStore) : IGoogleMapTiles
{
    public const string HttpClientName = "google-map-tiles";
    private const string BaseUrl = "https://tile.googleapis.com";

    private static readonly TimeSpan FailureMemory = TimeSpan.FromSeconds(30);
    private const int DeepestZoom = 22;

    private readonly ConcurrentDictionary<string, CachedSession> _sessions = new();
    private readonly ConcurrentDictionary<string, DateTimeOffset> _failedUntil = new();
    private readonly SemaphoreSlim _createLock = new(1, 1);

    private sealed record CachedSession(string Token, DateTimeOffset RefreshAfter);

    private sealed record Context(string ApiKey, string MapType, string Lang, string CacheKey);

    public async Task<MapTile?> GetTileAsync(int z, int x, int y, string lang, CancellationToken cancellationToken = default)
    {
        var ctx = await ResolveContextAsync(lang, cancellationToken);
        if (ctx is null)
        {
            return null;
        }

        return await WithSessionAsync(ctx, async (client, session) =>
        {
            var url = string.Create(CultureInfo.InvariantCulture,
                $"{BaseUrl}/v1/2dtiles/{z}/{x}/{y}?session={Uri.EscapeDataString(session)}&key={Uri.EscapeDataString(ctx.ApiKey)}");
            using var response = await client.GetAsync(url, cancellationToken);
            if (!response.IsSuccessStatusCode)
            {
                return (null, await ClassifyErrorAsync(response, cancellationToken));
            }

            var bytes = await response.Content.ReadAsByteArrayAsync(cancellationToken);
            var contentType = response.Content.Headers.ContentType?.MediaType ?? "image/png";
            return (new MapTile(bytes, contentType, response.Headers.CacheControl?.ToString()), GoogleError.None);
        }, cancellationToken);
    }

    public async Task<MapViewport?> GetViewportAsync(
        int zoom,
        double north,
        double south,
        double east,
        double west,
        string lang,
        CancellationToken cancellationToken = default)
    {
        var ctx = await ResolveContextAsync(lang, cancellationToken);
        if (ctx is null)
        {
            return null;
        }

        return await WithSessionAsync(ctx, async (client, session) =>
        {
            var url = string.Create(CultureInfo.InvariantCulture,
                $"{BaseUrl}/tile/v1/viewport?session={Uri.EscapeDataString(session)}&key={Uri.EscapeDataString(ctx.ApiKey)}&zoom={zoom}&north={north}&south={south}&east={east}&west={west}");
            using var response = await client.GetAsync(url, cancellationToken);
            if (!response.IsSuccessStatusCode)
            {
                return ((MapViewport?)null, await ClassifyErrorAsync(response, cancellationToken));
            }

            using var doc = await JsonDocument.ParseAsync(
                await response.Content.ReadAsStreamAsync(cancellationToken), cancellationToken: cancellationToken);
            var copyright = doc.RootElement.TryGetProperty("copyright", out var c) ? c.GetString() : null;
            if (copyright is null)
            {
                return (null, GoogleError.None);
            }
            var rects = ReadMaxZoomRects(doc.RootElement);
            var maxZoom = AreaMaxZoom(rects, (north + south) / 2, (east + west) / 2);
            return (new MapViewport(copyright, maxZoom, rects), GoogleError.None);
        }, cancellationToken);
    }

    private async Task<T?> WithSessionAsync<T>(
        Context ctx,
        Func<HttpClient, string, Task<(T? Result, GoogleError Error)>> action,
        CancellationToken cancellationToken) where T : class
    {
        if (_failedUntil.TryGetValue(ctx.CacheKey, out var until) && until > DateTimeOffset.UtcNow)
        {
            return null;
        }

        var client = httpClientFactory.CreateClient(HttpClientName);
        string? rejectedSession = null;
        try
        {
            for (var attempt = 0; attempt < 2; attempt++)
            {
                var session = await GetSessionAsync(client, ctx, rejectedSession, cancellationToken);
                if (session is null)
                {
                    // Remember the failure so a page full of tiles does not hammer Google.
                    _failedUntil[ctx.CacheKey] = DateTimeOffset.UtcNow.Add(FailureMemory);
                    return null;
                }

                var (result, error) = await action(client, session);
                if (error == GoogleError.Key)
                {
                    // The key went bad (deleted, restricted, API disabled) while the session was still
                    // valid: remember it like a failed session so tiles stop calling Google for 30 s.
                    _failedUntil[ctx.CacheKey] = DateTimeOffset.UtcNow.Add(FailureMemory);
                    _sessions.TryRemove(ctx.CacheKey, out _);
                    return null;
                }
                if (result is not null || error != GoogleError.Session)
                {
                    return result;
                }
                rejectedSession = session;
            }
        }
        catch (Exception ex) when (ex is HttpRequestException or JsonException ||
                                   (ex is TaskCanceledException && !cancellationToken.IsCancellationRequested))
        {
            // Google unreachable or answered garbage: the endpoint reports 502.
            return null;
        }

        return null;
    }

    private async Task<Context?> ResolveContextAsync(string lang, CancellationToken cancellationToken)
    {
        var settings = await settingsStore.GetAsync(cancellationToken);
        if (!string.Equals(settings.MapProvider, "google", StringComparison.OrdinalIgnoreCase) ||
            string.IsNullOrWhiteSpace(settings.GoogleApiKey))
        {
            return null;
        }

        var normalizedLang = string.Equals(lang, "de", StringComparison.OrdinalIgnoreCase) ? "de" : "en";
        var mapType = settings.GoogleMapType.ToLowerInvariant();
        var keyHash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(settings.GoogleApiKey)))[..16];
        return new Context(settings.GoogleApiKey, mapType, normalizedLang, $"{mapType}|{normalizedLang}|{keyHash}");
    }

    /// <param name="rejectedSession">Session Google just refused; a cached session is reused
    /// only if it differs (another request may already have refreshed it).</param>
    private async Task<string?> GetSessionAsync(HttpClient client, Context ctx, string? rejectedSession, CancellationToken cancellationToken)
    {
        if (TryGetFresh(ctx.CacheKey, out var cached) && cached != rejectedSession)
        {
            return cached;
        }

        await _createLock.WaitAsync(cancellationToken);
        try
        {
            if (TryGetFresh(ctx.CacheKey, out cached) && cached != rejectedSession)
            {
                return cached;
            }

            var created = await CreateSessionAsync(client, ctx, cancellationToken);
            if (created is null)
            {
                _sessions.TryRemove(ctx.CacheKey, out _);
                return null;
            }

            _sessions[ctx.CacheKey] = created;
            return created.Token;
        }
        finally
        {
            _createLock.Release();
        }
    }

    private bool TryGetFresh(string cacheKey, out string token)
    {
        if (_sessions.TryGetValue(cacheKey, out var s) && s.RefreshAfter > DateTimeOffset.UtcNow)
        {
            token = s.Token;
            return true;
        }
        token = string.Empty;
        return false;
    }

    private static async Task<CachedSession?> CreateSessionAsync(HttpClient client, Context ctx, CancellationToken cancellationToken)
    {
        var (mapType, roadLayer) = ctx.MapType switch
        {
            "satellite" => ("satellite", false),
            "hybrid" => ("satellite", true),
            "terrain" => ("terrain", true),
            _ => ("roadmap", false)
        };

        var body = new Dictionary<string, object>
        {
            ["mapType"] = mapType,
            ["language"] = ctx.Lang,
            ["region"] = ctx.Lang == "de" ? "DE" : "US",
            ["scale"] = "scaleFactor2x",
            ["highDpi"] = true
        };
        if (roadLayer)
        {
            body["layerTypes"] = new[] { "layerRoadmap" };
        }

        var url = $"{BaseUrl}/v1/createSession?key={Uri.EscapeDataString(ctx.ApiKey)}";
        using var response = await client.PostAsJsonAsync(url, body, cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            return null;
        }

        using var doc = await JsonDocument.ParseAsync(
            await response.Content.ReadAsStreamAsync(cancellationToken), cancellationToken: cancellationToken);
        if (!doc.RootElement.TryGetProperty("session", out var sessionEl) ||
            string.IsNullOrEmpty(sessionEl.GetString()))
        {
            return null;
        }

        var refreshAfter = DateTimeOffset.UtcNow.AddDays(1);
        if (doc.RootElement.TryGetProperty("expiry", out var expiryEl) &&
            long.TryParse(expiryEl.ValueKind == JsonValueKind.String ? expiryEl.GetString() : expiryEl.GetRawText(),
                NumberStyles.Integer, CultureInfo.InvariantCulture, out var expiryUnix))
        {
            refreshAfter = DateTimeOffset.FromUnixTimeSeconds(expiryUnix).AddHours(-1);
        }

        return new CachedSession(sessionEl.GetString()!, refreshAfter);
    }

    private enum GoogleError { None, Session, Key, Other }

    private static readonly HashSet<string> KeyErrorReasons =
        new(StringComparer.Ordinal) { "API_KEY_INVALID", "SERVICE_DISABLED", "API_KEY_SERVICE_BLOCKED" };

    /// <summary>
    /// A key problem (Google's error reason says so) is remembered like a failed session. Only an
    /// error about the session token gets a new session; other 4xx (e.g. a tile beyond the available
    /// zoom) fail just that request. Google does not document the session wording, so this matches
    /// "session" or "token" in the error message.
    /// </summary>
    private static async Task<GoogleError> ClassifyErrorAsync(HttpResponseMessage response, CancellationToken cancellationToken)
    {
        var status = (int)response.StatusCode;
        if (status is < 400 or >= 500)
        {
            return GoogleError.Other;
        }

        try
        {
            using var doc = await JsonDocument.ParseAsync(
                await response.Content.ReadAsStreamAsync(cancellationToken), cancellationToken: cancellationToken);
            if (!doc.RootElement.TryGetProperty("error", out var e) || e.ValueKind != JsonValueKind.Object)
            {
                return GoogleError.Other;
            }

            if (e.TryGetProperty("details", out var details) && details.ValueKind == JsonValueKind.Array &&
                details.EnumerateArray().Any(d =>
                    d.ValueKind == JsonValueKind.Object &&
                    d.TryGetProperty("reason", out var r) && r.ValueKind == JsonValueKind.String &&
                    KeyErrorReasons.Contains(r.GetString()!)))
            {
                return GoogleError.Key;
            }

            var message = e.TryGetProperty("message", out var m) ? m.GetString() ?? string.Empty : string.Empty;
            return message.Contains("session", StringComparison.OrdinalIgnoreCase) ||
                   message.Contains("token", StringComparison.OrdinalIgnoreCase)
                ? GoogleError.Session
                : GoogleError.Other;
        }
        catch (JsonException)
        {
            return GoogleError.Other;
        }
    }

    /// <summary>
    /// Google lists rectangles overlapping the viewport with the deepest zoom inside each. Overlaps
    /// are not documented; the smallest rectangle containing the centre is taken as most specific.
    /// </summary>
    private static int AreaMaxZoom(IReadOnlyList<MaxZoomRect> rects, double centreLat, double centreLng)
    {
        int? best = null;
        var bestArea = double.MaxValue;
        foreach (var r in rects)
        {
            if (centreLat > r.North || centreLat < r.South || centreLng > r.East || centreLng < r.West)
            {
                continue;
            }

            var area = (r.North - r.South) * (r.East - r.West);
            if (area < bestArea)
            {
                bestArea = area;
                best = r.MaxZoom;
            }
        }

        return best ?? DeepestZoom;
    }

    private static IReadOnlyList<MaxZoomRect> ReadMaxZoomRects(JsonElement root)
    {
        if (!root.TryGetProperty("maxZoomRects", out var rects) || rects.ValueKind != JsonValueKind.Array)
        {
            return [];
        }

        var list = new List<MaxZoomRect>();
        foreach (var r in rects.EnumerateArray())
        {
            if (r.ValueKind == JsonValueKind.Object &&
                r.TryGetProperty("maxZoom", out var z) && z.TryGetInt32(out var maxZoom) &&
                r.TryGetProperty("north", out var n) && n.TryGetDouble(out var north) &&
                r.TryGetProperty("south", out var so) && so.TryGetDouble(out var south) &&
                r.TryGetProperty("east", out var e) && e.TryGetDouble(out var east) &&
                r.TryGetProperty("west", out var w) && w.TryGetDouble(out var west))
            {
                list.Add(new MaxZoomRect(Math.Clamp(maxZoom, 0, DeepestZoom), north, south, east, west));
            }
        }
        return list;
    }
}
