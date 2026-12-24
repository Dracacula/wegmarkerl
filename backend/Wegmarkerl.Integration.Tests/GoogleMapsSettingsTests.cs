using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Wegmarkerl.Entities.DTOs;
using Xunit;

namespace Wegmarkerl.Integration.Tests;

public sealed class GoogleMapsSettingsTests
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() }
    };

    internal static async Task RegisterAdminAsync(HttpClient client, string email)
    {
        var resp = await client.PostAsJsonAsync("/api/auth/register", new RegisterRequest(email, "Maps Admin", "Password123!", SetupToken: TestSetup.Token));
        Assert.Equal(HttpStatusCode.Created, resp.StatusCode);
        var me = await resp.Content.ReadFromJsonAsync<UserMeDto>(JsonOptions);
        client.DefaultRequestHeaders.Remove("X-CSRF-Token");
        client.DefaultRequestHeaders.Add("X-CSRF-Token", me!.CsrfToken);
    }

    internal static UpdateAdminSettingsRequest ToUpdate(
        AdminSettingsDto c,
        string? mapProvider = null,
        string? googleMapType = null,
        string? googleApiKey = null,
        string? routingProvider = null,
        string? geocodingProvider = null,
        int? tileMaxZoom = null) => new(
            AllowLocalRegistration: c.AllowLocalRegistration,
            AllowOidcAutoProvision: c.AllowOidcAutoProvision,
            OidcEnabled: c.OidcEnabled,
            OidcDisplayName: c.OidcDisplayName,
            OidcIssuerUrl: c.OidcIssuerUrl,
            OidcClientId: c.OidcClientId,
            OidcClientSecret: null,
            OidcScopes: c.OidcScopes,
            OidcAdminGroupClaim: c.OidcAdminGroupClaim,
            OidcAdminGroupValue: c.OidcAdminGroupValue,
            OsmTileUrl: c.OsmTileUrl,
            OsmTileAttribution: c.OsmTileAttribution,
            RoutingProvider: routingProvider ?? c.RoutingProvider,
            RoutingBaseUrl: c.RoutingBaseUrl,
            RoutingApiKey: null,
            GeocodingProvider: geocodingProvider ?? c.GeocodingProvider,
            GeocodingBaseUrl: c.GeocodingBaseUrl,
            MaxUploadMb: c.MaxUploadMb,
            DefaultUnits: c.DefaultUnits,
            WeatherProvider: c.WeatherProvider,
            WeatherBaseUrl: c.WeatherBaseUrl,
            WeatherApiKey: null,
            DefaultTemperatureUnit: c.DefaultTemperatureUnit,
            OidcRequireVerifiedEmail: c.OidcRequireVerifiedEmail,
            MapProvider: mapProvider ?? c.MapProvider,
            GoogleMapType: googleMapType ?? c.GoogleMapType,
            GoogleApiKey: googleApiKey,
            TileMaxZoom: tileMaxZoom ?? c.TileMaxZoom);

    internal static async Task<AdminSettingsDto> GetSettingsAsync(HttpClient admin) =>
        (await admin.GetFromJsonAsync<AdminSettingsDto>("/api/admin/settings", JsonOptions))!;

    [Fact]
    public async Task Defaults_AreOsmRoadmapWithoutKeyAtZoom19_AndTheZoomIsSavedAndPublished()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var admin = factory.CreateCookieClient();
        using var anon = factory.CreateCookieClient();
        await RegisterAdminAsync(admin, "maps-defaults@wegmarkerl.test");

        var s = await GetSettingsAsync(admin);
        Assert.Equal("osm", s.MapProvider);
        Assert.Equal("roadmap", s.GoogleMapType);
        Assert.False(s.GoogleApiKeyConfigured);

        var pub = await anon.GetFromJsonAsync<PublicConfigDto>("/api/config", JsonOptions);
        Assert.Equal("osm", pub!.MapProvider);
        Assert.Equal("roadmap", pub.GoogleMapType);

        Assert.Equal(19, s.TileMaxZoom);
        Assert.Equal(19, (await anon.GetFromJsonAsync<PublicConfigDto>("/api/config", JsonOptions))!.TileMaxZoom);

        var resp = await admin.PutAsJsonAsync("/api/admin/settings", ToUpdate(s, tileMaxZoom: 17));
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        Assert.Equal(17, (await GetSettingsAsync(admin)).TileMaxZoom);
        Assert.Equal(17, (await anon.GetFromJsonAsync<PublicConfigDto>("/api/config", JsonOptions))!.TileMaxZoom);
    }

    [Fact]
    public async Task InvalidMapSettings_AreRejected()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var admin = factory.CreateCookieClient();
        await RegisterAdminAsync(admin, "maps-invalid@wegmarkerl.test");
        var s = await GetSettingsAsync(admin);

        var invalid = new (string Case, UpdateAdminSettingsRequest Request)[]
        {
            ("tile zoom 0", ToUpdate(s, tileMaxZoom: 0)),
            ("tile zoom 23", ToUpdate(s, tileMaxZoom: 23)),
            ("google map without key", ToUpdate(s, mapProvider: "google")),
            ("unknown map provider", ToUpdate(s, mapProvider: "bing", googleMapType: "roadmap", googleApiKey: "AIza-test")),
            ("unknown map type", ToUpdate(s, mapProvider: "google", googleMapType: "streetview", googleApiKey: "AIza-test")),
            ("google routing on an OSM map", ToUpdate(s, mapProvider: "osm", googleApiKey: "AIza-test", routingProvider: "google", geocodingProvider: "photon")),
            ("google geocoding on an OSM map", ToUpdate(s, mapProvider: "osm", googleApiKey: "AIza-test", routingProvider: "osrm", geocodingProvider: "google"))
        };

        foreach (var (name, request) in invalid)
        {
            var resp = await admin.PutAsJsonAsync("/api/admin/settings", request);
            Assert.Equal((name, HttpStatusCode.BadRequest), (name, resp.StatusCode));
        }
    }

    [Fact]
    public async Task GoogleMap_WithKey_SavesEncryptedKeyNeverReturnedAndKeepsItOnLaterSaves()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var admin = factory.CreateCookieClient();
        using var anon = factory.CreateCookieClient();
        await RegisterAdminAsync(admin, "maps-key@wegmarkerl.test");
        var s = await GetSettingsAsync(admin);

        var resp = await admin.PutAsJsonAsync(
            "/api/admin/settings",
            ToUpdate(s, mapProvider: "google", googleMapType: "hybrid", googleApiKey: "AIza-secret-key-123",
                routingProvider: "google", geocodingProvider: "google"));
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        var body = await resp.Content.ReadAsStringAsync();
        Assert.DoesNotContain("AIza-secret-key-123", body);

        var saved = await GetSettingsAsync(admin);
        Assert.Equal("google", saved.MapProvider);
        Assert.Equal("hybrid", saved.GoogleMapType);
        Assert.True(saved.GoogleApiKeyConfigured);
        Assert.Equal("google", saved.RoutingProvider);
        Assert.Equal("google", saved.GeocodingProvider);

        // A later save without a key keeps the stored key (Google stays valid)
        var again = await admin.PutAsJsonAsync("/api/admin/settings", ToUpdate(saved));
        Assert.Equal(HttpStatusCode.OK, again.StatusCode);
        Assert.True((await GetSettingsAsync(admin)).GoogleApiKeyConfigured);

        var pubRaw = await anon.GetStringAsync("/api/config");
        Assert.DoesNotContain("AIza-secret-key-123", pubRaw);
        var pub = JsonSerializer.Deserialize<PublicConfigDto>(pubRaw, JsonOptions);
        Assert.Equal("google", pub!.MapProvider);
        Assert.Equal("hybrid", pub.GoogleMapType);
    }

    [Fact]
    public async Task FailedKeyCheck_Returns400AndSavesNothing_WhileUsedUpQuotaSavesAndWarns()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var admin = factory.CreateCookieClient();
        await RegisterAdminAsync(admin, "maps-keycheck-fail@wegmarkerl.test");
        var s = await GetSettingsAsync(admin);
        factory.FakeKeyValidator.Problem = new GoogleKeyProblem("serviceDisabled", "Routes API");

        var resp = await admin.PutAsJsonAsync("/api/admin/settings", ToUpdate(s, mapProvider: "google", googleApiKey: "AIza-new"));

        Assert.Equal(HttpStatusCode.BadRequest, resp.StatusCode);
        var problem = await resp.Content.ReadFromJsonAsync<JsonElement>(JsonOptions);
        Assert.Equal("serviceDisabled", problem.GetProperty("code").GetString());
        Assert.Equal("googleApiKey", problem.GetProperty("field").GetString());
        Assert.Equal("Routes API", problem.GetProperty("api").GetString());
        Assert.Equal(["AIza-new"], factory.FakeKeyValidator.CheckedKeys);

        var after = await GetSettingsAsync(admin);
        Assert.Equal("osm", after.MapProvider);
        Assert.False(after.GoogleApiKeyConfigured);

        factory.FakeKeyValidator.Problem = new GoogleKeyProblem("quota", "Routes API");

        var quota = await admin.PutAsJsonAsync("/api/admin/settings", ToUpdate(after, mapProvider: "google", googleApiKey: "AIza-new"));

        Assert.Equal(HttpStatusCode.OK, quota.StatusCode);
        var saved = (await quota.Content.ReadFromJsonAsync<AdminSettingsDto>(JsonOptions))!;
        Assert.Equal("quota", saved.GoogleKeyWarning);
        Assert.Equal("google", saved.MapProvider);
        Assert.True(saved.GoogleApiKeyConfigured);
        // The warning belongs to that save only
        Assert.Null((await GetSettingsAsync(admin)).GoogleKeyWarning);
    }

    [Fact]
    public async Task KeyCheck_RunsOnNewKeyOrSwitchingGoogleOn_NotOnUnrelatedSaves()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var admin = factory.CreateCookieClient();
        await RegisterAdminAsync(admin, "maps-keycheck-when@wegmarkerl.test");
        var s = await GetSettingsAsync(admin);

        // New key + Google on -> checked
        Assert.Equal(HttpStatusCode.OK, (await admin.PutAsJsonAsync("/api/admin/settings",
            ToUpdate(s, mapProvider: "google", googleApiKey: "AIza-1"))).StatusCode);
        Assert.Equal(["AIza-1"], factory.FakeKeyValidator.CheckedKeys);

        // Unrelated save while Google stays on, no new key -> not checked
        var google = await GetSettingsAsync(admin);
        Assert.Equal(HttpStatusCode.OK, (await admin.PutAsJsonAsync("/api/admin/settings",
            ToUpdate(google, tileMaxZoom: 18))).StatusCode);
        Assert.Single(factory.FakeKeyValidator.CheckedKeys);

        // Switch to OSM (not checked), then back to Google with the stored key -> checked with stored key
        var toOsm = ToUpdate(google, mapProvider: "osm", routingProvider: "osrm", geocodingProvider: "photon");
        Assert.Equal(HttpStatusCode.OK, (await admin.PutAsJsonAsync("/api/admin/settings", toOsm)).StatusCode);
        Assert.Single(factory.FakeKeyValidator.CheckedKeys);

        var osm = await GetSettingsAsync(admin);
        Assert.Equal(HttpStatusCode.OK, (await admin.PutAsJsonAsync("/api/admin/settings",
            ToUpdate(osm, mapProvider: "google"))).StatusCode);
        Assert.Equal(["AIza-1", "AIza-1"], factory.FakeKeyValidator.CheckedKeys);
    }
}
