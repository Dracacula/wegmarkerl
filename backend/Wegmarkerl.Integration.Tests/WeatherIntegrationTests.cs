using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Wegmarkerl.DataAccess.Persistence;
using Xunit;

namespace Wegmarkerl.Integration.Tests;

public sealed class WeatherIntegrationTests
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() }
    };

    private static async Task<UserMeDto> RegisterAndAttachCsrfAsync(
        HttpClient client,
        string email,
        string displayName,
        string password = "Password123!")
    {
        var resp = await client.PostAsJsonAsync("/api/auth/register", new RegisterRequest(email, displayName, password, SetupToken: TestSetup.Token));
        Assert.Equal(HttpStatusCode.Created, resp.StatusCode);
        var me = await resp.Content.ReadFromJsonAsync<UserMeDto>(JsonOptions);
        Assert.NotNull(me);
        client.DefaultRequestHeaders.Remove("X-CSRF-Token");
        client.DefaultRequestHeaders.Add("X-CSRF-Token", me!.CsrfToken);
        return me;
    }

    private static async Task<AdminSettingsDto> GetSettingsAsync(HttpClient adminClient)
    {
        var settings = await adminClient.GetFromJsonAsync<AdminSettingsDto>("/api/admin/settings", JsonOptions);
        Assert.NotNull(settings);
        return settings!;
    }

    private static UpdateAdminSettingsRequest ToUpdateRequest(
        AdminSettingsDto current,
        string? weatherProvider = null,
        string? weatherBaseUrl = null,
        string? weatherApiKey = null,
        string? defaultTemperatureUnit = null) => new(
            AllowLocalRegistration: current.AllowLocalRegistration,
            AllowOidcAutoProvision: current.AllowOidcAutoProvision,
            OidcEnabled: current.OidcEnabled,
            OidcDisplayName: current.OidcDisplayName,
            OidcIssuerUrl: current.OidcIssuerUrl,
            OidcClientId: current.OidcClientId,
            OidcClientSecret: null,
            OidcScopes: current.OidcScopes,
            OidcAdminGroupClaim: current.OidcAdminGroupClaim,
            OidcAdminGroupValue: current.OidcAdminGroupValue,
            OsmTileUrl: current.OsmTileUrl,
            OsmTileAttribution: current.OsmTileAttribution,
            RoutingProvider: current.RoutingProvider,
            RoutingBaseUrl: current.RoutingBaseUrl,
            RoutingApiKey: null,
            GeocodingProvider: current.GeocodingProvider,
            GeocodingBaseUrl: current.GeocodingBaseUrl,
            MaxUploadMb: current.MaxUploadMb,
            DefaultUnits: current.DefaultUnits,
            WeatherProvider: weatherProvider ?? current.WeatherProvider,
            WeatherBaseUrl: weatherBaseUrl ?? current.WeatherBaseUrl,
            WeatherApiKey: weatherApiKey,
            DefaultTemperatureUnit: defaultTemperatureUnit ?? current.DefaultTemperatureUnit);

    [Fact]
    public async Task WeatherSettings_ValidationEncryptedSecretPreservationAndPublicConfig()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var adminClient = factory.CreateCookieClient();
        using var anonClient = factory.CreateCookieClient();

        await RegisterAndAttachCsrfAsync(adminClient, "weather-admin@wegmarkerl.test", "Weather Admin");
        var current = await GetSettingsAsync(adminClient);

        Assert.Equal("open-meteo", current.WeatherProvider);
        Assert.Equal(string.Empty, current.WeatherBaseUrl);
        Assert.False(current.WeatherApiKeyConfigured);
        Assert.Equal("c", current.DefaultTemperatureUnit);

        var pubDefault = await anonClient.GetFromJsonAsync<PublicConfigDto>("/api/config", JsonOptions);
        Assert.True(pubDefault!.WeatherEnabled);
        Assert.Equal("c", pubDefault.DefaultTemperatureUnit);

        var badProvider = await adminClient.PutAsJsonAsync(
            "/api/admin/settings",
            ToUpdateRequest(current, weatherProvider: "darksky"));
        Assert.Equal(HttpStatusCode.BadRequest, badProvider.StatusCode);

        var badScheme = await adminClient.PutAsJsonAsync(
            "/api/admin/settings",
            ToUpdateRequest(current, weatherBaseUrl: "ftp://weather.example.com"));
        Assert.Equal(HttpStatusCode.BadRequest, badScheme.StatusCode);

        var badUri = await adminClient.PutAsJsonAsync(
            "/api/admin/settings",
            ToUpdateRequest(current, weatherBaseUrl: "not-a-url"));
        Assert.Equal(HttpStatusCode.BadRequest, badUri.StatusCode);

        var badUnit = await adminClient.PutAsJsonAsync(
            "/api/admin/settings",
            ToUpdateRequest(current, defaultTemperatureUnit: "k"));
        Assert.Equal(HttpStatusCode.BadRequest, badUnit.StatusCode);

        var saveResp = await adminClient.PutAsJsonAsync(
            "/api/admin/settings",
            ToUpdateRequest(
                current,
                weatherProvider: "weatherapi",
                weatherBaseUrl: "https://proxy.weather.local:8443",
                weatherApiKey: "secret-weather-api-key-999",
                defaultTemperatureUnit: "f"));
        Assert.Equal(HttpStatusCode.OK, saveResp.StatusCode);
        var saved = await saveResp.Content.ReadFromJsonAsync<AdminSettingsDto>(JsonOptions);
        Assert.True(saved!.WeatherApiKeyConfigured);
        Assert.Equal("weatherapi", saved.WeatherProvider);
        Assert.Equal("https://proxy.weather.local:8443", saved.WeatherBaseUrl);
        Assert.Equal("f", saved.DefaultTemperatureUnit);

        // Verify stored DB value is encrypted (not plaintext)
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            var row = await db.AppSettings.AsNoTracking().FirstOrDefaultAsync(s => s.Key == "weather.apiKey");
            Assert.NotNull(row);
            Assert.True(row!.IsSecret);
            Assert.NotEqual("secret-weather-api-key-999", row.Value);
        }

        // Subsequent update with empty/omitted key preserves existing secret
        var preserveResp = await adminClient.PutAsJsonAsync(
            "/api/admin/settings",
            ToUpdateRequest(saved, weatherBaseUrl: "", weatherApiKey: ""));
        Assert.Equal(HttpStatusCode.OK, preserveResp.StatusCode);
        var preserved = await preserveResp.Content.ReadFromJsonAsync<AdminSettingsDto>(JsonOptions);
        Assert.True(preserved!.WeatherApiKeyConfigured);
        Assert.Equal(string.Empty, preserved.WeatherBaseUrl);

        var disableResp = await adminClient.PutAsJsonAsync(
            "/api/admin/settings",
            ToUpdateRequest(preserved, weatherProvider: "disabled"));
        Assert.Equal(HttpStatusCode.OK, disableResp.StatusCode);

        var pubDisabled = await anonClient.GetFromJsonAsync<PublicConfigDto>("/api/config", JsonOptions);
        Assert.False(pubDisabled!.WeatherEnabled);
        Assert.Equal("f", pubDisabled.DefaultTemperatureUnit);
    }

    [Fact]
    public async Task TripDayWeather_AuthorizationBucketingCachingCapAndGracefulFallbacks()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var ownerClient = factory.CreateCookieClient();
        using var strangerClient = factory.CreateCookieClient();
        using var anonClient = factory.CreateCookieClient();

        await RegisterAndAttachCsrfAsync(ownerClient, "weather-owner@wegmarkerl.test", "Owner");
        await RegisterAndAttachCsrfAsync(strangerClient, "weather-stranger@wegmarkerl.test", "Stranger");

        var tripDate = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(3));
        var trip = await (await ownerClient.PostAsJsonAsync("/api/trips", new CreateTripRequest(
            "Vienna Weekend", null, tripDate, tripDate.AddDays(1), false)))
            .Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions);
        var day = trip!.Days[0];

        // Add 2 geocoded stops in the same 0.05° bucket + 1 ungeocoded stop
        var stop1 = (await (await ownerClient.PostAsJsonAsync($"/api/trips/{trip.Id}/days/{day.Id}/stops", new CreateStopRequest(
            "Stephansdom", null, null, new TimeOnly(14, 10), new TimeOnly(15, 0),
            48.2082, 16.3738, "Stephansplatz", null, null, null, null))).Content.ReadFromJsonAsync<StopMutationResponse>(JsonOptions))!.Stop;

        var stop2 = (await (await ownerClient.PostAsJsonAsync($"/api/trips/{trip.Id}/days/{day.Id}/stops", new CreateStopRequest(
            "Hofburg", null, null, null, null,
            48.2065, 16.3656, "Michaelerkuppel", null, null, null, null))).Content.ReadFromJsonAsync<StopMutationResponse>(JsonOptions))!.Stop;

        var stop3NoCoords = (await (await ownerClient.PostAsJsonAsync($"/api/trips/{trip.Id}/days/{day.Id}/stops", new CreateStopRequest(
            "Evening Dinner TBD", null, null, new TimeOnly(19, 0), null,
            null, null, null, null, null, null, null))).Content.ReadFromJsonAsync<StopMutationResponse>(JsonOptions))!.Stop;

        Assert.Equal(HttpStatusCode.Unauthorized, (await anonClient.GetAsync($"/api/trips/{trip.Id}/days/{day.Id}/weather")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await strangerClient.GetAsync($"/api/trips/{trip.Id}/days/{day.Id}/weather")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await ownerClient.GetAsync($"/api/trips/{trip.Id}/days/{Guid.NewGuid()}/weather")).StatusCode);

        // Both geocoded stops share 1 bucket, so exactly 1 upstream call
        var resp = await ownerClient.GetAsync($"/api/trips/{trip.Id}/days/{day.Id}/weather");
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        var rawJson = await resp.Content.ReadAsStringAsync();

        Assert.Contains("\"condition\":\"PartlyCloudy\"", rawJson);
        Assert.Contains("\"condition\":\"Rain\"", rawJson);

        var weather = JsonSerializer.Deserialize<DayWeatherDto>(rawJson, JsonOptions)!;
        Assert.True(weather.Available);
        Assert.Equal("open-meteo", weather.Provider);
        Assert.Equal(tripDate, weather.Date);
        Assert.NotNull(weather.DaySummary);
        Assert.Equal("Stephansdom", weather.DaySummary!.LocationLabel);
        Assert.Equal([6, 9, 12, 15, 18, 21], weather.DaySummary.Slots.Select(s => s.Hour).ToArray());

        // Stop 1 (14:10 -> rounded 14 -> hourly)
        Assert.True(weather.Stops.TryGetValue(stop1.Id, out var s1Weather));
        Assert.True(s1Weather!.IsHourly);
        Assert.Equal(14, s1Weather.MatchedHour);
        Assert.Equal(WeatherCondition.Rain, s1Weather.Condition);

        // Stop 2 (no StartTime -> daily summary, temperatureC == tempMaxC)
        Assert.True(weather.Stops.TryGetValue(stop2.Id, out var s2Weather));
        Assert.False(s2Weather!.IsHourly);
        Assert.Null(s2Weather.MatchedHour);
        Assert.Equal(s2Weather.TempMaxC, s2Weather.TemperatureC);

        // Stop 3 (no coordinates -> omitted)
        Assert.False(weather.Stops.ContainsKey(stop3NoCoords.Id));

        // Both Vienna stops coalesced into 1 bucket call
        Assert.Equal(1, factory.FakeWeather.CallCount);

        // Second request hits IMemoryCache (still 1 call)
        var cachedResp = await ownerClient.GetFromJsonAsync<DayWeatherDto>($"/api/trips/{trip.Id}/days/{day.Id}/weather", JsonOptions);
        Assert.True(cachedResp!.Available);
        Assert.Equal(1, factory.FakeWeather.CallCount);

        // Switching to OpenWeatherMap without API key returns available: false cleanly (no upstream call)
        var settings = await GetSettingsAsync(ownerClient);
        Assert.Equal(HttpStatusCode.OK, (await ownerClient.PutAsJsonAsync(
            "/api/admin/settings",
            ToUpdateRequest(settings, weatherProvider: "openweathermap"))).StatusCode);

        var missingKeyResp = await ownerClient.GetFromJsonAsync<DayWeatherDto>($"/api/trips/{trip.Id}/days/{day.Id}/weather", JsonOptions);
        Assert.False(missingKeyResp!.Available);
        Assert.Equal(1, factory.FakeWeather.CallCount);

        // Configuring API key bumps settingsStore.Version and invalidates cache -> triggers new call
        var settings2 = await GetSettingsAsync(ownerClient);
        Assert.Equal(HttpStatusCode.OK, (await ownerClient.PutAsJsonAsync(
            "/api/admin/settings",
            ToUpdateRequest(settings2, weatherProvider: "openweathermap", weatherApiKey: "owm-live-key"))).StatusCode);

        var owmResp = await ownerClient.GetFromJsonAsync<DayWeatherDto>($"/api/trips/{trip.Id}/days/{day.Id}/weather", JsonOptions);
        Assert.True(owmResp!.Available);
        Assert.Equal("openweathermap", owmResp.Provider);
        Assert.Equal(2, factory.FakeWeather.CallCount);
        Assert.Equal("owm-live-key", factory.FakeWeather.Calls.Last().Request.ApiKey);

        // Upstream failure returns available: false (HTTP 200) and caches negative sentinel
        factory.FakeWeather.Reset();
        factory.FakeWeather.ShouldFail = true;
        var settings3 = await GetSettingsAsync(ownerClient);
        Assert.Equal(HttpStatusCode.OK, (await ownerClient.PutAsJsonAsync(
            "/api/admin/settings",
            ToUpdateRequest(settings3, weatherProvider: "open-meteo"))).StatusCode);

        var fail1 = await ownerClient.GetFromJsonAsync<DayWeatherDto>($"/api/trips/{trip.Id}/days/{day.Id}/weather", JsonOptions);
        Assert.False(fail1!.Available);
        Assert.Equal(1, factory.FakeWeather.CallCount);

        var fail2 = await ownerClient.GetFromJsonAsync<DayWeatherDto>($"/api/trips/{trip.Id}/days/{day.Id}/weather", JsonOptions);
        Assert.False(fail2!.Available);
        Assert.Equal(1, factory.FakeWeather.CallCount); // Negative cache prevented second upstream hit

        // Bucket cap: day with 8 distinct city buckets caps at 6 upstream calls
        factory.FakeWeather.Reset();
        var bigDay = await (await ownerClient.PostAsJsonAsync($"/api/trips/{trip.Id}/days", new CreateDayRequest(
            TripDayKind.Day, tripDate.AddDays(2), "Mega Roadtrip", null)))
            .Content.ReadFromJsonAsync<TripDayDto>(JsonOptions);

        for (var i = 0; i < 8; i++)
        {
            await ownerClient.PostAsJsonAsync($"/api/trips/{trip.Id}/days/{bigDay!.Id}/stops", new CreateStopRequest(
                $"City {i + 1}", null, null, new TimeOnly(9 + i, 0), null,
                47.0 + i * 0.5, 13.0 + i * 0.5, null, null, null, null, null));
        }

        var bigDayWeather = await ownerClient.GetFromJsonAsync<DayWeatherDto>($"/api/trips/{trip.Id}/days/{bigDay!.Id}/weather", JsonOptions);
        Assert.True(bigDayWeather!.Available);
        Assert.Equal(6, factory.FakeWeather.CallCount);
        Assert.Equal(6, bigDayWeather.Stops.Count);

        // Dateless day returns available: false without calling provider
        factory.FakeWeather.Reset();
        var datelessDay = await (await ownerClient.PostAsJsonAsync($"/api/trips/{trip.Id}/days", new CreateDayRequest(
            TripDayKind.Day, null, "Unscheduled", null)))
            .Content.ReadFromJsonAsync<TripDayDto>(JsonOptions);
        await ownerClient.PostAsJsonAsync($"/api/trips/{trip.Id}/days/{datelessDay!.Id}/stops", new CreateStopRequest(
            "Anywhere", null, null, null, null, 48.2, 16.3, null, null, null, null, null));

        var datelessWeather = await ownerClient.GetFromJsonAsync<DayWeatherDto>($"/api/trips/{trip.Id}/days/{datelessDay.Id}/weather", JsonOptions);
        Assert.False(datelessWeather!.Available);
        Assert.Equal(0, factory.FakeWeather.CallCount);
    }

    [Fact]
    public async Task SharedDayWeather_EnforcesShareScopeAndNeverLeaksHiddenStops()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var ownerClient = factory.CreateCookieClient();
        using var anonClient = factory.CreateCookieClient();

        await RegisterAndAttachCsrfAsync(ownerClient, "share-weather-owner@wegmarkerl.test", "Owner");

        var tripDate = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(2));
        var trip = await (await ownerClient.PostAsJsonAsync("/api/trips", new CreateTripRequest(
            "Austria Tour", null, tripDate, tripDate.AddDays(1), false)))
            .Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions);

        var day1 = trip!.Days[0];
        var day2 = trip.Days[1];

        // Day 1: Hidden Stop (Vienna) + Shared Stop (Salzburg, distinct coords)
        var hiddenStop = (await (await ownerClient.PostAsJsonAsync($"/api/trips/{trip.Id}/days/{day1.Id}/stops", new CreateStopRequest(
            "Secret Vienna Meeting", null, null, new TimeOnly(10, 0), null,
            48.2082, 16.3738, null, null, null, null, null))).Content.ReadFromJsonAsync<StopMutationResponse>(JsonOptions))!.Stop;

        var sharedStop = (await (await ownerClient.PostAsJsonAsync($"/api/trips/{trip.Id}/days/{day1.Id}/stops", new CreateStopRequest(
            "Salzburg Old Town", null, null, new TimeOnly(14, 0), null,
            47.8095, 13.0550, null, null, null, null, null))).Content.ReadFromJsonAsync<StopMutationResponse>(JsonOptions))!.Stop;

        await ownerClient.PostAsJsonAsync($"/api/trips/{trip.Id}/days/{day2.Id}/stops", new CreateStopRequest(
            "Innsbruck", null, null, new TimeOnly(11, 0), null,
            47.2692, 11.4041, null, null, null, null, null));

        var stopsShare = await (await ownerClient.PostAsJsonAsync($"/api/trips/{trip.Id}/shares", new CreateShareLinkRequest(
            "Salzburg Only", ShareScopeType.Stops, null, [sharedStop.Id], false, false, null)))
            .Content.ReadFromJsonAsync<ShareLinkDto>(JsonOptions);

        Assert.Equal(HttpStatusCode.NotFound, (await anonClient.GetAsync($"/api/shares/nonexistent/days/{day1.Id}/weather")).StatusCode);

        // Day 2 is not in Stops share scope -> 404
        Assert.Equal(HttpStatusCode.NotFound, (await anonClient.GetAsync($"/api/shares/{stopsShare!.Token}/days/{day2.Id}/weather")).StatusCode);

        // Day 1 returns ONLY sharedStop, anchored on Salzburg (never Vienna!)
        factory.FakeWeather.Reset();
        var sharedWeatherResp = await anonClient.GetAsync($"/api/shares/{stopsShare.Token}/days/{day1.Id}/weather");
        Assert.Equal(HttpStatusCode.OK, sharedWeatherResp.StatusCode);
        var sharedWeather = await sharedWeatherResp.Content.ReadFromJsonAsync<DayWeatherDto>(JsonOptions);

        Assert.True(sharedWeather!.Available);
        Assert.Equal("Salzburg Old Town", sharedWeather.DaySummary!.LocationLabel);
        Assert.Single(sharedWeather.Stops);
        Assert.True(sharedWeather.Stops.ContainsKey(sharedStop.Id));
        Assert.False(sharedWeather.Stops.ContainsKey(hiddenStop.Id));

        // Upstream provider was called ONLY for Salzburg's bucket, never for hidden Vienna stop
        Assert.Equal(1, factory.FakeWeather.CallCount);
        Assert.Equal(47.80, factory.FakeWeather.Calls[0].Request.Latitude);
        Assert.Equal(13.05, factory.FakeWeather.Calls[0].Request.Longitude);

        Assert.Equal(HttpStatusCode.NoContent, (await ownerClient.DeleteAsync($"/api/trips/{trip.Id}/shares/{stopsShare.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await anonClient.GetAsync($"/api/shares/{stopsShare.Token}/days/{day1.Id}/weather")).StatusCode);

        var daysShare = await (await ownerClient.PostAsJsonAsync($"/api/trips/{trip.Id}/shares", new CreateShareLinkRequest(
            "Day 2 Only", ShareScopeType.Days, [day2.Id], null, false, false, null)))
            .Content.ReadFromJsonAsync<ShareLinkDto>(JsonOptions);

        Assert.Equal(HttpStatusCode.NotFound, (await anonClient.GetAsync($"/api/shares/{daysShare!.Token}/days/{day1.Id}/weather")).StatusCode);
        var day2Weather = await anonClient.GetFromJsonAsync<DayWeatherDto>($"/api/shares/{daysShare.Token}/days/{day2.Id}/weather", JsonOptions);
        Assert.True(day2Weather!.Available);
        Assert.Equal("Innsbruck", day2Weather.DaySummary!.LocationLabel);
    }
}
