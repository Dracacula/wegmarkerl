using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Wegmarkerl.API.Json;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Wegmarkerl.DataAccess.Persistence;
using Xunit;

namespace Wegmarkerl.Integration.Tests;

public sealed class P0FeatureRegressionTests
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        Converters = { new JsonStringEnumConverter(), new TimeOnlyJsonConverter() }
    };

    private static async Task<UserMeDto> RegisterAndAttachCsrfAsync(
        HttpClient client,
        string email,
        string name,
        string password = "Password123!")
    {
        var resp = await client.PostAsJsonAsync("/api/auth/register", new RegisterRequest(email, name, password, SetupToken: TestSetup.Token));
        resp.EnsureSuccessStatusCode();
        var me = await resp.Content.ReadFromJsonAsync<UserMeDto>(JsonOptions);
        Assert.NotNull(me);
        client.DefaultRequestHeaders.Remove("X-CSRF-Token");
        client.DefaultRequestHeaders.Add("X-CSRF-Token", me!.CsrfToken);
        return me;
    }

    private static UpdateAdminSettingsRequest CloneSettings(
        AdminSettingsDto current,
        string? oidcIssuerUrl = null,
        string? oidcClientSecret = null,
        string? routingBaseUrl = null,
        string? routingApiKey = null,
        string? geocodingBaseUrl = null,
        string? weatherBaseUrl = null,
        string? weatherApiKey = null,
        bool clearOidcClientSecret = false,
        bool clearRoutingApiKey = false,
        bool clearWeatherApiKey = false) =>
        new(
            AllowLocalRegistration: current.AllowLocalRegistration,
            AllowOidcAutoProvision: current.AllowOidcAutoProvision,
            OidcEnabled: current.OidcEnabled,
            OidcDisplayName: current.OidcDisplayName,
            OidcIssuerUrl: oidcIssuerUrl ?? current.OidcIssuerUrl,
            OidcClientId: current.OidcClientId,
            OidcClientSecret: oidcClientSecret,
            OidcScopes: current.OidcScopes,
            OidcAdminGroupClaim: current.OidcAdminGroupClaim,
            OidcAdminGroupValue: current.OidcAdminGroupValue,
            OsmTileUrl: current.OsmTileUrl,
            OsmTileAttribution: current.OsmTileAttribution,
            RoutingProvider: current.RoutingProvider,
            RoutingBaseUrl: routingBaseUrl ?? current.RoutingBaseUrl,
            RoutingApiKey: routingApiKey,
            GeocodingProvider: current.GeocodingProvider,
            GeocodingBaseUrl: geocodingBaseUrl ?? current.GeocodingBaseUrl,
            MaxUploadMb: current.MaxUploadMb,
            DefaultUnits: current.DefaultUnits,
            WeatherProvider: current.WeatherProvider,
            WeatherBaseUrl: weatherBaseUrl ?? current.WeatherBaseUrl,
            WeatherApiKey: weatherApiKey,
            DefaultTemperatureUnit: current.DefaultTemperatureUnit,
            OidcRequireVerifiedEmail: current.OidcRequireVerifiedEmail,
            MapProvider: current.MapProvider,
            GoogleMapType: current.GoogleMapType,
            GoogleApiKey: null,
            TileMaxZoom: current.TileMaxZoom,
            ClearOidcClientSecret: clearOidcClientSecret,
            ClearRoutingApiKey: clearRoutingApiKey,
            ClearGoogleApiKey: false,
            ClearWeatherApiKey: clearWeatherApiKey);

    [Fact]
    public async Task AttachmentDownload_NonAsciiFileName_ReturnsAsciiContentDispositionWithRfc6266FilenameStar()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var client = factory.CreateCookieClient();
        await RegisterAndAttachCsrfAsync(client, "unicode@sec05.test", "Unicode User");

        var trip = (await (await client.PostAsJsonAsync("/api/trips",
            new CreateTripRequest("DACH Trip", null, null, null)))
            .Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions))!;

        using var form = new MultipartFormDataContent();
        form.Add(new StringContent("Trip"), "ownerType");
        form.Add(new StringContent(trip.Id.ToString()), "ownerId");
        form.Add(new StringContent("TicketPdf"), "kind");
        form.Add(new StringContent("Train Ticket"), "label");

        var pdfBytes = Encoding.ASCII.GetBytes("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n");
        var fileContent = new ByteArrayContent(pdfBytes);
        fileContent.Headers.ContentType = new MediaTypeHeaderValue("application/pdf");
        form.Add(fileContent, "file", "München_Zürich_Ticket.pdf");

        var uploadResp = await client.PostAsync($"/api/trips/{trip.Id}/attachments", form);
        Assert.Equal(HttpStatusCode.Created, uploadResp.StatusCode);
        var att = (await uploadResp.Content.ReadFromJsonAsync<AttachmentDto>(JsonOptions))!;

        var downloadResp = await client.GetAsync($"/api/attachments/{att.Id}");
        Assert.Equal(HttpStatusCode.OK, downloadResp.StatusCode);

        Assert.True(downloadResp.Content.Headers.TryGetValues("Content-Disposition", out var cdValues));
        var rawCd = string.Join("; ", cdValues);
        Assert.All(rawCd, c => Assert.True(c < 128, $"Non-ASCII character U+{(int)c:X4} in Content-Disposition: {rawCd}"));
        Assert.Contains("filename*=utf-8''", rawCd, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task PatchEndpoints_ExplicitNullClearsFields_WhileOmittedPropertiesPreserveExistingValues()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var client = factory.CreateCookieClient();
        await RegisterAndAttachCsrfAsync(client, "patch@trip01.test", "Patch User");

        var trip = (await (await client.PostAsJsonAsync("/api/trips",
            new CreateTripRequest("Initial Trip", "Initial Desc", new DateOnly(2026, 8, 1), new DateOnly(2026, 8, 3), false)))
            .Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions))!;
        var dayId = trip.Days[0].Id;

        var cat = (await (await client.PostAsJsonAsync($"/api/trips/{trip.Id}/categories",
            new CreateCategoryRequest("Food", "utensils", "#cc5500")))
            .Content.ReadFromJsonAsync<CategoryDto>(JsonOptions))!;

        using (var setTripNotes = new StringContent("""{"generalNotes":"Packing list"}""", Encoding.UTF8, "application/json"))
        {
            (await client.PatchAsync($"/api/trips/{trip.Id}", setTripNotes)).EnsureSuccessStatusCode();
        }
        using (var setDayNotes = new StringContent("""{"notes":"Bring umbrella"}""", Encoding.UTF8, "application/json"))
        {
            (await client.PatchAsync($"/api/trips/{trip.Id}/days/{dayId}", setDayNotes)).EnsureSuccessStatusCode();
        }

        var stop = (await (await client.PostAsJsonAsync($"/api/trips/{trip.Id}/days/{dayId}/stops",
            new CreateStopRequest(
                Title: "Cafe Central",
                CategoryId: cat.Id,
                InsertAtIndex: null,
                StartTime: new TimeOnly(9, 30),
                EndTime: new TimeOnly(11, 0),
                Latitude: 48.2104,
                Longitude: 16.3654,
                Address: "Herrengasse 14, Vienna",
                WebsiteUrl: "https://cafecentral.wien",
                BookingRef: "CAFE-123",
                MetadataJson: """{"table":4}""",
                Notes: "Order Kaiserschmarrn",
                IsPrivateNotes: false), JsonOptions))
            .Content.ReadFromJsonAsync<StopMutationResponse>(JsonOptions))!.Stop;

        using (var partialStopBody = new StringContent("""{"title":"Cafe Central Renamed"}""", Encoding.UTF8, "application/json"))
        {
            var partialResp = await client.PatchAsync($"/api/trips/{trip.Id}/stops/{stop.Id}", partialStopBody);
            Assert.Equal(HttpStatusCode.OK, partialResp.StatusCode);
            var preserved = (await partialResp.Content.ReadFromJsonAsync<StopMutationResponse>(JsonOptions))!.Stop;

            Assert.Equal("Cafe Central Renamed", preserved.Title);
            Assert.Equal(cat.Id, preserved.CategoryId);
            Assert.Equal(new TimeOnly(9, 30), preserved.StartTime);
            Assert.Equal(new TimeOnly(11, 0), preserved.EndTime);
            Assert.Equal(48.2104, preserved.Latitude);
            Assert.Equal(16.3654, preserved.Longitude);
            Assert.Equal("Herrengasse 14, Vienna", preserved.Address);
            Assert.Equal("https://cafecentral.wien", preserved.WebsiteUrl);
            Assert.Equal("CAFE-123", preserved.BookingRef);
            Assert.Equal("""{"table":4}""", preserved.MetadataJson);
            Assert.Equal("Order Kaiserschmarrn", preserved.Notes);
        }

        const string clearStopJson = """
        {
          "categoryId": null,
          "startTime": null,
          "endTime": null,
          "latitude": null,
          "longitude": null,
          "address": null,
          "websiteUrl": null,
          "bookingRef": null,
          "metadataJson": null,
          "notes": null
        }
        """;
        using (var clearStopBody = new StringContent(clearStopJson, Encoding.UTF8, "application/json"))
        {
            var clearResp = await client.PatchAsync($"/api/trips/{trip.Id}/stops/{stop.Id}", clearStopBody);
            Assert.Equal(HttpStatusCode.OK, clearResp.StatusCode);
            var cleared = (await clearResp.Content.ReadFromJsonAsync<StopMutationResponse>(JsonOptions))!.Stop;

            Assert.Null(cleared.CategoryId);
            Assert.Null(cleared.StartTime);
            Assert.Null(cleared.EndTime);
            Assert.Null(cleared.Latitude);
            Assert.Null(cleared.Longitude);
            Assert.Null(cleared.Address);
            Assert.Null(cleared.WebsiteUrl);
            Assert.Null(cleared.BookingRef);
            Assert.Null(cleared.MetadataJson);
            Assert.Null(cleared.Notes);
        }

        using (var partialTripBody = new StringContent("""{"title":"Updated Trip Title"}""", Encoding.UTF8, "application/json"))
        {
            var partialTripResp = await client.PatchAsync($"/api/trips/{trip.Id}", partialTripBody);
            Assert.Equal(HttpStatusCode.OK, partialTripResp.StatusCode);
            var preservedTrip = (await partialTripResp.Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions))!;
            Assert.Equal("Initial Desc", preservedTrip.Description);
            Assert.Equal(new DateOnly(2026, 8, 1), preservedTrip.StartDate);
            Assert.Equal(new DateOnly(2026, 8, 3), preservedTrip.EndDate);
            Assert.Equal("Packing list", preservedTrip.GeneralNotes);
        }

        using (var clearTripBody = new StringContent("""{"description":null,"startDate":null,"endDate":null,"generalNotes":null}""", Encoding.UTF8, "application/json"))
        {
            var clearTripResp = await client.PatchAsync($"/api/trips/{trip.Id}", clearTripBody);
            Assert.Equal(HttpStatusCode.OK, clearTripResp.StatusCode);
            var clearedTrip = (await clearTripResp.Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions))!;
            Assert.Null(clearedTrip.Description);
            Assert.Null(clearedTrip.StartDate);
            Assert.Null(clearedTrip.EndDate);
            Assert.Null(clearedTrip.GeneralNotes);
        }

        using (var partialDayBody = new StringContent("""{"title":"Day 1 Renamed"}""", Encoding.UTF8, "application/json"))
        {
            var partialDayResp = await client.PatchAsync($"/api/trips/{trip.Id}/days/{dayId}", partialDayBody);
            Assert.Equal(HttpStatusCode.OK, partialDayResp.StatusCode);
            var preservedDay = (await partialDayResp.Content.ReadFromJsonAsync<TripDayDto>(JsonOptions))!;
            Assert.Equal("Bring umbrella", preservedDay.Notes);
        }

        using (var clearDayBody = new StringContent("""{"notes":null}""", Encoding.UTF8, "application/json"))
        {
            var clearDayResp = await client.PatchAsync($"/api/trips/{trip.Id}/days/{dayId}", clearDayBody);
            Assert.Equal(HttpStatusCode.OK, clearDayResp.StatusCode);
            var clearedDay = (await clearDayResp.Content.ReadFromJsonAsync<TripDayDto>(JsonOptions))!;
            Assert.Null(clearedDay.Notes);
        }
    }

    [Fact]
    public async Task AdminSettings_RejectsSsrfUrls_AndManagesSecretsSafely()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var adminClient = factory.CreateCookieClient();
        await RegisterAndAttachCsrfAsync(adminClient, "admin@sec06.test", "Admin");

        var current = (await (await adminClient.GetAsync("/api/admin/settings"))
            .Content.ReadFromJsonAsync<AdminSettingsDto>(JsonOptions))!;

        var ssrfUrls = new[]
        {
            "http://169.254.169.254/latest",
            "http://127.0.0.1:8080",
            "https://10.0.0.1",
            "http://localhost:5000"
        };

        foreach (var badUrl in ssrfUrls)
        {
            Assert.Equal(HttpStatusCode.BadRequest, (await adminClient.PutAsJsonAsync("/api/admin/settings",
                CloneSettings(current, oidcIssuerUrl: badUrl), JsonOptions)).StatusCode);

            Assert.Equal(HttpStatusCode.BadRequest, (await adminClient.PutAsJsonAsync("/api/admin/settings",
                CloneSettings(current, routingBaseUrl: badUrl), JsonOptions)).StatusCode);

            Assert.Equal(HttpStatusCode.BadRequest, (await adminClient.PutAsJsonAsync("/api/admin/settings",
                CloneSettings(current, geocodingBaseUrl: badUrl), JsonOptions)).StatusCode);

            Assert.Equal(HttpStatusCode.BadRequest, (await adminClient.PutAsJsonAsync("/api/admin/settings",
                CloneSettings(current, weatherBaseUrl: badUrl), JsonOptions)).StatusCode);
        }

        var setSecretsResp = await adminClient.PutAsJsonAsync("/api/admin/settings", CloneSettings(
            current,
            oidcIssuerUrl: "https://idp-a.example.invalid/oidc",
            oidcClientSecret: "oidc-secret-1",
            routingBaseUrl: "https://route-a.example.invalid",
            routingApiKey: "route-key-1",
            weatherBaseUrl: "https://weather-a.example.invalid",
            weatherApiKey: "weather-key-1"), JsonOptions);
        Assert.Equal(HttpStatusCode.OK, setSecretsResp.StatusCode);
        var withSecrets = (await setSecretsResp.Content.ReadFromJsonAsync<AdminSettingsDto>(JsonOptions))!;
        Assert.True(withSecrets.OidcClientSecretConfigured);
        Assert.True(withSecrets.RoutingApiKeyConfigured);
        Assert.True(withSecrets.WeatherApiKeyConfigured);

        var wsResp = await adminClient.PutAsJsonAsync("/api/admin/settings", CloneSettings(
            withSecrets,
            oidcClientSecret: "   ",
            routingApiKey: "   ",
            weatherApiKey: "   "), JsonOptions);
        Assert.Equal(HttpStatusCode.OK, wsResp.StatusCode);
        var afterWhitespace = (await wsResp.Content.ReadFromJsonAsync<AdminSettingsDto>(JsonOptions))!;
        Assert.True(afterWhitespace.OidcClientSecretConfigured);
        Assert.True(afterWhitespace.RoutingApiKeyConfigured);
        Assert.True(afterWhitespace.WeatherApiKeyConfigured);

        var swapResp = await adminClient.PutAsJsonAsync("/api/admin/settings", CloneSettings(
            afterWhitespace,
            oidcIssuerUrl: "https://idp-b.example.invalid/oidc",
            routingBaseUrl: "https://route-b.example.invalid",
            weatherBaseUrl: "https://weather-b.example.invalid"), JsonOptions);
        Assert.Equal(HttpStatusCode.OK, swapResp.StatusCode);
        var afterSwap = (await swapResp.Content.ReadFromJsonAsync<AdminSettingsDto>(JsonOptions))!;
        Assert.False(afterSwap.OidcClientSecretConfigured);
        Assert.False(afterSwap.RoutingApiKeyConfigured);
        Assert.False(afterSwap.WeatherApiKeyConfigured);

        var reSet = (await (await adminClient.PutAsJsonAsync("/api/admin/settings", CloneSettings(
            afterSwap,
            oidcClientSecret: "oidc-secret-2",
            routingApiKey: "route-key-2",
            weatherApiKey: "weather-key-2"), JsonOptions))
            .Content.ReadFromJsonAsync<AdminSettingsDto>(JsonOptions))!;
        Assert.True(reSet.OidcClientSecretConfigured);
        Assert.True(reSet.RoutingApiKeyConfigured);
        Assert.True(reSet.WeatherApiKeyConfigured);

        var clearResp = await adminClient.PutAsJsonAsync("/api/admin/settings", CloneSettings(
            reSet,
            clearOidcClientSecret: true,
            clearRoutingApiKey: true,
            clearWeatherApiKey: true), JsonOptions);
        Assert.Equal(HttpStatusCode.OK, clearResp.StatusCode);
        var afterClear = (await clearResp.Content.ReadFromJsonAsync<AdminSettingsDto>(JsonOptions))!;
        Assert.False(afterClear.OidcClientSecretConfigured);
        Assert.False(afterClear.RoutingApiKeyConfigured);
        Assert.False(afterClear.WeatherApiKeyConfigured);
    }

    [Fact]
    public async Task CreateShare_WithNonUtcExpiresAt_SucceedsAndStoresUtc()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var client = factory.CreateCookieClient();
        await RegisterAndAttachCsrfAsync(client, "share@test02.test", "Share User");

        var trip = (await (await client.PostAsJsonAsync("/api/trips",
            new CreateTripRequest("UTC Share Trip", null, null, null)))
            .Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions))!;

        var nonUtcExpiry = new DateTimeOffset(2030, 1, 1, 12, 0, 0, TimeSpan.FromHours(2));
        var expectedUtc = new DateTimeOffset(2030, 1, 1, 10, 0, 0, TimeSpan.Zero);

        var shareResp = await client.PostAsJsonAsync($"/api/trips/{trip.Id}/shares",
            new CreateShareLinkRequest("Non-UTC Share", ShareScopeType.FullTrip, null, null, ExpiresAt: nonUtcExpiry),
            JsonOptions);
        Assert.Equal(HttpStatusCode.Created, shareResp.StatusCode);

        var shareDto = (await shareResp.Content.ReadFromJsonAsync<ShareLinkDto>(JsonOptions))!;
        Assert.NotNull(shareDto.ExpiresAt);
        Assert.Equal(TimeSpan.Zero, shareDto.ExpiresAt!.Value.Offset);
        Assert.Equal(expectedUtc, shareDto.ExpiresAt.Value);

        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
        var entity = await db.ShareLinks.AsNoTracking().SingleAsync(s => s.Id == shareDto.Id);
        Assert.NotNull(entity.ExpiresAt);
        Assert.Equal(TimeSpan.Zero, entity.ExpiresAt!.Value.Offset);
        Assert.Equal(expectedUtc, entity.ExpiresAt.Value);
    }
}
