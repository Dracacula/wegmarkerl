using System.Globalization;
using System.Net.Http.Json;
using System.Text.Json;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Businesslogic.Google;

/// <summary>Google Maps Platform Routes API (computeRoutes). Ignores the OSM routing base URL.</summary>
public sealed class GoogleRoutesProvider(HttpClient httpClient, TimeProvider? timeProvider = null) : IRoutingProvider
{
    public const string Endpoint = "https://routes.googleapis.com/directions/v2:computeRoutes";
    private const string FieldMask = "routes.duration,routes.distanceMeters,routes.polyline.geoJsonLinestring";

    public string ProviderKey => "google";

    public bool SupportsMode(TravelMode mode) =>
        mode is TravelMode.Walk or TravelMode.Bike or TravelMode.Car or TravelMode.Transit or TravelMode.Train;

    public async Task<RouteResult?> CalculateRouteAsync(RouteRequest request, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(request.ApiKey) || !SupportsMode(request.Mode))
        {
            return null;
        }

        var travelMode = request.Mode switch
        {
            TravelMode.Walk => "WALK",
            TravelMode.Bike => "BICYCLE",
            TravelMode.Car => "DRIVE",
            _ => "TRANSIT"
        };

        var body = new Dictionary<string, object>
        {
            ["origin"] = Waypoint(request.FromLatitude, request.FromLongitude),
            ["destination"] = Waypoint(request.ToLatitude, request.ToLongitude),
            ["travelMode"] = travelMode,
            ["polylineEncoding"] = "GEO_JSON_LINESTRING"
        };
        if (travelMode == "DRIVE")
        {
            // Traffic-unaware keeps requests on the cheaper Routes Essentials SKU.
            body["routingPreference"] = "TRAFFIC_UNAWARE";
        }
        else if (travelMode == "TRANSIT")
        {
            if (request.Mode == TravelMode.Train)
            {
                // RAIL = train, subway and light rail/tram; no bus.
                body["transitPreferences"] = new { allowedTravelModes = new[] { "RAIL" } };
            }

            // Google Routes API rejects past departureTime values with HTTP 400.
            var now = (timeProvider ?? TimeProvider.System).GetUtcNow();
            if (request.DepartureTimeUtc.HasValue && request.DepartureTimeUtc.Value > now)
            {
                body["departureTime"] = request.DepartureTimeUtc.Value.ToUniversalTime().ToString("O", CultureInfo.InvariantCulture);
            }
        }

        using var httpReq = new HttpRequestMessage(HttpMethod.Post, Endpoint)
        {
            Content = JsonContent.Create(body)
        };
        httpReq.Headers.TryAddWithoutValidation("X-Goog-Api-Key", request.ApiKey);
        httpReq.Headers.TryAddWithoutValidation("X-Goog-FieldMask", FieldMask);

        using var response = await httpClient.SendAsync(httpReq, cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            return null;
        }

        using var doc = await JsonDocument.ParseAsync(
            await response.Content.ReadAsStreamAsync(cancellationToken), cancellationToken: cancellationToken);
        if (!doc.RootElement.TryGetProperty("routes", out var routes) ||
            routes.ValueKind != JsonValueKind.Array ||
            routes.GetArrayLength() == 0)
        {
            return null;
        }

        var route = routes[0];
        if (!route.TryGetProperty("duration", out var durationEl) ||
            !TryParseDurationSeconds(durationEl.GetString(), out var durationSec))
        {
            return null;
        }

        var distanceMeters = route.TryGetProperty("distanceMeters", out var distEl) ? distEl.GetInt32() : 0;
        string? geometry = null;
        if (route.TryGetProperty("polyline", out var polyline) &&
            polyline.TryGetProperty("geoJsonLinestring", out var line))
        {
            geometry = line.GetRawText();
        }

        return new RouteResult(
            Math.Max(1, (int)Math.Ceiling(durationSec / 60.0)),
            distanceMeters,
            geometry);
    }

    private static object Waypoint(double lat, double lon) =>
        new { location = new { latLng = new { latitude = lat, longitude = lon } } };

    // Google encodes durations as e.g. "605s" or "12.5s".
    private static bool TryParseDurationSeconds(string? value, out double seconds)
    {
        seconds = 0;
        if (string.IsNullOrEmpty(value) || !value.EndsWith('s'))
        {
            return false;
        }
        return double.TryParse(value[..^1], NumberStyles.Float, CultureInfo.InvariantCulture, out seconds);
    }
}
