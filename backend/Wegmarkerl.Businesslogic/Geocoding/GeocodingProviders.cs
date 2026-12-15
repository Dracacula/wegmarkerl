using System.Globalization;
using System.Text.Json;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Entities.DTOs;

namespace Wegmarkerl.Businesslogic.Geocoding;

public sealed class PhotonGeocodingProvider(HttpClient httpClient) : IGeocodingProvider
{
    public string ProviderKey => "photon";

    public async Task<IReadOnlyList<GeocodingResult>> SearchAsync(
        string query,
        string lang,
        string baseUrl,
        string? apiKey,
        CancellationToken cancellationToken = default)
    {
        var url = $"{baseUrl.TrimEnd('/')}/api/?q={Uri.EscapeDataString(query)}&lang={Uri.EscapeDataString(lang)}&limit=8";
        using var response = await httpClient.GetAsync(url, cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            return [];
        }

        using var doc = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(cancellationToken), cancellationToken: cancellationToken);
        if (!doc.RootElement.TryGetProperty("features", out var features))
        {
            return [];
        }

        var results = new List<GeocodingResult>();
        foreach (var feature in features.EnumerateArray())
        {
            if (!feature.TryGetProperty("geometry", out var geo) ||
                !geo.TryGetProperty("coordinates", out var coords) ||
                coords.GetArrayLength() < 2)
            {
                continue;
            }

            var lon = coords[0].GetDouble();
            var lat = coords[1].GetDouble();
            var props = feature.GetProperty("properties");

            var name = TryGetString(props, "name") ?? TryGetString(props, "street") ?? query;
            var parts = new[]
            {
                TryGetString(props, "street"),
                TryGetString(props, "housenumber"),
                TryGetString(props, "postcode"),
                TryGetString(props, "city"),
                TryGetString(props, "country")
            }.Where(p => !string.IsNullOrWhiteSpace(p));

            var address = string.Join(", ", parts);
            var displayName = string.IsNullOrWhiteSpace(address) ? name : $"{name} - {address}";

            results.Add(new GeocodingResult(displayName, name, lat, lon, string.IsNullOrWhiteSpace(address) ? null : address));
        }

        return results;
    }

    private static string? TryGetString(JsonElement el, string prop) =>
        el.TryGetProperty(prop, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;
}

public sealed class NominatimGeocodingProvider(HttpClient httpClient) : IGeocodingProvider
{
    public string ProviderKey => "nominatim";

    public async Task<IReadOnlyList<GeocodingResult>> SearchAsync(
        string query,
        string lang,
        string baseUrl,
        string? apiKey,
        CancellationToken cancellationToken = default)
    {
        var url = $"{baseUrl.TrimEnd('/')}/search?q={Uri.EscapeDataString(query)}&format=json&limit=8&accept-language={Uri.EscapeDataString(lang)}";
        using var response = await httpClient.GetAsync(url, cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            return [];
        }

        using var doc = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(cancellationToken), cancellationToken: cancellationToken);
        var results = new List<GeocodingResult>();
        foreach (var item in doc.RootElement.EnumerateArray())
        {
            var latStr = item.GetProperty("lat").GetString();
            var lonStr = item.GetProperty("lon").GetString();
            if (!double.TryParse(latStr, CultureInfo.InvariantCulture, out var lat) ||
                !double.TryParse(lonStr, CultureInfo.InvariantCulture, out var lon))
            {
                continue;
            }

            var displayName = item.GetProperty("display_name").GetString() ?? query;
            var name = item.TryGetProperty("name", out var n) && !string.IsNullOrWhiteSpace(n.GetString())
                ? n.GetString()!
                : displayName.Split(',')[0].Trim();

            results.Add(new GeocodingResult(displayName, name, lat, lon, displayName));
        }

        return results;
    }
}

public sealed class GeocodingProviderResolver(IEnumerable<IGeocodingProvider> providers) : IGeocodingProviderResolver
{
    private readonly Dictionary<string, IGeocodingProvider> _providers =
        providers.ToDictionary(p => p.ProviderKey, StringComparer.OrdinalIgnoreCase);

    public IGeocodingProvider Resolve(string providerKey)
    {
        if (!string.IsNullOrWhiteSpace(providerKey) && _providers.TryGetValue(providerKey, out var provider))
        {
            return provider;
        }
        return _providers["photon"];
    }
}
