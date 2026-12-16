using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.DTOs;

namespace Wegmarkerl.DataAccess.Settings;

public sealed class DataProtectionSettingsStore(
    IServiceScopeFactory scopeFactory,
    IDataProtectionProvider dataProtectionProvider) : ISettingsStore
{
    private readonly IDataProtector _protector = dataProtectionProvider.CreateProtector("Wegmarkerl.AppSettings.Secrets.v1");
    private readonly SemaphoreSlim _lock = new(1, 1);
    private RuntimeSettings? _cached;
    private long _version = 1;

    public long Version => Volatile.Read(ref _version);

    public async Task<RuntimeSettings> GetAsync(CancellationToken cancellationToken = default)
    {
        var cached = _cached;
        if (cached is not null)
        {
            return cached;
        }

        await _lock.WaitAsync(cancellationToken);
        try
        {
            if (_cached is not null)
            {
                return _cached;
            }

            using var scope = scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<IWegmarkerlDbContext>();
            var rows = await db.AppSettings.AsNoTracking().ToListAsync(cancellationToken);
            _cached = Materialize(rows);
            return _cached;
        }
        finally
        {
            _lock.Release();
        }
    }

    public async Task<RuntimeSettings> UpdateAsync(
        UpdateAdminSettingsRequest request,
        Guid updatedByUserId,
        CancellationToken cancellationToken = default)
    {
        await _lock.WaitAsync(cancellationToken);
        try
        {
            using var scope = scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<IWegmarkerlDbContext>();
            var existing = await db.AppSettings.ToDictionaryAsync(s => s.Key, cancellationToken);
            var now = DateTimeOffset.UtcNow;

            Upsert(db, existing, "auth.allowLocalRegistration", request.AllowLocalRegistration.ToString(), false, now, updatedByUserId);
            Upsert(db, existing, "auth.allowOidcAutoProvision", request.AllowOidcAutoProvision.ToString(), false, now, updatedByUserId);
            Upsert(db, existing, "oidc.enabled", request.OidcEnabled.ToString(), false, now, updatedByUserId);
            Upsert(db, existing, "oidc.displayName", request.OidcDisplayName ?? "SSO", false, now, updatedByUserId);
            Upsert(db, existing, "oidc.issuerUrl", (request.OidcIssuerUrl ?? string.Empty).Trim(), false, now, updatedByUserId);
            Upsert(db, existing, "oidc.clientId", request.OidcClientId ?? string.Empty, false, now, updatedByUserId);
            UpsertOrClearSecret(db, existing, "oidc.clientSecret", request.OidcClientSecret, request.ClearOidcClientSecret, now, updatedByUserId);
            Upsert(db, existing, "oidc.scopes", request.OidcScopes ?? "openid profile email", false, now, updatedByUserId);
            Upsert(db, existing, "oidc.adminGroupClaim", request.OidcAdminGroupClaim ?? string.Empty, false, now, updatedByUserId);
            Upsert(db, existing, "oidc.adminGroupValue", request.OidcAdminGroupValue ?? string.Empty, false, now, updatedByUserId);
            Upsert(db, existing, "oidc.requireVerifiedEmail", request.OidcRequireVerifiedEmail.ToString(), false, now, updatedByUserId);
            Upsert(db, existing, "map.osmTileUrl", (request.OsmTileUrl ?? string.Empty).Trim(), false, now, updatedByUserId);
            Upsert(db, existing, "map.osmTileAttribution", request.OsmTileAttribution ?? string.Empty, false, now, updatedByUserId);
            Upsert(db, existing, "map.provider", (request.MapProvider ?? "osm").Trim().ToLowerInvariant(), false, now, updatedByUserId);
            Upsert(db, existing, "map.tileMaxZoom", request.TileMaxZoom.ToString(System.Globalization.CultureInfo.InvariantCulture), false, now, updatedByUserId);
            Upsert(db, existing, "map.googleMapType", (request.GoogleMapType ?? "roadmap").Trim().ToLowerInvariant(), false, now, updatedByUserId);
            UpsertOrClearSecret(db, existing, "google.apiKey", request.GoogleApiKey, request.ClearGoogleApiKey, now, updatedByUserId);
            Upsert(db, existing, "routing.provider", (request.RoutingProvider ?? "osrm").Trim().ToLowerInvariant(), false, now, updatedByUserId);
            Upsert(db, existing, "routing.baseUrl", (request.RoutingBaseUrl ?? string.Empty).Trim(), false, now, updatedByUserId);
            UpsertOrClearSecret(db, existing, "routing.apiKey", request.RoutingApiKey, request.ClearRoutingApiKey, now, updatedByUserId);
            Upsert(db, existing, "routing.transitProvider", (request.TransitRoutingProvider ?? "motis").Trim().ToLowerInvariant(), false, now, updatedByUserId);
            Upsert(db, existing, "routing.transitBaseUrl", (request.TransitRoutingBaseUrl ?? string.Empty).Trim(), false, now, updatedByUserId);
            Upsert(db, existing, "geocoding.provider", (request.GeocodingProvider ?? "photon").ToLowerInvariant(), false, now, updatedByUserId);
            Upsert(db, existing, "geocoding.baseUrl", (request.GeocodingBaseUrl ?? string.Empty).Trim(), false, now, updatedByUserId);
            Upsert(db, existing, "uploads.maxMb", request.MaxUploadMb.ToString(), false, now, updatedByUserId);
            Upsert(db, existing, "app.defaultUnits", (request.DefaultUnits ?? "km").ToLowerInvariant(), false, now, updatedByUserId);
            Upsert(db, existing, "weather.provider", (request.WeatherProvider ?? "open-meteo").Trim().ToLowerInvariant(), false, now, updatedByUserId);
            Upsert(db, existing, "weather.baseUrl", (request.WeatherBaseUrl ?? string.Empty).Trim(), false, now, updatedByUserId);
            UpsertOrClearSecret(db, existing, "weather.apiKey", request.WeatherApiKey, request.ClearWeatherApiKey, now, updatedByUserId);
            Upsert(db, existing, "weather.defaultTemperatureUnit", (request.DefaultTemperatureUnit ?? "c").Trim().ToLowerInvariant(), false, now, updatedByUserId);

            await db.SaveChangesAsync(cancellationToken);

            var rows = await db.AppSettings.AsNoTracking().ToListAsync(cancellationToken);
            _cached = Materialize(rows);
            Interlocked.Increment(ref _version);
            return _cached;
        }
        finally
        {
            _lock.Release();
        }
    }

    public async Task EnsureDefaultsAsync(CancellationToken cancellationToken = default)
    {
        using var scope = scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<IWegmarkerlDbContext>();
        if (await db.AppSettings.AnyAsync(cancellationToken))
        {
            return;
        }

        var d = new RuntimeSettings();
        var now = DateTimeOffset.UtcNow;
        var defaults = new Dictionary<string, string>
        {
            ["auth.allowLocalRegistration"] = d.AllowLocalRegistration.ToString(),
            ["auth.allowOidcAutoProvision"] = d.AllowOidcAutoProvision.ToString(),
            ["oidc.enabled"] = d.OidcEnabled.ToString(),
            ["oidc.displayName"] = d.OidcDisplayName,
            ["oidc.issuerUrl"] = d.OidcIssuerUrl,
            ["oidc.clientId"] = d.OidcClientId,
            ["oidc.scopes"] = d.OidcScopes,
            ["oidc.requireVerifiedEmail"] = d.OidcRequireVerifiedEmail.ToString(),
            ["map.osmTileUrl"] = d.OsmTileUrl,
            ["map.osmTileAttribution"] = d.OsmTileAttribution,
            ["map.provider"] = d.MapProvider,
            ["map.googleMapType"] = d.GoogleMapType,
            ["routing.provider"] = d.RoutingProvider,
            ["routing.baseUrl"] = d.RoutingBaseUrl,
            ["routing.transitProvider"] = d.TransitRoutingProvider,
            ["routing.transitBaseUrl"] = d.TransitRoutingBaseUrl,
            ["geocoding.provider"] = d.GeocodingProvider,
            ["geocoding.baseUrl"] = d.GeocodingBaseUrl,
            ["uploads.maxMb"] = d.MaxUploadMb.ToString(),
            ["app.defaultUnits"] = d.DefaultUnits,
            ["weather.provider"] = d.WeatherProvider,
            ["weather.baseUrl"] = d.WeatherBaseUrl,
            ["weather.defaultTemperatureUnit"] = d.DefaultTemperatureUnit
        };

        foreach (var (k, v) in defaults)
        {
            db.AppSettings.Add(new AppSetting
            {
                Key = k,
                Value = v,
                IsSecret = false,
                UpdatedAt = now
            });
        }

        await db.SaveChangesAsync(cancellationToken);
    }

    private void UpsertOrClearSecret(
        IWegmarkerlDbContext db,
        Dictionary<string, AppSetting> existing,
        string key,
        string? rawValue,
        bool clear,
        DateTimeOffset now,
        Guid updatedBy)
    {
        if (clear)
        {
            if (existing.TryGetValue(key, out var row))
            {
                db.AppSettings.Remove(row);
                existing.Remove(key);
            }
            return;
        }

        if (!string.IsNullOrWhiteSpace(rawValue))
        {
            Upsert(db, existing, key, _protector.Protect(rawValue.Trim()), true, now, updatedBy);
        }
    }

    private static void Upsert(
        IWegmarkerlDbContext db,
        Dictionary<string, AppSetting> existing,
        string key,
        string value,
        bool isSecret,
        DateTimeOffset now,
        Guid updatedBy)
    {
        if (existing.TryGetValue(key, out var row))
        {
            row.Value = value;
            row.IsSecret = isSecret;
            row.UpdatedAt = now;
            row.UpdatedByUserId = updatedBy;
        }
        else
        {
            db.AppSettings.Add(new AppSetting
            {
                Key = key,
                Value = value,
                IsSecret = isSecret,
                UpdatedAt = now,
                UpdatedByUserId = updatedBy
            });
        }
    }

    private RuntimeSettings Materialize(IReadOnlyList<AppSetting> rows)
    {
        var map = rows.ToDictionary(r => r.Key, r => r);
        var d = new RuntimeSettings();

        string GetStr(string key, string fallback) =>
            map.TryGetValue(key, out var row) ? row.Value : fallback;

        bool GetBool(string key, bool fallback) =>
            map.TryGetValue(key, out var row) && bool.TryParse(row.Value, out var b) ? b : fallback;

        int GetInt(string key, int fallback) =>
            map.TryGetValue(key, out var row) && int.TryParse(row.Value, out var i) ? i : fallback;

        string? GetSecret(string key)
        {
            if (!map.TryGetValue(key, out var row) || string.IsNullOrEmpty(row.Value))
            {
                return null;
            }
            if (!row.IsSecret)
            {
                return row.Value;
            }
            try
            {
                return _protector.Unprotect(row.Value);
            }
            catch
            {
                return null;
            }
        }

        var adminGroupClaim = GetStr("oidc.adminGroupClaim", string.Empty);
        var adminGroupValue = GetStr("oidc.adminGroupValue", string.Empty);

        return new RuntimeSettings
        {
            AllowLocalRegistration = GetBool("auth.allowLocalRegistration", d.AllowLocalRegistration),
            AllowOidcAutoProvision = GetBool("auth.allowOidcAutoProvision", d.AllowOidcAutoProvision),
            OidcEnabled = GetBool("oidc.enabled", d.OidcEnabled),
            OidcDisplayName = GetStr("oidc.displayName", d.OidcDisplayName),
            OidcIssuerUrl = GetStr("oidc.issuerUrl", d.OidcIssuerUrl),
            OidcClientId = GetStr("oidc.clientId", d.OidcClientId),
            OidcClientSecret = GetSecret("oidc.clientSecret"),
            OidcScopes = GetStr("oidc.scopes", d.OidcScopes),
            OidcAdminGroupClaim = string.IsNullOrWhiteSpace(adminGroupClaim) ? null : adminGroupClaim,
            OidcAdminGroupValue = string.IsNullOrWhiteSpace(adminGroupValue) ? null : adminGroupValue,
            OidcRequireVerifiedEmail = GetBool("oidc.requireVerifiedEmail", d.OidcRequireVerifiedEmail),
            OsmTileUrl = GetStr("map.osmTileUrl", d.OsmTileUrl),
            OsmTileAttribution = GetStr("map.osmTileAttribution", d.OsmTileAttribution),
            MapProvider = GetStr("map.provider", d.MapProvider),
            GoogleMapType = GetStr("map.googleMapType", d.GoogleMapType),
            TileMaxZoom = GetInt("map.tileMaxZoom", d.TileMaxZoom),
            GoogleApiKey = GetSecret("google.apiKey"),
            RoutingProvider = GetStr("routing.provider", d.RoutingProvider),
            RoutingBaseUrl = GetStr("routing.baseUrl", d.RoutingBaseUrl),
            RoutingApiKey = GetSecret("routing.apiKey"),
            TransitRoutingProvider = GetStr("routing.transitProvider", d.TransitRoutingProvider),
            TransitRoutingBaseUrl = GetStr("routing.transitBaseUrl", d.TransitRoutingBaseUrl),
            GeocodingProvider = GetStr("geocoding.provider", d.GeocodingProvider),
            GeocodingBaseUrl = GetStr("geocoding.baseUrl", d.GeocodingBaseUrl),
            MaxUploadMb = GetInt("uploads.maxMb", d.MaxUploadMb),
            DefaultUnits = GetStr("app.defaultUnits", d.DefaultUnits),
            WeatherProvider = GetStr("weather.provider", d.WeatherProvider),
            WeatherBaseUrl = GetStr("weather.baseUrl", d.WeatherBaseUrl),
            WeatherApiKey = GetSecret("weather.apiKey"),
            DefaultTemperatureUnit = GetStr("weather.defaultTemperatureUnit", d.DefaultTemperatureUnit)
        };
    }
}
