using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Entities.DTOs;

public sealed record RouteRequest(
    double FromLatitude,
    double FromLongitude,
    double ToLatitude,
    double ToLongitude,
    TravelMode Mode,
    string BaseUrl,
    string? ApiKey,
    DateTimeOffset? DepartureTimeUtc = null);

public sealed record RouteResult(
    int DurationMinutes,
    int DistanceMeters,
    string? RouteGeoJson);

public sealed record GeocodingResult(
    string DisplayName,
    string Name,
    double Latitude,
    double Longitude,
    string? Address);

public sealed record WeatherRequest(
    double Latitude,
    double Longitude,
    DateOnly Date,
    string BaseUrl,
    string? ApiKey);

public sealed record WeatherHourSlot(
    int Hour,
    double TemperatureC,
    double? FeelsLikeC,
    WeatherCondition Condition,
    int? PrecipitationProbability,
    double? WindSpeedKmh);

public sealed record LocationDayWeather(
    WeatherCondition Condition,
    double TempMinC,
    double TempMaxC,
    int? PrecipitationProbability,
    double? WindSpeedKmh,
    IReadOnlyList<WeatherHourSlot> Hours);

public sealed record StoredFileResult(
    string StorageKey,
    string ContentType,
    long SizeBytes);

public sealed record OidcLoginChallenge(
    string AuthorizationUrl,
    string State,
    string CodeVerifier,
    string Nonce,
    string ReturnUrl);

public sealed record OidcUserInfo(
    string Subject,
    string Email,
    bool EmailVerified,
    string DisplayName,
    bool IsAdminFromGroup,
    string Issuer = "");

/// <summary>
/// Why Google refused a key. Code: invalidKey | serviceDisabled | rejected | unreachable, or quota
/// (the key works but an API's quota is used up; saving still goes through).
/// </summary>
public sealed record GoogleKeyProblem(string Code, string? Api);

public sealed record MapTile(byte[] Content, string ContentType, string? CacheControl);

/// <summary>An area and the deepest zoom Google has imagery for inside it.</summary>
public sealed record MaxZoomRect(int MaxZoom, double North, double South, double East, double West);

/// <summary>
/// Google copyright for the visible area, the deepest zoom Google has at its centre, and Google's
/// areas so the browser can apply the limit while the view moves.
/// </summary>
public sealed record MapViewport(string Copyright, int MaxZoom, IReadOnlyList<MaxZoomRect> MaxZoomRects);
