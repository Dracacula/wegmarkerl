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
        var profile = request.Mode switch
        {
            TravelMode.Walk => "foot",
            TravelMode.Bike => "bicycle",
            TravelMode.Car => "driving",
            _ => "foot"
        };

        var baseUrl = request.BaseUrl.TrimEnd('/');
        var url = string.Format(
            CultureInfo.InvariantCulture,
            "{0}/route/v1/{1}/{2},{3};{4},{5}?overview=full&geometries=geojson",
            baseUrl, profile,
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
            units = "kilometers"
        };

        using var response = await httpClient.PostAsJsonAsync(url, payload, cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            return null;
        }

        using var doc = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(cancellationToken), cancellationToken: cancellationToken);
        if (!doc.RootElement.TryGetProperty("trip", out var trip) || !trip.TryGetProperty("summary", out var summary))
        {
            return null;
        }

        var durationSec = summary.GetProperty("time").GetDouble();
        var lengthKm = summary.GetProperty("length").GetDouble();

        return new RouteResult(
            Math.Max(1, (int)Math.Ceiling(durationSec / 60.0)),
            (int)Math.Round(lengthKm * 1000.0),
            null);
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
