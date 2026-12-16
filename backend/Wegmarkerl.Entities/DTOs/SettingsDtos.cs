namespace Wegmarkerl.Entities.DTOs;

public sealed record RuntimeSettings
{
    public bool AllowLocalRegistration { get; init; } = true;
    public bool AllowOidcAutoProvision { get; init; } = true;
    public bool OidcEnabled { get; init; }
    public string OidcDisplayName { get; init; } = "SSO";
    public string OidcIssuerUrl { get; init; } = string.Empty;
    public string OidcClientId { get; init; } = string.Empty;
    public string? OidcClientSecret { get; init; }
    public string OidcScopes { get; init; } = "openid profile email";
    public string? OidcAdminGroupClaim { get; init; }
    public string? OidcAdminGroupValue { get; init; }
    public bool OidcRequireVerifiedEmail { get; init; } = true;
    public string OsmTileUrl { get; init; } = "https://tiles.openfreemap.org/styles/liberty";
    public string OsmTileAttribution { get; init; } = "© OpenFreeMap · © OpenStreetMap contributors";
    public string MapProvider { get; init; } = "osm";
    public string GoogleMapType { get; init; } = "roadmap";
    public int TileMaxZoom { get; init; } = 19;
    public string? GoogleApiKey { get; init; }
    public string RoutingProvider { get; init; } = "osrm";
    public string RoutingBaseUrl { get; init; } = "https://routing.openstreetmap.de/routed-{profile}";
    public string? RoutingApiKey { get; init; }
    public string TransitRoutingProvider { get; init; } = "motis";
    public string TransitRoutingBaseUrl { get; init; } = "https://api.transitous.org";
    public string GeocodingProvider { get; init; } = "photon";
    public string GeocodingBaseUrl { get; init; } = "https://photon.komoot.io";
    public int MaxUploadMb { get; init; } = 20;
    public string DefaultUnits { get; init; } = "km";
    public string WeatherProvider { get; init; } = "open-meteo";
    public string WeatherBaseUrl { get; init; } = string.Empty;
    public string? WeatherApiKey { get; init; }
    public string DefaultTemperatureUnit { get; init; } = "c";
}
