using System.Globalization;
using System.Net.Http.Json;
using System.Text.Json;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Businesslogic.Routing;

public sealed class OsrmRoutingProvider(HttpClient httpClient) : IRoutingProvider
{
    public string ProviderKey => "osrm";

    public async Task<RouteResult?> CalculateRouteAsync(RouteRequest request, CancellationToken cancellationToken = default)
    {
        var routeProfile = request.Mode switch
        {
            TravelMode.Walk => "foot",
            TravelMode.Bike => "bicycle",
            TravelMode.Car => "driving",
            _ => "foot"
        };

        var urlProfile = request.Mode switch
        {
            TravelMode.Walk => "foot",
            TravelMode.Bike => "bike",
            TravelMode.Car => "car",
            _ => "foot"
        };

        var rawBaseUrl = request.BaseUrl.TrimEnd('/');
        var baseUrl = rawBaseUrl.Contains("{profile}", StringComparison.OrdinalIgnoreCase)
            ? rawBaseUrl.Replace("{profile}", urlProfile, StringComparison.OrdinalIgnoreCase)
            : rawBaseUrl;

        var url = string.Format(
            CultureInfo.InvariantCulture,
            "{0}/route/v1/{1}/{2},{3};{4},{5}?overview=full&geometries=geojson",
            baseUrl, routeProfile,
            request.FromLongitude, request.FromLatitude,
            request.ToLongitude, request.ToLatitude);

        using var response = await httpClient.GetAsync(url, cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            return null;
        }

        using var doc = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(cancellationToken), cancellationToken: cancellationToken);
        if (!doc.RootElement.TryGetProperty("routes", out var routes) || routes.GetArrayLength() == 0)
        {
            return null;
        }

        var route = routes[0];
        var durationSec = route.GetProperty("duration").GetDouble();
        var distanceMeters = route.GetProperty("distance").GetDouble();
        var geometry = route.TryGetProperty("geometry", out var geo) ? geo.GetRawText() : null;

        return new RouteResult(
            Math.Max(1, (int)Math.Ceiling(durationSec / 60.0)),
            (int)Math.Round(distanceMeters),
            geometry);
    }
}

public sealed class OpenRouteServiceProvider(HttpClient httpClient) : IRoutingProvider
{
    public string ProviderKey => "openrouteservice";

    public async Task<RouteResult?> CalculateRouteAsync(RouteRequest request, CancellationToken cancellationToken = default)
    {
        var profile = request.Mode switch
        {
            TravelMode.Walk => "foot-walking",
            TravelMode.Bike => "cycling-regular",
            TravelMode.Car => "driving-car",
            _ => "foot-walking"
        };

        var baseUrl = request.BaseUrl.TrimEnd('/');
        var url = $"{baseUrl}/v2/directions/{profile}/geojson";

        using var httpReq = new HttpRequestMessage(HttpMethod.Post, url)
        {
            Content = JsonContent.Create(new
            {
                coordinates = new[]
                {
                    new[] { request.FromLongitude, request.FromLatitude },
                    new[] { request.ToLongitude, request.ToLatitude }
                }
            })
        };

        if (!string.IsNullOrWhiteSpace(request.ApiKey))
        {
            httpReq.Headers.TryAddWithoutValidation("Authorization", request.ApiKey);
        }

        using var response = await httpClient.SendAsync(httpReq, cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            return null;
        }

        using var doc = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(cancellationToken), cancellationToken: cancellationToken);
        if (!doc.RootElement.TryGetProperty("features", out var features) || features.GetArrayLength() == 0)
        {
            return null;
        }

        var feature = features[0];
        var summary = feature.GetProperty("properties").GetProperty("summary");
        var durationSec = summary.GetProperty("duration").GetDouble();
        var distanceMeters = summary.GetProperty("distance").GetDouble();
        var geometry = feature.TryGetProperty("geometry", out var geo) ? geo.GetRawText() : null;

        return new RouteResult(
            Math.Max(1, (int)Math.Ceiling(durationSec / 60.0)),
            (int)Math.Round(distanceMeters),
            geometry);
    }
}

public sealed class ValhallaRoutingProvider(HttpClient httpClient) : IRoutingProvider
{
    public string ProviderKey => "valhalla";

    public async Task<RouteResult?> CalculateRouteAsync(RouteRequest request, CancellationToken cancellationToken = default)
    {
        var costing = request.Mode switch
        {
            TravelMode.Walk => "pedestrian",
            TravelMode.Bike => "bicycle",
            TravelMode.Car => "auto",
            _ => "pedestrian"
        };

        var baseUrl = request.BaseUrl.TrimEnd('/');
        var url = $"{baseUrl}/route";

        var payload = new
        {
            locations = new[]
            {
                new { lat = request.FromLatitude, lon = request.FromLongitude },
                new { lat = request.ToLatitude, lon = request.ToLongitude }
            },
            costing,
            units = "kilometers",
            format = "osrm",
            shape_format = "geojson",
            directions_type = "none"
        };

        using var response = await httpClient.PostAsJsonAsync(url, payload, cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            return null;
        }

        using var doc = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(cancellationToken), cancellationToken: cancellationToken);

        // Preferred format=osrm + shape_format=geojson response.
        if (doc.RootElement.TryGetProperty("routes", out var routes) &&
            routes.ValueKind == JsonValueKind.Array &&
            routes.GetArrayLength() > 0)
        {
            var route = routes[0];
            var durationSec = route.GetProperty("duration").GetDouble();
            var distanceMeters = route.GetProperty("distance").GetDouble();
            var geometry = route.TryGetProperty("geometry", out var geo) && geo.ValueKind == JsonValueKind.Object
                ? geo.GetRawText()
                : null;

            return new RouteResult(
                Math.Max(1, (int)Math.Ceiling(durationSec / 60.0)),
                (int)Math.Round(distanceMeters),
                geometry);
        }

        // Fallback for native Valhalla JSON responses (polyline6 encoded legs[].shape).
        if (!doc.RootElement.TryGetProperty("trip", out var trip) || !trip.TryGetProperty("summary", out var summary))
        {
            return null;
        }

        var nativeDurationSec = summary.GetProperty("time").GetDouble();
        var lengthKm = summary.GetProperty("length").GetDouble();
        var decodedGeometry = DecodeTripLegsGeoJson(trip);

        return new RouteResult(
            Math.Max(1, (int)Math.Ceiling(nativeDurationSec / 60.0)),
            (int)Math.Round(lengthKm * 1000.0),
            decodedGeometry);
    }

    internal static string? DecodeTripLegsGeoJson(JsonElement trip)
    {
        if (!trip.TryGetProperty("legs", out var legs) || legs.ValueKind != JsonValueKind.Array)
        {
            return null;
        }

        var coordinates = new List<double[]>();
        foreach (var leg in legs.EnumerateArray())
        {
            if (!leg.TryGetProperty("shape", out var shapeEl) || shapeEl.ValueKind != JsonValueKind.String)
            {
                continue;
            }

            var encoded = shapeEl.GetString();
            if (string.IsNullOrEmpty(encoded))
            {
                continue;
            }

            var decoded = DecodePolyline6(encoded);
            if (decoded is null)
            {
                continue;
            }

            foreach (var coord in decoded)
            {
                if (coordinates.Count > 0 &&
                    coordinates[^1][0] == coord[0] &&
                    coordinates[^1][1] == coord[1])
                {
                    continue;
                }
                coordinates.Add(coord);
            }
        }

        if (coordinates.Count < 2)
        {
            return null;
        }

        return JsonSerializer.Serialize(new
        {
            type = "LineString",
            coordinates
        });
    }

    public static List<double[]>? DecodePolyline6(string encoded) =>
        DecodePolyline(encoded, precision: 6);

    public static List<double[]>? DecodePolyline(string encoded, int precision = 6)
    {
        if (precision is < 1 or > 8)
        {
            return null;
        }

        var factor = Math.Pow(10, precision);
        var coords = new List<double[]>();
        var index = 0;
        var lat = 0L;
        var lon = 0L;

        while (index < encoded.Length)
        {
            if (!TryDecodeNextValue(encoded, ref index, out var dLat) ||
                !TryDecodeNextValue(encoded, ref index, out var dLon))
            {
                return null;
            }

            lat += dLat;
            lon += dLon;
            coords.Add([lon / factor, lat / factor]);
        }

        return coords.Count >= 2 ? coords : null;
    }

    private static bool TryDecodeNextValue(string encoded, ref int index, out long delta)
    {
        long result = 0;
        var shift = 0;

        while (index < encoded.Length)
        {
            var b = encoded[index++] - 63;
            if (b < 0 || shift >= 60)
            {
                delta = 0;
                return false;
            }

            result |= (long)(b & 0x1F) << shift;
            shift += 5;

            if (b < 0x20)
            {
                delta = (result & 1) != 0 ? ~(result >> 1) : (result >> 1);
                return true;
            }
        }

        delta = 0;
        return false;
    }
}

public sealed class RoutingProviderResolver(IEnumerable<IRoutingProvider> providers) : IRoutingProviderResolver
{
    private readonly Dictionary<string, IRoutingProvider> _providers =
        providers.ToDictionary(p => p.ProviderKey, StringComparer.OrdinalIgnoreCase);

    public IRoutingProvider Resolve(string providerKey)
    {
        if (!string.IsNullOrWhiteSpace(providerKey) && _providers.TryGetValue(providerKey, out var provider))
        {
            return provider;
        }
        return _providers["osrm"];
    }
}
