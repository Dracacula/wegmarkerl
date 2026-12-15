using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.Extensions.DependencyInjection;
using Wegmarkerl.API.Json;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Xunit;

namespace Wegmarkerl.Integration.Tests;

public sealed class WegmarkerlApiIntegrationTests
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        Converters = { new JsonStringEnumConverter(), new TimeOnlyJsonConverter() }
    };

    private static async Task<UserMeDto> RegisterAndAttachCsrfAsync(HttpClient client, string email, string name, string password = "Password123!")
    {
        var resp = await client.PostAsJsonAsync("/api/auth/register", new RegisterRequest(email, name, password, SetupToken: TestSetup.Token));
        resp.EnsureSuccessStatusCode();
        var me = await resp.Content.ReadFromJsonAsync<UserMeDto>(JsonOptions);
        Assert.NotNull(me);
        Assert.False(string.IsNullOrWhiteSpace(me!.CsrfToken));
        client.DefaultRequestHeaders.Remove("X-CSRF-Token");
        client.DefaultRequestHeaders.Add("X-CSRF-Token", me.CsrfToken);
        return me;
    }

    [Fact]
    public async Task FirstUserBootstrap_AssignsAdminToFirstUserAndUserToSecond()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var adminClient = factory.CreateCookieClient();
        using var userClient = factory.CreateCookieClient();

        var statusBefore = await adminClient.GetFromJsonAsync<AuthStatusDto>("/api/auth/status", JsonOptions);
        Assert.NotNull(statusBefore);
        Assert.False(statusBefore!.HasUsers);

        var first = await RegisterAndAttachCsrfAsync(adminClient, "admin@wegmarkerl.test", "Admin User");
        Assert.Equal(UserRole.Admin, first.Role);

        var second = await RegisterAndAttachCsrfAsync(userClient, "traveler@wegmarkerl.test", "Regular User");
        Assert.Equal(UserRole.User, second.Role);

        var statusAfter = await adminClient.GetFromJsonAsync<AuthStatusDto>("/api/auth/status", JsonOptions);
        Assert.True(statusAfter!.HasUsers);
    }

    [Fact]
    public async Task AuthAndCsrf_RejectsMissingCsrf_AllowsValidCsrf()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var client = factory.CreateCookieClient();

        var regResp = await client.PostAsJsonAsync("/api/auth/register", new RegisterRequest("csrf@wegmarkerl.test", "CSRF Tester", "Password123!", SetupToken: TestSetup.Token));
        Assert.Equal(HttpStatusCode.Created, regResp.StatusCode);
        var me = await regResp.Content.ReadFromJsonAsync<UserMeDto>(JsonOptions);

        var noCsrfResp = await client.PostAsJsonAsync("/api/trips", new CreateTripRequest("Blocked Trip", null, null, null));
        Assert.Equal(HttpStatusCode.Forbidden, noCsrfResp.StatusCode);

        client.DefaultRequestHeaders.Add("X-CSRF-Token", me!.CsrfToken);
        var okResp = await client.PostAsJsonAsync("/api/trips", new CreateTripRequest("Allowed Trip", null, null, null));
        Assert.Equal(HttpStatusCode.Created, okResp.StatusCode);
    }

    [Fact]
    public async Task TripsDaysStopsAndDragDropReorder_WorksEndToEndWithRippleShift()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var client = factory.CreateCookieClient();
        await RegisterAndAttachCsrfAsync(client, "planner@wegmarkerl.test", "Planner");

        var createResp = await client.PostAsJsonAsync("/api/trips", new CreateTripRequest(
            "Vienna Weekend", "Alpine Atlas test", new DateOnly(2026, 5, 13), new DateOnly(2026, 5, 14), false));
        Assert.Equal(HttpStatusCode.Created, createResp.StatusCode);
        var trip = await createResp.Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions);
        Assert.NotNull(trip);
        Assert.Equal(2, trip!.Days.Count);

        var day1 = trip.Days[0];
        var day2 = trip.Days[1];

        var s1Resp = await client.PostAsJsonAsync($"/api/trips/{trip.Id}/days/{day1.Id}/stops", new CreateStopRequest(
            "Stephansdom", null, null, new TimeOnly(9, 0), new TimeOnly(10, 0), 48.2082, 16.3738, "Stephansplatz", null, null, null, null));
        var s1 = (await s1Resp.Content.ReadFromJsonAsync<StopMutationResponse>(JsonOptions))!.Stop;

        var s2Resp = await client.PostAsJsonAsync($"/api/trips/{trip.Id}/days/{day1.Id}/stops", new CreateStopRequest(
            "Hofburg", null, null, new TimeOnly(10, 30), new TimeOnly(12, 0), 48.2065, 16.3655, "Michaelerkuppel", null, null, null, null));
        var s2Mut = await s2Resp.Content.ReadFromJsonAsync<StopMutationResponse>(JsonOptions);
        Assert.Single(s2Mut!.RecalculatedLegs);
        Assert.Equal(RouteCalculationStatus.Pending, s2Mut.RecalculatedLegs[0].RoutingStatus);

        var routeQueue = factory.Services.GetRequiredService<IRouteCalculationQueue>();
        await routeQueue.WaitForIdleAsync();

        var refreshedTrip = await client.GetFromJsonAsync<TripDetailDto>($"/api/trips/{trip.Id}", JsonOptions);
        var calculatedLeg = Assert.Single(refreshedTrip!.Days.First(d => d.Id == day1.Id).Legs);
        Assert.Equal(RouteCalculationStatus.Calculated, calculatedLeg.RoutingStatus);
        Assert.Equal(14, calculatedLeg.DurationMinutes);

        var s3Resp = await client.PostAsJsonAsync($"/api/trips/{trip.Id}/days/{day1.Id}/stops", new CreateStopRequest(
            "Naschmarkt", null, null, new TimeOnly(12, 30), new TimeOnly(14, 0), 48.1987, 16.3636, "Wienzeile", null, null, null, null));
        var s3 = (await s3Resp.Content.ReadFromJsonAsync<StopMutationResponse>(JsonOptions))!.Stop;

        var patchResp = await client.PatchAsJsonAsync($"/api/trips/{trip.Id}/stops/{s1.Id}", new UpdateStopRequest(
            null, null, new TimeOnly(9, 30), new TimeOnly(10, 30), null, null, null, null, null, null, null, null, RippleDeltaMinutes: 30));
        patchResp.EnsureSuccessStatusCode();
        var patchMut = await patchResp.Content.ReadFromJsonAsync<StopMutationResponse>(JsonOptions);
        Assert.NotNull(patchMut!.UpdatedStops);
        Assert.Equal(2, patchMut.UpdatedStops!.Count);
        Assert.Equal(new TimeOnly(11, 0), patchMut.UpdatedStops[0].StartTime);
        Assert.Equal(new TimeOnly(13, 0), patchMut.UpdatedStops[1].StartTime);

        var reorderResp = await client.PostAsJsonAsync($"/api/trips/{trip.Id}/stops/reorder", new ReorderStopRequest(
            s3.Id, day2.Id, 0));
        reorderResp.EnsureSuccessStatusCode();
        var reorder = await reorderResp.Content.ReadFromJsonAsync<ReorderStopResponse>(JsonOptions);
        Assert.Equal(2, reorder!.AffectedDays.Count);
        Assert.Equal(2, reorder.AffectedDays.First(d => d.Id == day1.Id).Stops.Count);
        Assert.Single(reorder.AffectedDays.First(d => d.Id == day2.Id).Stops);
    }

    [Fact]
    public async Task LegManualOverrideAndRoutingFallback_WorksWhenRouterFails()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var client = factory.CreateCookieClient();
        await RegisterAndAttachCsrfAsync(client, "router@wegmarkerl.test", "Router Tester");

        var trip = await (await client.PostAsJsonAsync("/api/trips", new CreateTripRequest("Route Trip", null, null, null)))
            .Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions);
        var dayId = trip!.Days[0].Id;

        await client.PostAsJsonAsync($"/api/trips/{trip.Id}/days/{dayId}/stops", new CreateStopRequest(
            "Point A", null, null, null, null, 48.2082, 16.3738, null, null, null, null, null));

        // Simulate upstream router outage -> should fall back gracefully to haversine estimate
        factory.FakeRouter.ShouldFail = true;
        var s2Resp = await client.PostAsJsonAsync($"/api/trips/{trip.Id}/days/{dayId}/stops", new CreateStopRequest(
            "Point B", null, null, null, null, 48.2182, 16.3738, null, null, null, null, null));
        s2Resp.EnsureSuccessStatusCode();
        var s2Mut = await s2Resp.Content.ReadFromJsonAsync<StopMutationResponse>(JsonOptions);
        var leg = Assert.Single(s2Mut!.RecalculatedLegs);
        Assert.True(leg.DurationMinutes > 0);
        Assert.True(leg.DistanceMeters > 500);
        Assert.Null(leg.RouteGeoJson);

        var overrideResp = await client.PutAsJsonAsync($"/api/trips/{trip.Id}/legs/{leg.Id}", new UpdateLegRequest(
            TravelMode.Transit, true, 11, 1500, "Wiener Linien", "Tram D", new TimeOnly(10, 5), new TimeOnly(10, 16), "TKT-77", "Platform 2"));
        overrideResp.EnsureSuccessStatusCode();
        var updatedLeg = await overrideResp.Content.ReadFromJsonAsync<TravelLegDto>(JsonOptions);
        Assert.True(updatedLeg!.IsManualOverride);
        Assert.Equal(11, updatedLeg.DurationMinutes);
        Assert.Equal("Tram D", updatedLeg.LineOrFlightNumber);
    }

    [Fact]
    public async Task Attachments_UploadAuthorizedDownloadAndUnauthorizedRejection()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var ownerClient = factory.CreateCookieClient();
        using var strangerClient = factory.CreateCookieClient();

        await RegisterAndAttachCsrfAsync(ownerClient, "owner@wegmarkerl.test", "Owner");
        await RegisterAndAttachCsrfAsync(strangerClient, "stranger@wegmarkerl.test", "Stranger");

        var trip = await (await ownerClient.PostAsJsonAsync("/api/trips", new CreateTripRequest("Private Trip", null, null, null)))
            .Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions);

        using var form = new MultipartFormDataContent();
        form.Add(new StringContent("Trip"), "ownerType");
        form.Add(new StringContent(trip!.Id.ToString()), "ownerId");
        form.Add(new StringContent("TicketPdf"), "kind");
        form.Add(new StringContent("Flight Boarding Pass"), "label");
        var pdfBytes = Encoding.UTF8.GetBytes("%PDF-1.4 fake ticket");
        var fileContent = new ByteArrayContent(pdfBytes);
        fileContent.Headers.ContentType = new MediaTypeHeaderValue("application/pdf");
        form.Add(fileContent, "file", "boarding-pass.pdf");

        var uploadResp = await ownerClient.PostAsync($"/api/trips/{trip.Id}/attachments", form);
        Assert.Equal(HttpStatusCode.Created, uploadResp.StatusCode);
        var attachment = await uploadResp.Content.ReadFromJsonAsync<AttachmentDto>(JsonOptions);

        var ownerDl = await ownerClient.GetAsync($"/api/attachments/{attachment!.Id}");
        Assert.Equal(HttpStatusCode.OK, ownerDl.StatusCode);
        Assert.Equal(pdfBytes, await ownerDl.Content.ReadAsByteArrayAsync());

        var strangerDl = await strangerClient.GetAsync($"/api/attachments/{attachment.Id}");
        Assert.Equal(HttpStatusCode.Forbidden, strangerDl.StatusCode);
    }

    [Fact]
    public async Task GranularShareLinks_EnforceScopePrivacyAndAttachmentAuthorization()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var ownerClient = factory.CreateCookieClient();
        using var anonClient = factory.CreateCookieClient();

        await RegisterAndAttachCsrfAsync(ownerClient, "sharer@wegmarkerl.test", "Sharer");

        var trip = await (await ownerClient.PostAsJsonAsync("/api/trips", new CreateTripRequest(
            "Alps Tour", null, new DateOnly(2026, 6, 1), new DateOnly(2026, 6, 2), false)))
            .Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions);

        var day1 = trip!.Days[0];
        var day2 = trip.Days[1];

        var s1 = (await (await ownerClient.PostAsJsonAsync($"/api/trips/{trip.Id}/days/{day1.Id}/stops", new CreateStopRequest(
            "Day1 Hotel", null, null, null, null, null, null, null, null, "SECRET-BOOKING", null, "Private PIN 9999", IsPrivateNotes: true)))
            .Content.ReadFromJsonAsync<StopMutationResponse>(JsonOptions))!.Stop;

        var s2 = (await (await ownerClient.PostAsJsonAsync($"/api/trips/{trip.Id}/days/{day2.Id}/stops", new CreateStopRequest(
            "Day2 Summit", null, null, null, null, null, null, null, null, null, null, "Public trail note", IsPrivateNotes: false)))
            .Content.ReadFromJsonAsync<StopMutationResponse>(JsonOptions))!.Stop;

        var day1Image = await UploadDummyAsync(ownerClient, trip.Id, "Stop", s1.Id, "Image", "Hotel Photo", "image/png", "hotel.png");
        var day1Ticket = await UploadDummyAsync(ownerClient, trip.Id, "Stop", s1.Id, "TicketPdf", "Hotel Voucher", "application/pdf", "voucher.pdf");
        var day2Image = await UploadDummyAsync(ownerClient, trip.Id, "Stop", s2.Id, "Image", "Summit Photo", "image/png", "summit.png");

        var shareResp = await ownerClient.PostAsJsonAsync($"/api/trips/{trip.Id}/shares", new CreateShareLinkRequest(
            "Day 1 Preview", ShareScopeType.Days, [day1.Id], null, IncludePrivateNotes: false, IncludeTickets: false));
        Assert.Equal(HttpStatusCode.Created, shareResp.StatusCode);
        var share = await shareResp.Content.ReadFromJsonAsync<ShareLinkDto>(JsonOptions);

        var sharedResp = await anonClient.GetAsync($"/api/shares/{share!.Token}");
        Assert.Equal(HttpStatusCode.OK, sharedResp.StatusCode);
        var shared = await sharedResp.Content.ReadFromJsonAsync<SharedTripDto>(JsonOptions);

        Assert.Single(shared!.Days);
        Assert.Equal(day1.Id, shared.Days[0].Id);
        var sharedStop = Assert.Single(shared.Days[0].Stops);
        Assert.Null(sharedStop.Notes);       // private notes stripped
        Assert.Null(sharedStop.BookingRef);  // booking ref stripped when tickets disabled
        Assert.Single(sharedStop.Attachments, a => a.Id == day1Image.Id);

        Assert.Equal(HttpStatusCode.OK, (await anonClient.GetAsync($"/api/shares/{share.Token}/attachments/{day1Image.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await anonClient.GetAsync($"/api/shares/{share.Token}/attachments/{day1Ticket.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await anonClient.GetAsync($"/api/shares/{share.Token}/attachments/{day2Image.Id}")).StatusCode);
    }

    [Fact]
    public async Task TripZipExportAndImport_PreservesStructureAndAttachmentsWithNewIds()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var client = factory.CreateCookieClient();
        await RegisterAndAttachCsrfAsync(client, "backup@wegmarkerl.test", "Backup User");

        var trip = await (await client.PostAsJsonAsync("/api/trips", new CreateTripRequest(
            "Salzburg Trip", "Mozart city", new DateOnly(2026, 7, 1), new DateOnly(2026, 7, 1), false)))
            .Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions);

        var stop = (await (await client.PostAsJsonAsync($"/api/trips/{trip!.Id}/days/{trip.Days[0].Id}/stops", new CreateStopRequest(
            "Hohensalzburg", null, null, new TimeOnly(10, 0), new TimeOnly(12, 0), 47.7950, 13.0476, null, null, null, null, "Castle")))
            .Content.ReadFromJsonAsync<StopMutationResponse>(JsonOptions))!.Stop;

        await UploadDummyAsync(client, trip.Id, "Stop", stop.Id, "Image", "Castle View", "image/png", "castle.png");

        var exportResp = await client.GetAsync($"/api/trips/{trip.Id}/export");
        Assert.Equal(HttpStatusCode.OK, exportResp.StatusCode);
        var zipBytes = await exportResp.Content.ReadAsByteArrayAsync();
        Assert.NotEmpty(zipBytes);

        using var importForm = new MultipartFormDataContent();
        var zipContent = new ByteArrayContent(zipBytes);
        zipContent.Headers.ContentType = new MediaTypeHeaderValue("application/zip");
        importForm.Add(zipContent, "file", "export.zip");

        var importResp = await client.PostAsync("/api/trips/import", importForm);
        Assert.Equal(HttpStatusCode.Created, importResp.StatusCode);
        var imported = await importResp.Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions);

        Assert.NotEqual(trip.Id, imported!.Id);
        Assert.Equal("Salzburg Trip", imported.Title);
        Assert.Single(imported.Days);
        var importedStop = Assert.Single(imported.Days[0].Stops);
        Assert.Equal("Hohensalzburg", importedStop.Title);
        Assert.Single(importedStop.Attachments);
    }

    [Fact]
    public async Task AdminRuntimeSettings_UpdatesConfigPreservesSecretsAndBlocksNonAdmin()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var adminClient = factory.CreateCookieClient();
        using var userClient = factory.CreateCookieClient();

        await RegisterAndAttachCsrfAsync(adminClient, "root@wegmarkerl.test", "Root Admin");
        await RegisterAndAttachCsrfAsync(userClient, "member@wegmarkerl.test", "Member");

        Assert.Equal(HttpStatusCode.Forbidden, (await userClient.GetAsync("/api/admin/settings")).StatusCode);

        var updateReq = new UpdateAdminSettingsRequest(
            AllowLocalRegistration: false,
            AllowOidcAutoProvision: true,
            OidcEnabled: true,
            OidcDisplayName: "Authentik",
            OidcIssuerUrl: "https://auth.example.com/application/o/wegmarkerl/",
            OidcClientId: "wegmarkerl-client",
            OidcClientSecret: "super-secret-value",
            OidcScopes: "openid profile email",
            OidcAdminGroupClaim: "groups",
            OidcAdminGroupValue: "wegmarkerl-admins",
            OsmTileUrl: "https://tiles.example.com/{z}/{x}/{y}.png",
            OsmTileAttribution: "© Custom Tiles",
            RoutingProvider: "valhalla",
            RoutingBaseUrl: "https://valhalla.example.com",
            RoutingApiKey: "valhalla-key-123",
            GeocodingProvider: "nominatim",
            GeocodingBaseUrl: "https://nominatim.example.com",
            MaxUploadMb: 35,
            DefaultUnits: "mi",
            WeatherProvider: "openweathermap",
            WeatherBaseUrl: "https://weather.example.com",
            WeatherApiKey: "owm-secret-key",
            DefaultTemperatureUnit: "f");

        var putResp = await adminClient.PutAsJsonAsync("/api/admin/settings", updateReq);
        Assert.Equal(HttpStatusCode.OK, putResp.StatusCode);
        var updated = await putResp.Content.ReadFromJsonAsync<AdminSettingsDto>(JsonOptions);
        Assert.True(updated!.OidcClientSecretConfigured);
        Assert.True(updated.RoutingApiKeyConfigured);
        Assert.True(updated.WeatherApiKeyConfigured);
        Assert.Equal("openweathermap", updated.WeatherProvider);
        Assert.Equal("https://weather.example.com", updated.WeatherBaseUrl);
        Assert.Equal("f", updated.DefaultTemperatureUnit);
        Assert.Equal("mi", updated.DefaultUnits);

        // Second update with null secrets must preserve previously stored secrets
        var updateWithoutSecrets = updateReq with { OidcClientSecret = null, RoutingApiKey = null, WeatherApiKey = null, MaxUploadMb = 40 };
        var putResp2 = await adminClient.PutAsJsonAsync("/api/admin/settings", updateWithoutSecrets);
        var updated2 = await putResp2.Content.ReadFromJsonAsync<AdminSettingsDto>(JsonOptions);
        Assert.True(updated2!.OidcClientSecretConfigured);
        Assert.True(updated2.RoutingApiKeyConfigured);
        Assert.True(updated2.WeatherApiKeyConfigured);
        Assert.Equal(40, updated2.MaxUploadMb);

        var pub = await userClient.GetFromJsonAsync<PublicConfigDto>("/api/config", JsonOptions);
        Assert.Equal("https://tiles.example.com/{z}/{x}/{y}.png", pub!.OsmTileUrl);
        Assert.Equal("mi", pub.DefaultUnits);
        Assert.Equal(40, pub.MaxUploadMb);
        Assert.True(pub.WeatherEnabled);
        Assert.Equal("f", pub.DefaultTemperatureUnit);
    }

    [Fact]
    public async Task InviteLinks_FullLifecyclePreviewInviteOnlyRegistrationOwnerProtectionAndRevoke()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var ownerClient = factory.CreateCookieClient();
        using var invitedClient = factory.CreateCookieClient();
        using var strangerClient = factory.CreateCookieClient();
        using var anonClient = factory.CreateCookieClient();

        await RegisterAndAttachCsrfAsync(ownerClient, "invite-owner@wegmarkerl.test", "Owner");

        // Disable public local registration so we verify invite-backed registration works while uninvited is blocked
        var currentSettings = await ownerClient.GetFromJsonAsync<AdminSettingsDto>("/api/admin/settings", JsonOptions);
        var disableRegReq = new UpdateAdminSettingsRequest(
            AllowLocalRegistration: false,
            AllowOidcAutoProvision: currentSettings!.AllowOidcAutoProvision,
            OidcEnabled: currentSettings.OidcEnabled,
            OidcDisplayName: currentSettings.OidcDisplayName,
            OidcIssuerUrl: currentSettings.OidcIssuerUrl,
            OidcClientId: currentSettings.OidcClientId,
            OidcClientSecret: null,
            OidcScopes: currentSettings.OidcScopes,
            OidcAdminGroupClaim: currentSettings.OidcAdminGroupClaim,
            OidcAdminGroupValue: currentSettings.OidcAdminGroupValue,
            OsmTileUrl: currentSettings.OsmTileUrl,
            OsmTileAttribution: currentSettings.OsmTileAttribution,
            RoutingProvider: currentSettings.RoutingProvider,
            RoutingBaseUrl: currentSettings.RoutingBaseUrl,
            RoutingApiKey: null,
            GeocodingProvider: currentSettings.GeocodingProvider,
            GeocodingBaseUrl: currentSettings.GeocodingBaseUrl,
            MaxUploadMb: currentSettings.MaxUploadMb,
            DefaultUnits: currentSettings.DefaultUnits);
        Assert.Equal(HttpStatusCode.OK, (await ownerClient.PutAsJsonAsync("/api/admin/settings", disableRegReq)).StatusCode);

        var trip = await (await ownerClient.PostAsJsonAsync("/api/trips", new CreateTripRequest(
            "Dolomites Roadtrip", "Mountain pass tour", new DateOnly(2026, 9, 1), new DateOnly(2026, 9, 2), false)))
            .Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions);

        // Invalid role enum rejected with 400
        var invalidRoleResp = await ownerClient.PostAsJsonAsync($"/api/trips/{trip!.Id}/invites", new { role = 99, expiresInHours = 24 });
        Assert.Equal(HttpStatusCode.BadRequest, invalidRoleResp.StatusCode);

        var inviteResp = await ownerClient.PostAsJsonAsync($"/api/trips/{trip.Id}/invites", new CreateInviteRequest(TripRole.Editor, 48));
        Assert.Equal(HttpStatusCode.Created, inviteResp.StatusCode);
        var invite = await inviteResp.Content.ReadFromJsonAsync<InviteResponseDto>(JsonOptions);
        Assert.NotNull(invite);
        Assert.NotNull(invite!.Id);
        Assert.Contains($"/invite/{invite.Token}", invite.InviteUrl);
        Assert.DoesNotContain("/invites/", invite.InviteUrl);

        var listInvites = await ownerClient.GetFromJsonAsync<List<InviteResponseDto>>($"/api/trips/{trip.Id}/invites", JsonOptions);
        Assert.Single(listInvites!, i => i.Id == invite.Id);

        var previewResp = await anonClient.GetAsync($"/api/invites/{invite.Token}");
        Assert.Equal(HttpStatusCode.OK, previewResp.StatusCode);
        var preview = await previewResp.Content.ReadFromJsonAsync<InvitePreviewDto>(JsonOptions);
        Assert.Equal("Dolomites Roadtrip", preview!.TripTitle);
        Assert.Equal(TripRole.Editor, preview.Role);

        // Owner accidentally accepting own invite MUST NOT burn the single-use token
        var ownerSelfAccept = await ownerClient.PostAsync($"/api/invites/{invite.Token}/accept", null);
        Assert.Equal(HttpStatusCode.OK, ownerSelfAccept.StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await anonClient.GetAsync($"/api/invites/{invite.Token}")).StatusCode);

        // Uninvited user still blocked when public registration is disabled
        var blockedReg = await strangerClient.PostAsJsonAsync("/api/auth/register", new RegisterRequest("blocked@wegmarkerl.test", "Blocked", "Password123!", SetupToken: TestSetup.Token));
        Assert.Equal(HttpStatusCode.Forbidden, blockedReg.StatusCode);

        var invitedRegResp = await invitedClient.PostAsJsonAsync("/api/auth/register", new RegisterRequest("guest@wegmarkerl.test", "Guest Editor", "Password123!", invite.Token, SetupToken: TestSetup.Token));
        Assert.Equal(HttpStatusCode.Created, invitedRegResp.StatusCode);
        var invitedMe = await invitedRegResp.Content.ReadFromJsonAsync<UserMeDto>(JsonOptions);
        invitedClient.DefaultRequestHeaders.Add("X-CSRF-Token", invitedMe!.CsrfToken);

        var acceptResp = await invitedClient.PostAsync($"/api/invites/{invite.Token}/accept", null);
        Assert.Equal(HttpStatusCode.OK, acceptResp.StatusCode);
        var accepted = await acceptResp.Content.ReadFromJsonAsync<AcceptInviteResponseDto>(JsonOptions);
        Assert.Equal(trip.Id, accepted!.TripId);

        var invitedTrip = await invitedClient.GetFromJsonAsync<TripDetailDto>($"/api/trips/{trip.Id}", JsonOptions);
        Assert.Equal(TripRole.Editor, invitedTrip!.Role);

        Assert.Equal(HttpStatusCode.NotFound, (await anonClient.GetAsync($"/api/invites/{invite.Token}")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await invitedClient.PostAsync($"/api/invites/{invite.Token}/accept", null)).StatusCode);

        var invite2 = await (await ownerClient.PostAsJsonAsync($"/api/trips/{trip.Id}/invites", new CreateInviteRequest(TripRole.Viewer, 24)))
            .Content.ReadFromJsonAsync<InviteResponseDto>(JsonOptions);
        var revokeResp = await ownerClient.DeleteAsync($"/api/trips/{trip.Id}/invites/{invite2!.Id}");
        Assert.Equal(HttpStatusCode.NoContent, revokeResp.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await anonClient.GetAsync($"/api/invites/{invite2.Token}")).StatusCode);
    }

    [Fact]
    public async Task GlobalShareLink_ValidatesInputsStreamsInlineAndRevokesCleanly()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var ownerClient = factory.CreateCookieClient();
        using var anonClient = factory.CreateCookieClient();

        await RegisterAndAttachCsrfAsync(ownerClient, "global-share@wegmarkerl.test", "Global Sharer");

        var trip = await (await ownerClient.PostAsJsonAsync("/api/trips", new CreateTripRequest(
            "Vienna & Wachau", "Danube Valley", new DateOnly(2026, 10, 1), new DateOnly(2026, 10, 2), false)))
            .Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions);

        var day1 = trip!.Days[0];
        var stop1 = (await (await ownerClient.PostAsJsonAsync($"/api/trips/{trip.Id}/days/{day1.Id}/stops", new CreateStopRequest(
            "Melk Abbey", null, null, null, null, 48.2281, 15.3317, "Abt-Berthold-Dietmayr-Str. 1", null, "BKG-42", null, "Secret code", IsPrivateNotes: true)))
            .Content.ReadFromJsonAsync<StopMutationResponse>(JsonOptions))!.Stop;

        var photo = await UploadDummyAsync(ownerClient, trip.Id, "Stop", stop1.Id, "Image", "Abbey Photo", "image/png", "abbey.png");
        var ticket = await UploadDummyAsync(ownerClient, trip.Id, "Stop", stop1.Id, "TicketPdf", "Entry Ticket", "application/pdf", "ticket.pdf");

        // Validation checks: empty Days scope, past expiry, invalid scope enum
        Assert.Equal(HttpStatusCode.BadRequest, (await ownerClient.PostAsJsonAsync($"/api/trips/{trip.Id}/shares",
            new CreateShareLinkRequest("Empty Days", ShareScopeType.Days, [], null))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await ownerClient.PostAsJsonAsync($"/api/trips/{trip.Id}/shares",
            new CreateShareLinkRequest("Expired", ShareScopeType.FullTrip, null, null, false, false, DateTimeOffset.UtcNow.AddHours(-1)))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await ownerClient.PostAsJsonAsync($"/api/trips/{trip.Id}/shares",
            new { label = "Bad Scope", scopeType = 99 })).StatusCode);

        var createResp = await ownerClient.PostAsJsonAsync($"/api/trips/{trip.Id}/shares", new CreateShareLinkRequest(
            "Family Global Link", ShareScopeType.FullTrip, null, null, IncludePrivateNotes: false, IncludeTickets: true,
            ExpiresAt: DateTimeOffset.UtcNow.AddDays(7)));
        Assert.Equal(HttpStatusCode.Created, createResp.StatusCode);
        var share = await createResp.Content.ReadFromJsonAsync<ShareLinkDto>(JsonOptions);
        Assert.NotNull(share);
        Assert.Contains($"/s/{share!.Token}", share.ShareUrl);

        // Public global share returns full trip, redacts private notes, keeps tickets, sets inline Content-Disposition
        var sharedResp = await anonClient.GetAsync($"/api/shares/{share.Token}");
        Assert.Equal(HttpStatusCode.OK, sharedResp.StatusCode);
        var shared = await sharedResp.Content.ReadFromJsonAsync<SharedTripDto>(JsonOptions);
        Assert.Equal(trip.Id, shared!.TripId);
        Assert.Equal("Family Global Link", shared.Label);
        Assert.Equal(2, shared.Days.Count);
        var sharedStop = Assert.Single(shared.Days[0].Stops);
        Assert.Null(sharedStop.Notes);
        Assert.False(sharedStop.IsPrivateNotes);
        Assert.Equal("BKG-42", sharedStop.BookingRef);

        var photoResp = await anonClient.GetAsync($"/api/shares/{share.Token}/attachments/{photo.Id}");
        Assert.Equal(HttpStatusCode.OK, photoResp.StatusCode);
        Assert.Contains("inline", photoResp.Content.Headers.ContentDisposition?.DispositionType ?? string.Empty);

        var pdfResp = await anonClient.GetAsync($"/api/shares/{share.Token}/attachments/{ticket.Id}");
        Assert.Equal(HttpStatusCode.OK, pdfResp.StatusCode);
        Assert.Contains("inline", pdfResp.Content.Headers.ContentDisposition?.DispositionType ?? string.Empty);

        Assert.Equal(HttpStatusCode.NoContent, (await ownerClient.DeleteAsync($"/api/trips/{trip.Id}/shares/{share.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await anonClient.GetAsync($"/api/shares/{share.Token}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await anonClient.GetAsync($"/api/shares/{share.Token}/attachments/{photo.Id}")).StatusCode);
    }

    private static async Task<AttachmentDto> UploadDummyAsync(
        HttpClient client,
        Guid tripId,
        string ownerType,
        Guid ownerId,
        string kind,
        string label,
        string contentType,
        string fileName)
    {
        using var form = new MultipartFormDataContent();
        form.Add(new StringContent(ownerType), "ownerType");
        form.Add(new StringContent(ownerId.ToString()), "ownerId");
        form.Add(new StringContent(kind), "kind");
        form.Add(new StringContent(label), "label");
        byte[] bytes = contentType switch
        {
            "image/png" => [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D],
            "image/jpeg" => [0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10],
            "image/gif" =>
            [
                0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00, 0x01, 0x00, 0x80, 0x00, 0x00,
                0xFF, 0xFF, 0xFF, 0x00, 0x00, 0x00, 0x21, 0xF9, 0x04, 0x01, 0x00, 0x00, 0x00, 0x00,
                0x2C, 0x00, 0x00, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0x02, 0x02, 0x44, 0x01, 0x00, 0x3B
            ],
            "image/webp" => Encoding.ASCII.GetBytes("RIFF\x10\x00\x00\x00WEBP"),
            "application/pdf" => Encoding.UTF8.GetBytes($"%PDF-1.4\n{fileName}"),
            _ => Encoding.UTF8.GetBytes($"dummy-content-for-{fileName}")
        };
        var content = new ByteArrayContent(bytes);
        content.Headers.ContentType = new MediaTypeHeaderValue(contentType);
        form.Add(content, "file", fileName);

        var resp = await client.PostAsync($"/api/trips/{tripId}/attachments", form);
        resp.EnsureSuccessStatusCode();
        return (await resp.Content.ReadFromJsonAsync<AttachmentDto>(JsonOptions))!;
    }
}
