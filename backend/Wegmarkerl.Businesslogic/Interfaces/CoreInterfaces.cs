using Wegmarkerl.Entities;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Businesslogic.Interfaces;

public interface IRoutingProvider
{
    string ProviderKey { get; }

    /// <summary>Road/path modes by default; providers with transit support override this.</summary>
    bool SupportsMode(TravelMode mode) => mode is TravelMode.Walk or TravelMode.Bike or TravelMode.Car;

    Task<RouteResult?> CalculateRouteAsync(RouteRequest request, CancellationToken cancellationToken = default);
}

public interface IRoutingProviderResolver
{
    IRoutingProvider Resolve(string providerKey);
}

public interface IGeocodingProvider
{
    string ProviderKey { get; }
    Task<IReadOnlyList<GeocodingResult>> SearchAsync(
        string query,
        string lang,
        string baseUrl,
        string? apiKey,
        CancellationToken cancellationToken = default);
}

public interface IGeocodingProviderResolver
{
    IGeocodingProvider Resolve(string providerKey);
}

public interface IWeatherProvider
{
    string ProviderKey { get; }
    bool RequiresApiKey { get; }
    Task<LocationDayWeather?> GetDayForecastAsync(WeatherRequest request, CancellationToken cancellationToken = default);
}

public interface IWeatherProviderResolver
{
    IWeatherProvider? Resolve(string providerKey);
}

public interface IFileStorage
{
    Task<StoredFileResult> SaveAsync(
        Stream content,
        string fileName,
        string contentType,
        long maxBytes,
        CancellationToken cancellationToken = default);

    Task<Stream> OpenReadAsync(string storageKey, CancellationToken cancellationToken = default);

    /// <summary>Deletes the file and everything derived from it.</summary>
    Task DeleteAsync(string storageKey, CancellationToken cancellationToken = default);

    /// <summary>A file made from a stored one, such as a smaller picture; null until it has been saved.</summary>
    Stream? OpenDerived(string storageKey, string variant);
    Task SaveDerivedAsync(string storageKey, string variant, ReadOnlyMemory<byte> content, CancellationToken cancellationToken = default);
}

public interface IPasswordHasher
{
    string HashPassword(string password);
    bool VerifyPassword(string password, string passwordHash);
}

public interface ITokenGenerator
{
    string GenerateUrlSafeToken(int byteLength = 32);
    string HashToken(string rawToken);
}

public interface ITripAuthorizationService
{
    Task<TripRole?> GetRoleAsync(Guid tripId, Guid userId, CancellationToken cancellationToken = default);
    Task<TripRole> EnsureCanReadAsync(Guid tripId, Guid userId, CancellationToken cancellationToken = default);
    Task<TripRole> EnsureCanEditAsync(Guid tripId, Guid userId, CancellationToken cancellationToken = default);
    Task EnsureIsOwnerAsync(Guid tripId, Guid userId, CancellationToken cancellationToken = default);
    Task<ShareLink> ResolveActiveShareAsync(string token, CancellationToken cancellationToken = default);
    Task<Attachment> AuthorizeAttachmentAsync(Guid attachmentId, Guid userId, CancellationToken cancellationToken = default);
    Task<Attachment> AuthorizeSharedAttachmentAsync(string shareToken, Guid attachmentId, CancellationToken cancellationToken = default);
}
