using System.Net.Http.Json;
using System.Text.Json;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Entities.DTOs;

namespace Wegmarkerl.Businesslogic.Google;

/// <summary>Google Places API (New) Text Search. Ignores the OSM geocoding base URL.</summary>
public sealed class GooglePlacesGeocodingProvider(HttpClient httpClient) : IGeocodingProvider
{
    public const string Endpoint = "https://places.googleapis.com/v1/places:searchText";
    private const string FieldMask = "places.displayName,places.formattedAddress,places.location";

    public string ProviderKey => "google";

    public async Task<IReadOnlyList<GeocodingResult>> SearchAsync(
        string query,
        string lang,
        string baseUrl,
        string? apiKey,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(apiKey))
        {
            return [];
        }

        using var httpReq = new HttpRequestMessage(HttpMethod.Post, Endpoint)
        {
            Content = JsonContent.Create(new { textQuery = query, languageCode = lang, pageSize = 8 })
        };
        httpReq.Headers.TryAddWithoutValidation("X-Goog-Api-Key", apiKey);
        httpReq.Headers.TryAddWithoutValidation("X-Goog-FieldMask", FieldMask);

        using var response = await httpClient.SendAsync(httpReq, cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            return [];
        }

        using var doc = await JsonDocument.ParseAsync(
            await response.Content.ReadAsStreamAsync(cancellationToken), cancellationToken: cancellationToken);
        if (!doc.RootElement.TryGetProperty("places", out var places) || places.ValueKind != JsonValueKind.Array)
        {
            return [];
        }

        var results = new List<GeocodingResult>();
        foreach (var place in places.EnumerateArray())
        {
            if (!place.TryGetProperty("location", out var loc) ||
                !loc.TryGetProperty("latitude", out var latEl) ||
                !loc.TryGetProperty("longitude", out var lonEl))
            {
                continue;
            }

            var name = place.TryGetProperty("displayName", out var dn) && dn.TryGetProperty("text", out var t)
                ? t.GetString() ?? query
                : query;
            var address = place.TryGetProperty("formattedAddress", out var fa) ? fa.GetString() : null;
            var displayName = string.IsNullOrWhiteSpace(address) ? name : $"{name} - {address}";

            results.Add(new GeocodingResult(displayName, name, latEl.GetDouble(), lonEl.GetDouble(),
                string.IsNullOrWhiteSpace(address) ? null : address));
        }

        return results;
    }
}
