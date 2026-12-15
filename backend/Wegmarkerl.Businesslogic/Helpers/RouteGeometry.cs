using System.Text.Json;
using System.Text.Json.Nodes;

namespace Wegmarkerl.Businesslogic.Helpers;

/// <summary>
/// A leg's saved route is a GeoJSON LineString, or a Feature whose <c>properties.provider</c> names the
/// routing service that drew it. Google's terms forbid showing its lines on a non-Google map, so
/// Google routes are tagged. Older untagged lines count as not-Google.
/// </summary>
public static class RouteGeometry
{
    public static string TagProvider(string lineStringJson, string provider) =>
        new JsonObject
        {
            ["type"] = "Feature",
            ["properties"] = new JsonObject { ["provider"] = provider },
            ["geometry"] = JsonNode.Parse(lineStringJson)
        }.ToJsonString();

    public static bool IsFromProvider(string? routeGeoJson, string provider)
    {
        if (string.IsNullOrWhiteSpace(routeGeoJson) || !routeGeoJson.TrimStart().StartsWith('{'))
        {
            return false;
        }

        try
        {
            using var doc = JsonDocument.Parse(routeGeoJson);
            return doc.RootElement.ValueKind == JsonValueKind.Object &&
                   doc.RootElement.TryGetProperty("type", out var type) &&
                   type.ValueKind == JsonValueKind.String &&
                   type.GetString() == "Feature" &&
                   doc.RootElement.TryGetProperty("properties", out var props) &&
                   props.ValueKind == JsonValueKind.Object &&
                   props.TryGetProperty("provider", out var p) &&
                   p.ValueKind == JsonValueKind.String &&
                   p.GetString() == provider;
        }
        catch (JsonException)
        {
            return false;
        }
    }
}
