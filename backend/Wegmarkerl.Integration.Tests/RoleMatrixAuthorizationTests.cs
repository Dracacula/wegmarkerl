using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Wegmarkerl.API.Json;
using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Helpers;
using Wegmarkerl.Entities.Enums;
using Xunit;

namespace Wegmarkerl.Integration.Tests;

public sealed class RoleMatrixAuthorizationTests
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        Converters = { new JsonStringEnumConverter(), new TimeOnlyJsonConverter() }
    };

    private static readonly byte[] MinimalPng = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D];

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

    private static MultipartFormDataContent BuildPngUploadForm(Guid tripId)
    {
        var form = new MultipartFormDataContent();
        form.Add(new StringContent("Trip"), "ownerType");
        form.Add(new StringContent(tripId.ToString()), "ownerId");
        form.Add(new StringContent("Image"), "kind");
        form.Add(new StringContent("Photo"), "label");
        var fileContent = new ByteArrayContent(MinimalPng);
        fileContent.Headers.ContentType = new MediaTypeHeaderValue("image/png");
        form.Add(fileContent, "file", "photo.png");
        return form;
    }

    private sealed record TripFixture(
        Guid TripId,
        Guid DayId,
        Guid Stop1Id,
        Guid Stop2Id,
        Guid LegId,
        Guid CategoryId,
        Guid AttachmentId,
        Guid ShareId,
        Guid InviteId,
        UserMeDto Owner,
        UserMeDto Editor,
        UserMeDto Viewer,
        UserMeDto Stranger);

    private static async Task<TripFixture> SeedTripFixtureAsync(
        HttpClient ownerClient,
        HttpClient editorClient,
        HttpClient viewerClient,
        HttpClient strangerClient)
    {
        var owner = await RegisterAndAttachCsrfAsync(ownerClient, "owner@rolematrix.test", "Owner");
        var editor = await RegisterAndAttachCsrfAsync(editorClient, "editor@rolematrix.test", "Editor");
        var viewer = await RegisterAndAttachCsrfAsync(viewerClient, "viewer@rolematrix.test", "Viewer");
        var stranger = await RegisterAndAttachCsrfAsync(strangerClient, "stranger@rolematrix.test", "Stranger");

        var tripResp = await ownerClient.PostAsJsonAsync("/api/trips", new CreateTripRequest(
            "Role Matrix Trip", "Desc", new DateOnly(2026, 7, 1), new DateOnly(2026, 7, 1), false));
        tripResp.EnsureSuccessStatusCode();
        var trip = (await tripResp.Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions))!;
        var dayId = trip.Days[0].Id;

        var catResp = await ownerClient.PostAsJsonAsync($"/api/trips/{trip.Id}/categories",
            new CreateCategoryRequest("Custom Cat", "star", "#336699"));
        catResp.EnsureSuccessStatusCode();
        var category = (await catResp.Content.ReadFromJsonAsync<CategoryDto>(JsonOptions))!;

        var stop1Resp = await ownerClient.PostAsJsonAsync($"/api/trips/{trip.Id}/days/{dayId}/stops",
            new CreateStopRequest("Stop 1", category.Id, null, new TimeOnly(9, 0), new TimeOnly(10, 0), 48.2082, 16.3738, "Addr 1", null, null, null, "Note 1"));
        stop1Resp.EnsureSuccessStatusCode();
        var stop1 = (await stop1Resp.Content.ReadFromJsonAsync<StopMutationResponse>(JsonOptions))!.Stop;

        var stop2Resp = await ownerClient.PostAsJsonAsync($"/api/trips/{trip.Id}/days/{dayId}/stops",
            new CreateStopRequest("Stop 2", category.Id, null, new TimeOnly(11, 0), new TimeOnly(12, 0), 48.2100, 16.3800, "Addr 2", null, null, null, "Note 2"));
        stop2Resp.EnsureSuccessStatusCode();
        var stop2Mutation = (await stop2Resp.Content.ReadFromJsonAsync<StopMutationResponse>(JsonOptions))!;
        var stop2 = stop2Mutation.Stop;
        var legId = Assert.Single(stop2Mutation.RecalculatedLegs).Id;

        using var uploadForm = BuildPngUploadForm(trip.Id);
        var attResp = await ownerClient.PostAsync($"/api/trips/{trip.Id}/attachments", uploadForm);
        attResp.EnsureSuccessStatusCode();
        var att = (await attResp.Content.ReadFromJsonAsync<AttachmentDto>(JsonOptions))!;

        var shareResp = await ownerClient.PostAsJsonAsync($"/api/trips/{trip.Id}/shares",
            new CreateShareLinkRequest("Full Share", ShareScopeType.FullTrip, null, null));
        shareResp.EnsureSuccessStatusCode();
        var share = (await shareResp.Content.ReadFromJsonAsync<ShareLinkDto>(JsonOptions))!;

        var inviteResp = await ownerClient.PostAsJsonAsync($"/api/trips/{trip.Id}/invites",
            new CreateInviteRequest(TripRole.Viewer, 48));
        inviteResp.EnsureSuccessStatusCode();
        var invite = (await inviteResp.Content.ReadFromJsonAsync<InviteResponseDto>(JsonOptions))!;

        await TestMembers.AddViaInvitationAsync(ownerClient, editorClient, trip.Id, editor.Email, TripRole.Editor);
        await TestMembers.AddViaInvitationAsync(ownerClient, viewerClient, trip.Id, viewer.Email, TripRole.Viewer);

        return new TripFixture(
            trip.Id,
            dayId,
            stop1.Id,
            stop2.Id,
            legId,
            category.Id,
            att.Id,
            share.Id,
            invite.Id!.Value,
            owner,
            editor,
            viewer,
            stranger);
    }

    [Fact]
    public async Task Stranger_Gets403OnAllTripReadsAndMutations()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var ownerClient = factory.CreateCookieClient();
        using var editorClient = factory.CreateCookieClient();
        using var viewerClient = factory.CreateCookieClient();
        using var strangerClient = factory.CreateCookieClient();

        var f = await SeedTripFixtureAsync(ownerClient, editorClient, viewerClient, strangerClient);

        Assert.Equal(HttpStatusCode.Forbidden, (await strangerClient.GetAsync($"/api/trips/{f.TripId}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await strangerClient.GetAsync($"/api/trips/{f.TripId}/export")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await strangerClient.GetAsync($"/api/trips/{f.TripId}/days/{f.DayId}/weather")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await strangerClient.GetAsync($"/api/attachments/{f.AttachmentId}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await strangerClient.GetAsync($"/api/trips/{f.TripId}/shares")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await strangerClient.GetAsync($"/api/trips/{f.TripId}/invites")).StatusCode);

        await AssertAllMutatingRoutesForbiddenAsync(strangerClient, f);
    }

    [Fact]
    public async Task Viewer_Gets200OnReads_And403OnAllMutatingAndPrivilegedRoutes()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var ownerClient = factory.CreateCookieClient();
        using var editorClient = factory.CreateCookieClient();
        using var viewerClient = factory.CreateCookieClient();
        using var strangerClient = factory.CreateCookieClient();

        var f = await SeedTripFixtureAsync(ownerClient, editorClient, viewerClient, strangerClient);

        Assert.Equal(HttpStatusCode.OK, (await viewerClient.GetAsync($"/api/trips/{f.TripId}")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await viewerClient.GetAsync($"/api/trips/{f.TripId}/export")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await viewerClient.GetAsync($"/api/trips/{f.TripId}/days/{f.DayId}/weather")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await viewerClient.GetAsync($"/api/attachments/{f.AttachmentId}")).StatusCode);

        Assert.Equal(HttpStatusCode.Forbidden, (await viewerClient.GetAsync($"/api/trips/{f.TripId}/shares")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await viewerClient.GetAsync($"/api/trips/{f.TripId}/invites")).StatusCode);

        await AssertAllMutatingRoutesForbiddenAsync(viewerClient, f);
    }

    [Fact]
    public async Task Editor_Gets403OnOwnerOnlyRoutes()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var ownerClient = factory.CreateCookieClient();
        using var editorClient = factory.CreateCookieClient();
        using var viewerClient = factory.CreateCookieClient();
        using var strangerClient = factory.CreateCookieClient();

        var f = await SeedTripFixtureAsync(ownerClient, editorClient, viewerClient, strangerClient);

        Assert.Equal(HttpStatusCode.Forbidden, (await editorClient.DeleteAsync($"/api/trips/{f.TripId}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await editorClient.PostAsJsonAsync($"/api/trips/{f.TripId}/members",
            new AddMemberRequest(f.Stranger.Email, TripRole.Viewer))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await editorClient.PatchAsJsonAsync($"/api/trips/{f.TripId}/members/{f.Viewer.Id}",
            new UpdateMemberRequest(TripRole.Editor))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await editorClient.DeleteAsync($"/api/trips/{f.TripId}/members/{f.Viewer.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await editorClient.GetAsync($"/api/trips/{f.TripId}/invites")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await editorClient.PostAsJsonAsync($"/api/trips/{f.TripId}/invites",
            new CreateInviteRequest(TripRole.Viewer, 24))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await editorClient.DeleteAsync($"/api/trips/{f.TripId}/invites/{f.InviteId}")).StatusCode);
    }

    [Fact]
    public async Task IdorProtections_RejectForeignCategoryWith400_AndForeignEntitiesWith404()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var victimClient = factory.CreateCookieClient();
        using var attackerClient = factory.CreateCookieClient();

        await RegisterAndAttachCsrfAsync(victimClient, "victim@idor.test", "Victim");
        await RegisterAndAttachCsrfAsync(attackerClient, "attacker@idor.test", "Attacker");

        var victimTrip = (await (await victimClient.PostAsJsonAsync("/api/trips",
            new CreateTripRequest("Victim Trip", null, new DateOnly(2026, 7, 1), new DateOnly(2026, 7, 1), false)))
            .Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions))!;
        var victimDayId = victimTrip.Days[0].Id;

        var victimCategory = (await (await victimClient.PostAsJsonAsync($"/api/trips/{victimTrip.Id}/categories",
            new CreateCategoryRequest("Victim Secret Cat", "lock", "#ff0000")))
            .Content.ReadFromJsonAsync<CategoryDto>(JsonOptions))!;

        var victimStop1 = (await (await victimClient.PostAsJsonAsync($"/api/trips/{victimTrip.Id}/days/{victimDayId}/stops",
            new CreateStopRequest("V1", null, null, null, null, 48.20, 16.37, null, null, null, null, null)))
            .Content.ReadFromJsonAsync<StopMutationResponse>(JsonOptions))!.Stop;
        var victimStop2Mut = (await (await victimClient.PostAsJsonAsync($"/api/trips/{victimTrip.Id}/days/{victimDayId}/stops",
            new CreateStopRequest("V2", null, null, null, null, 48.21, 16.38, null, null, null, null, null)))
            .Content.ReadFromJsonAsync<StopMutationResponse>(JsonOptions))!;
        var victimLegId = Assert.Single(victimStop2Mut.RecalculatedLegs).Id;

        var attackerTrip = (await (await attackerClient.PostAsJsonAsync("/api/trips",
            new CreateTripRequest("Attacker Trip", null, new DateOnly(2026, 7, 1), new DateOnly(2026, 7, 1), false)))
            .Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions))!;
        var attackerDayId = attackerTrip.Days[0].Id;

        var attackerStop = (await (await attackerClient.PostAsJsonAsync($"/api/trips/{attackerTrip.Id}/days/{attackerDayId}/stops",
            new CreateStopRequest("A1", null, null, null, null, null, null, null, null, null, null, null)))
            .Content.ReadFromJsonAsync<StopMutationResponse>(JsonOptions))!.Stop;

        // Foreign CategoryId rejected with 400 on stop create and update
        var createWithForeignCat = await attackerClient.PostAsJsonAsync($"/api/trips/{attackerTrip.Id}/days/{attackerDayId}/stops",
            new CreateStopRequest("Bad Stop", victimCategory.Id, null, null, null, null, null, null, null, null, null, null));
        Assert.Equal(HttpStatusCode.BadRequest, createWithForeignCat.StatusCode);

        var patchWithForeignCat = await attackerClient.PatchAsJsonAsync($"/api/trips/{attackerTrip.Id}/stops/{attackerStop.Id}",
            new UpdateStopRequest(CategoryId: new Optional<Guid?>(true, victimCategory.Id)), JsonOptions);
        Assert.Equal(HttpStatusCode.BadRequest, patchWithForeignCat.StatusCode);

        // Foreign dayId / stopId / legId with attacker's own tripId return 404
        Assert.Equal(HttpStatusCode.NotFound, (await attackerClient.PatchAsJsonAsync(
            $"/api/trips/{attackerTrip.Id}/days/{victimDayId}",
            new UpdateDayRequest(Title: "Hijacked"), JsonOptions)).StatusCode);

        Assert.Equal(HttpStatusCode.NotFound, (await attackerClient.DeleteAsync(
            $"/api/trips/{attackerTrip.Id}/days/{victimDayId}")).StatusCode);

        Assert.Equal(HttpStatusCode.NotFound, (await attackerClient.PatchAsJsonAsync(
            $"/api/trips/{attackerTrip.Id}/stops/{victimStop1.Id}",
            new UpdateStopRequest(Title: "Hijacked"), JsonOptions)).StatusCode);

        Assert.Equal(HttpStatusCode.NotFound, (await attackerClient.DeleteAsync(
            $"/api/trips/{attackerTrip.Id}/stops/{victimStop1.Id}")).StatusCode);

        Assert.Equal(HttpStatusCode.NotFound, (await attackerClient.PutAsJsonAsync(
            $"/api/trips/{attackerTrip.Id}/legs/{victimLegId}",
            new UpdateLegRequest(TravelMode.Walk, true, 10, 500, null, null, null, null, null, null), JsonOptions)).StatusCode);
    }

    private static async Task AssertAllMutatingRoutesForbiddenAsync(HttpClient client, TripFixture f)
    {
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PatchAsJsonAsync($"/api/trips/{f.TripId}",
            new UpdateTripRequest(Title: "Hacked"), JsonOptions)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.DeleteAsync($"/api/trips/{f.TripId}")).StatusCode);

        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsJsonAsync($"/api/trips/{f.TripId}/days",
            new CreateDayRequest(TripDayKind.Day, null, "New Day", null), JsonOptions)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PatchAsJsonAsync($"/api/trips/{f.TripId}/days/{f.DayId}",
            new UpdateDayRequest(Title: "Hacked Day"), JsonOptions)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.DeleteAsync($"/api/trips/{f.TripId}/days/{f.DayId}")).StatusCode);

        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsJsonAsync($"/api/trips/{f.TripId}/days/{f.DayId}/stops",
            new CreateStopRequest("Hacked Stop", null, null, null, null, null, null, null, null, null, null, null), JsonOptions)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PatchAsJsonAsync($"/api/trips/{f.TripId}/stops/{f.Stop1Id}",
            new UpdateStopRequest(Title: "Hacked Stop"), JsonOptions)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PatchAsJsonAsync($"/api/trips/{f.TripId}/stops/{f.Stop1Id}",
            new UpdateStopRequest(RippleDeltaMinutes: 30), JsonOptions)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsJsonAsync($"/api/trips/{f.TripId}/stops/reorder",
            new ReorderStopRequest(f.Stop2Id, f.DayId, 0), JsonOptions)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.DeleteAsync($"/api/trips/{f.TripId}/stops/{f.Stop1Id}")).StatusCode);

        Assert.Equal(HttpStatusCode.Forbidden, (await client.PutAsJsonAsync($"/api/trips/{f.TripId}/legs/{f.LegId}",
            new UpdateLegRequest(TravelMode.Walk, true, 15, 1000, null, null, null, null, null, null), JsonOptions)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsync(
            $"/api/trips/{f.TripId}/days/{f.DayId}/recalculate-legs", content: null)).StatusCode);

        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsJsonAsync($"/api/trips/{f.TripId}/categories",
            new CreateCategoryRequest("Hacked Cat", "x", "#000000"), JsonOptions)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.DeleteAsync($"/api/trips/{f.TripId}/categories/{f.CategoryId}")).StatusCode);

        using (var form = BuildPngUploadForm(f.TripId))
        {
            Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsync($"/api/trips/{f.TripId}/attachments", form)).StatusCode);
        }
        Assert.Equal(HttpStatusCode.Forbidden, (await client.DeleteAsync($"/api/trips/{f.TripId}/attachments/{f.AttachmentId}")).StatusCode);

        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsJsonAsync($"/api/trips/{f.TripId}/shares",
            new CreateShareLinkRequest("Hacked Share", ShareScopeType.FullTrip, null, null), JsonOptions)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.DeleteAsync($"/api/trips/{f.TripId}/shares/{f.ShareId}")).StatusCode);

        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsJsonAsync($"/api/trips/{f.TripId}/members",
            new AddMemberRequest(f.Stranger.Email, TripRole.Viewer), JsonOptions)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PatchAsJsonAsync($"/api/trips/{f.TripId}/members/{f.Viewer.Id}",
            new UpdateMemberRequest(TripRole.Editor), JsonOptions)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.DeleteAsync($"/api/trips/{f.TripId}/members/{f.Viewer.Id}")).StatusCode);

        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsJsonAsync($"/api/trips/{f.TripId}/invites",
            new CreateInviteRequest(TripRole.Viewer, 24), JsonOptions)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.DeleteAsync($"/api/trips/{f.TripId}/invites/{f.InviteId}")).StatusCode);
    }
}
