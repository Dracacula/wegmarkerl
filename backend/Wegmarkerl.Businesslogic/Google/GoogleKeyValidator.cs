using System.Net.Http.Json;
using System.Text.Json;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Entities.DTOs;

namespace Wegmarkerl.Businesslogic.Google;

/// <summary>
/// One cheap request per API: Map Tiles createSession (not billed), Routes Essentials
/// (field mask routes.duration) and Places Text Search Essentials IDs Only (field mask places.id).
/// Stops at the first API that refuses the key.
/// </summary>
public sealed class GoogleKeyValidator(IHttpClientFactory httpClientFactory) : IGoogleKeyValidator
{
    private const string MapTilesApi = "Map Tiles API";
    private const string RoutesApi = "Routes API";
    private const string PlacesApi = "Places API (New)";

    public async Task<GoogleKeyProblem?> ValidateAsync(string apiKey, CancellationToken cancellationToken = default)
    {
        var client = httpClientFactory.CreateClient(GoogleMapTilesService.HttpClientName);
        // A used-up quota says nothing bad about the key: remember it, keep checking the other APIs,
        // and report it only if nothing worse turns up (the save then goes through with a warning).
        GoogleKeyProblem? quota = null;
        GoogleKeyProblem? Hard(GoogleKeyProblem? p)
        {
            if (p?.Code == "quota")
            {
                quota ??= p;
                return null;
            }
            return p;
        }

        try
        {
            using var tiles = await client.PostAsJsonAsync(
                $"https://tile.googleapis.com/v1/createSession?key={Uri.EscapeDataString(apiKey)}",
                new { mapType = "roadmap", language = "en", region = "US" },
                cancellationToken);
            var problem = Hard(await ProblemAsync(tiles, MapTilesApi, cancellationToken));
            if (problem is not null) return problem;

            using var routesReq = GoogleRequest(GoogleRoutesProvider.Endpoint, apiKey, "routes.duration", new
            {
                origin = new { location = new { latLng = new { latitude = 48.2082, longitude = 16.3738 } } },
                destination = new { location = new { latLng = new { latitude = 48.2100, longitude = 16.3600 } } },
                travelMode = "DRIVE",
                routingPreference = "TRAFFIC_UNAWARE"
            });
            using var routes = await client.SendAsync(routesReq, cancellationToken);
            problem = Hard(await ProblemAsync(routes, RoutesApi, cancellationToken));
            if (problem is not null) return problem;

            using var placesReq = GoogleRequest(GooglePlacesGeocodingProvider.Endpoint, apiKey, "places.id", new
            {
                textQuery = "Wien",
                pageSize = 1
            });
            using var places = await client.SendAsync(placesReq, cancellationToken);
            return Hard(await ProblemAsync(places, PlacesApi, cancellationToken)) ?? quota;
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException && !cancellationToken.IsCancellationRequested)
        {
            return new GoogleKeyProblem("unreachable", null);
        }
    }

    private static HttpRequestMessage GoogleRequest(string url, string apiKey, string fieldMask, object body)
    {
        var req = new HttpRequestMessage(HttpMethod.Post, url) { Content = JsonContent.Create(body) };
        req.Headers.TryAddWithoutValidation("X-Goog-Api-Key", apiKey);
        req.Headers.TryAddWithoutValidation("X-Goog-FieldMask", fieldMask);
        return req;
    }

    private static async Task<GoogleKeyProblem?> ProblemAsync(HttpResponseMessage response, string api, CancellationToken cancellationToken)
    {
        if (response.IsSuccessStatusCode)
        {
            return null;
        }
        if (response.StatusCode == System.Net.HttpStatusCode.TooManyRequests)
        {
            return new GoogleKeyProblem("quota", api);
        }
        if ((int)response.StatusCode >= 500)
        {
            // Google's own failure says nothing about the key.
            return new GoogleKeyProblem("unreachable", null);
        }

        var reasons = await ReadReasonsAsync(response, cancellationToken);
        if (reasons.Contains("API_KEY_INVALID"))
        {
            return new GoogleKeyProblem("invalidKey", api);
        }
        if (reasons.Contains("SERVICE_DISABLED") || reasons.Contains("API_KEY_SERVICE_BLOCKED"))
        {
            return new GoogleKeyProblem("serviceDisabled", api);
        }
        return new GoogleKeyProblem("rejected", api);
    }

    // Google errors: {"error":{"details":[{"reason":"SERVICE_DISABLED",...}]}}
    private static async Task<HashSet<string>> ReadReasonsAsync(HttpResponseMessage response, CancellationToken cancellationToken)
    {
        var reasons = new HashSet<string>(StringComparer.Ordinal);
        try
        {
            using var doc = await JsonDocument.ParseAsync(
                await response.Content.ReadAsStreamAsync(cancellationToken), cancellationToken: cancellationToken);
            if (doc.RootElement.TryGetProperty("error", out var error) &&
                error.TryGetProperty("details", out var details) &&
                details.ValueKind == JsonValueKind.Array)
            {
                foreach (var d in details.EnumerateArray())
                {
                    if (d.TryGetProperty("reason", out var r) && r.GetString() is { } reason)
                    {
                        reasons.Add(reason);
                    }
                }
            }
        }
        catch (JsonException)
        {
            // Non-JSON error body: no reasons
        }
        return reasons;
    }
}
