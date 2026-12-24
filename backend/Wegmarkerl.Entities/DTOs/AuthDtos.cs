using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Entities.DTOs;

public sealed record AuthStatusDto(
    bool HasUsers,
    bool AllowLocalRegistration,
    bool OidcEnabled,
    string OidcDisplayName,
    bool SingleUser = false);

public sealed record UserMeDto(
    Guid Id,
    string Email,
    string DisplayName,
    UserRole Role,
    string Locale,
    string CsrfToken,
    int AtlasWaiting = 0);

public sealed record RegisterRequest(
    string Email,
    string DisplayName,
    string Password,
    string? InviteToken = null,
    string? SetupToken = null);

public sealed record LoginRequest(
    string Email,
    string Password);

public sealed record UpdateMeRequest(
    string? DisplayName,
    string? Locale);

public sealed record ResetPasswordRequest(
    string Token,
    string NewPassword);

public sealed record ChangePasswordRequest(
    string CurrentPassword,
    string NewPassword);

public sealed record AdminUserDto(
    Guid Id,
    string Email,
    string DisplayName,
    UserRole Role,
    bool IsActive,
    DateTimeOffset CreatedAt);

public sealed record CreateAdminUserRequest(
    string Email,
    string DisplayName,
    string Password,
    UserRole Role = UserRole.User);

public sealed record UpdateAdminUserRequest(
    UserRole? Role = null,
    bool? IsActive = null,
    string? DisplayName = null,
    string? Email = null,
    string? NewPassword = null);

public sealed record ResetLinkDto(
    string ResetUrl,
    DateTimeOffset ExpiresAt);

public sealed record AdminSettingsDto(
    bool AllowLocalRegistration,
    bool AllowOidcAutoProvision,
    bool OidcEnabled,
    string OidcDisplayName,
    string OidcIssuerUrl,
    string OidcClientId,
    bool OidcClientSecretConfigured,
    string OidcScopes,
    string? OidcAdminGroupClaim,
    string? OidcAdminGroupValue,
    string OsmTileUrl,
    string OsmTileAttribution,
    string RoutingProvider,
    string RoutingBaseUrl,
    bool RoutingApiKeyConfigured,
    string GeocodingProvider,
    string GeocodingBaseUrl,
    int MaxUploadMb,
    string DefaultUnits,
    string WeatherProvider,
    string WeatherBaseUrl,
    bool WeatherApiKeyConfigured,
    string DefaultTemperatureUnit,
    bool OidcRequireVerifiedEmail = true,
    string MapProvider = "osm",
    string GoogleMapType = "roadmap",
    bool GoogleApiKeyConfigured = false,
    int TileMaxZoom = 19,
    // Set only on the response of a save whose Google key check hit a used-up quota ("quota")
    string? GoogleKeyWarning = null,
    string TransitRoutingProvider = "motis",
    string TransitRoutingBaseUrl = "https://api.transitous.org");

public sealed record UpdateAdminSettingsRequest(
    bool AllowLocalRegistration,
    bool AllowOidcAutoProvision,
    bool OidcEnabled,
    string OidcDisplayName,
    string OidcIssuerUrl,
    string OidcClientId,
    string? OidcClientSecret,
    string OidcScopes,
    string? OidcAdminGroupClaim,
    string? OidcAdminGroupValue,
    string OsmTileUrl,
    string OsmTileAttribution,
    string RoutingProvider,
    string RoutingBaseUrl,
    string? RoutingApiKey,
    string GeocodingProvider,
    string GeocodingBaseUrl,
    int MaxUploadMb,
    string DefaultUnits,
    string WeatherProvider = "open-meteo",
    string WeatherBaseUrl = "",
    string? WeatherApiKey = null,
    string DefaultTemperatureUnit = "c",
    bool OidcRequireVerifiedEmail = true,
    string MapProvider = "osm",
    string GoogleMapType = "roadmap",
    string? GoogleApiKey = null,
    int TileMaxZoom = 19,
    bool ClearOidcClientSecret = false,
    bool ClearRoutingApiKey = false,
    bool ClearGoogleApiKey = false,
    bool ClearWeatherApiKey = false,
    string TransitRoutingProvider = "motis",
    string TransitRoutingBaseUrl = "https://api.transitous.org");

public sealed record BulkRouteRecalculateResponse(
    int QueuedCount,
    int SkippedCount,
    bool Truncated);

public sealed record PublicConfigDto(
    string OsmTileUrl,
    string OsmTileAttribution,
    string DefaultUnits,
    int MaxUploadMb,
    bool WeatherEnabled,
    string DefaultTemperatureUnit,
    string MapProvider = "osm",
    string GoogleMapType = "roadmap",
    int TileMaxZoom = 19,
    string GeocodingProvider = "photon",
    string RoutingProvider = "osrm",
    bool HasLocalTileFonts = false,
    bool TransitRoutingEnabled = false);
