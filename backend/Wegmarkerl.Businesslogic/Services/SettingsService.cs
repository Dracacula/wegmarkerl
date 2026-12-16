using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Businesslogic.Storage;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Helpers;

namespace Wegmarkerl.Businesslogic.Services;

public sealed class SettingsService(
    ISettingsStore store,
    IGoogleKeyValidator googleKeyValidator,
    OutboundUrlOptions? urlOptions = null,
    SelfHostedTilesOptions? tilesOptions = null)
{
    public async Task<AdminSettingsDto> GetAdminSettingsAsync(CancellationToken cancellationToken = default)
    {
        var settings = await store.GetAsync(cancellationToken);
        return DtoMapper.ToAdminDto(settings);
    }

    public async Task<AdminSettingsDto> UpdateAdminSettingsAsync(
        UpdateAdminSettingsRequest request,
        Guid adminUserId,
        CancellationToken cancellationToken = default)
    {
        if (request.MaxUploadMb is < 1 or > 500)
        {
            throw new ValidationException("MaxUploadMb must be between 1 and 500.");
        }

        if (request.TileMaxZoom is < 1 or > 22)
        {
            throw new ValidationException("TileMaxZoom must be between 1 and 22.");
        }

        var allowedMapProviders = new[] { "osm", "google" };
        if (!allowedMapProviders.Contains(request.MapProvider, StringComparer.OrdinalIgnoreCase))
        {
            throw new ValidationException("Unsupported map provider.");
        }

        var allowedGoogleMapTypes = new[] { "roadmap", "satellite", "hybrid", "terrain" };
        if (!allowedGoogleMapTypes.Contains(request.GoogleMapType, StringComparer.OrdinalIgnoreCase))
        {
            throw new ValidationException("Unsupported Google map type.");
        }

        var current = await store.GetAsync(cancellationToken);
        var allowPrivateUrls = urlOptions?.AllowPrivateProviderUrls ?? false;
        var trustedHosts = urlOptions?.TrustedProviderHosts;

        var googleMapActive = string.Equals(request.MapProvider, "google", StringComparison.OrdinalIgnoreCase);
        string? keyToCheck = null;
        if (googleMapActive)
        {
            var newKey = request.ClearGoogleApiKey || string.IsNullOrWhiteSpace(request.GoogleApiKey)
                ? null
                : request.GoogleApiKey.Trim();
            var hasExistingKey = !request.ClearGoogleApiKey && !string.IsNullOrEmpty(current.GoogleApiKey);
            if (newKey is null && !hasExistingKey)
            {
                throw new ValidationException("A Google Maps Platform API key is required to use the Google map.");
            }

            // Test the key only when it is new or Google is being switched on (each test costs a little).
            var switchingOn = !string.Equals(current.MapProvider, "google", StringComparison.OrdinalIgnoreCase);
            if (newKey is not null || switchingOn)
            {
                keyToCheck = newKey ?? current.GoogleApiKey;
            }
        }

        // Google Maps Platform terms: Google routes and place results may only be shown on a Google map.
        if (!googleMapActive &&
            (string.Equals(request.RoutingProvider, "google", StringComparison.OrdinalIgnoreCase) ||
             string.Equals(request.GeocodingProvider, "google", StringComparison.OrdinalIgnoreCase)))
        {
            throw new ValidationException("Google routing and place search require the Google map provider.");
        }

        var allowedRouting = new[] { "osrm", "openrouteservice", "valhalla", "google", "none" };
        if (!allowedRouting.Contains(request.RoutingProvider, StringComparer.OrdinalIgnoreCase))
        {
            throw new ValidationException("Unsupported routing provider.");
        }

        var allowedTransitRouting = new[] { "none", "motis" };
        if (!allowedTransitRouting.Contains(request.TransitRoutingProvider, StringComparer.OrdinalIgnoreCase))
        {
            throw new ValidationException("Unsupported transit routing provider.");
        }

        var allowedGeocoding = new[] { "photon", "nominatim", "google" };
        if (!allowedGeocoding.Contains(request.GeocodingProvider, StringComparer.OrdinalIgnoreCase))
        {
            throw new ValidationException("Unsupported geocoding provider.");
        }

        var allowedUnits = new[] { "km", "mi" };
        if (!allowedUnits.Contains(request.DefaultUnits, StringComparer.OrdinalIgnoreCase))
        {
            throw new ValidationException("DefaultUnits must be 'km' or 'mi'.");
        }

        var allowedWeatherProviders = new[] { "open-meteo", "openweathermap", "weatherapi", "disabled" };
        if (!allowedWeatherProviders.Contains(request.WeatherProvider, StringComparer.OrdinalIgnoreCase))
        {
            throw new ValidationException("Unsupported weather provider.");
        }

        // OIDC identity providers stay under the stricter AllowPrivateProviderUrls check only;
        // TrustedProviderHosts is scoped to data providers (routing, geocoding, weather, tiles).
        await OutboundUrlValidator.ValidateAsync(request.OidcIssuerUrl, nameof(request.OidcIssuerUrl), allowPrivateUrls, cancellationToken);
        await OutboundUrlValidator.ValidateAsync(request.RoutingBaseUrl, nameof(request.RoutingBaseUrl), allowPrivateUrls, cancellationToken, trustedHosts);
        await OutboundUrlValidator.ValidateAsync(request.TransitRoutingBaseUrl, nameof(request.TransitRoutingBaseUrl), allowPrivateUrls, cancellationToken, trustedHosts);
        await OutboundUrlValidator.ValidateAsync(request.GeocodingBaseUrl, nameof(request.GeocodingBaseUrl), allowPrivateUrls, cancellationToken, trustedHosts);
        await OutboundUrlValidator.ValidateAsync(request.WeatherBaseUrl, nameof(request.WeatherBaseUrl), allowPrivateUrls, cancellationToken, trustedHosts);
        if (!OutboundUrlValidator.IsSafeSameOriginSelfHostedTilePath(request.OsmTileUrl))
        {
            await OutboundUrlValidator.ValidateAsync(request.OsmTileUrl, nameof(request.OsmTileUrl), allowPrivateUrls, cancellationToken, trustedHosts);
        }

        var allowedTemperatureUnits = new[] { "c", "f" };
        if (!allowedTemperatureUnits.Contains(request.DefaultTemperatureUnit, StringComparer.OrdinalIgnoreCase))
        {
            throw new ValidationException("DefaultTemperatureUnit must be 'c' or 'f'.");
        }

        string? keyWarning = null;
        if (keyToCheck is not null)
        {
            var problem = await googleKeyValidator.ValidateAsync(keyToCheck, cancellationToken);
            if (problem is { Code: "quota" })
            {
                // The key itself is fine; Google's limit resets on its own.
                keyWarning = problem.Code;
            }
            else if (problem is not null)
            {
                throw new GoogleKeyException(problem);
            }
        }

        // Prevent secret exfiltration when a provider URL is swapped without providing a new secret.
        var effectiveRequest = request;
        if (DidUrlChange(current.OidcIssuerUrl, request.OidcIssuerUrl) &&
            string.IsNullOrWhiteSpace(request.OidcClientSecret))
        {
            effectiveRequest = effectiveRequest with { ClearOidcClientSecret = true };
        }

        if (DidUrlChange(current.RoutingBaseUrl, request.RoutingBaseUrl) &&
            string.IsNullOrWhiteSpace(request.RoutingApiKey))
        {
            effectiveRequest = effectiveRequest with { ClearRoutingApiKey = true };
        }

        var nextWeatherBaseUrl = NormalizeUrlForComparison(request.WeatherBaseUrl);
        if (!string.IsNullOrEmpty(nextWeatherBaseUrl) &&
            DidUrlChange(current.WeatherBaseUrl, request.WeatherBaseUrl) &&
            string.IsNullOrWhiteSpace(request.WeatherApiKey))
        {
            effectiveRequest = effectiveRequest with { ClearWeatherApiKey = true };
        }

        var updated = await store.UpdateAsync(effectiveRequest, adminUserId, cancellationToken);
        return DtoMapper.ToAdminDto(updated) with { GoogleKeyWarning = keyWarning };
    }

    private static bool DidUrlChange(string? previousUrl, string? nextUrl) =>
        !string.Equals(
            NormalizeUrlForComparison(previousUrl),
            NormalizeUrlForComparison(nextUrl),
            StringComparison.OrdinalIgnoreCase);

    private static string NormalizeUrlForComparison(string? url) =>
        (url ?? string.Empty).Trim().TrimEnd('/');

    public async Task<PublicConfigDto> GetPublicConfigAsync(CancellationToken cancellationToken = default)
    {
        var settings = await store.GetAsync(cancellationToken);
        return DtoMapper.ToPublicDto(settings) with
        {
            HasLocalTileFonts = tilesOptions?.HasLocalFonts() == true
        };
    }
}
