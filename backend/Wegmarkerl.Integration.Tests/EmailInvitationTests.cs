using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Wegmarkerl.API.Json;
using Wegmarkerl.DataAccess.Persistence;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Xunit;

namespace Wegmarkerl.Integration.Tests;

/// <summary>
/// Adding a member by email must not reveal whether an account exists and must not grant
/// access before the invited person accepts.
/// </summary>
public sealed class EmailInvitationTests
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        Converters = { new JsonStringEnumConverter(), new TimeOnlyJsonConverter() }
    };

    private static async Task<UserMeDto> RegisterAsync(HttpClient client, string email, string name)
    {
        var resp = await client.PostAsJsonAsync(
            "/api/auth/register",
            new RegisterRequest(email, name, "Password123!", SetupToken: TestSetup.Token));
        resp.EnsureSuccessStatusCode();
        var me = (await resp.Content.ReadFromJsonAsync<UserMeDto>(JsonOptions))!;
        client.DefaultRequestHeaders.Remove("X-CSRF-Token");
        client.DefaultRequestHeaders.Add("X-CSRF-Token", me.CsrfToken);
        return me;
    }

    private static async Task<TripDetailDto> CreateTripAsync(HttpClient client, string title)
    {
        var resp = await client.PostAsJsonAsync("/api/trips", new CreateTripRequest(title, null, null, null, false));
        resp.EnsureSuccessStatusCode();
        return (await resp.Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions))!;
    }

    private static Task<HttpResponseMessage> InviteRawAsync(HttpClient owner, Guid tripId, string email, TripRole role) =>
        owner.PostAsJsonAsync($"/api/trips/{tripId}/members", new AddMemberRequest(email, role), JsonOptions);

    private static async Task<List<MyTripInvitationDto>> MyInvitationsAsync(HttpClient client)
    {
        var resp = await client.GetAsync("/api/invitations");
        resp.EnsureSuccessStatusCode();
        return (await resp.Content.ReadFromJsonAsync<List<MyTripInvitationDto>>(JsonOptions))!;
    }

    private static async Task<List<TripEmailInvitationDto>> PendingAsync(HttpClient owner, Guid tripId)
    {
        var resp = await owner.GetAsync($"/api/trips/{tripId}/members/invitations");
        resp.EnsureSuccessStatusCode();
        return (await resp.Content.ReadFromJsonAsync<List<TripEmailInvitationDto>>(JsonOptions))!;
    }

    [Fact]
    public async Task InviteByEmail_ResponseIsIdentical_ForExistingAndUnknownAccounts()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var ownerClient = factory.CreateCookieClient();
        using var existingClient = factory.CreateCookieClient();
        await RegisterAsync(ownerClient, "owner@invite.test", "Owner");
        await RegisterAsync(existingClient, "existing@invite.test", "Secret Display Name");
        var trip = await CreateTripAsync(ownerClient, "Lakes");

        var existingResp = await InviteRawAsync(ownerClient, trip.Id, "  Existing@Invite.TEST ", TripRole.Editor);
        var unknownResp = await InviteRawAsync(ownerClient, trip.Id, "nobody@invite.test", TripRole.Editor);

        Assert.Equal(HttpStatusCode.OK, existingResp.StatusCode);
        Assert.Equal(existingResp.StatusCode, unknownResp.StatusCode);

        var existingJson = await existingResp.Content.ReadAsStringAsync();
        var unknownJson = await unknownResp.Content.ReadAsStringAsync();
        Assert.DoesNotContain("Secret Display Name", existingJson);
        Assert.DoesNotContain("userId", existingJson, StringComparison.OrdinalIgnoreCase);

        static IEnumerable<string> Keys(string json) =>
            JsonDocument.Parse(json).RootElement.EnumerateObject().Select(p => p.Name).OrderBy(n => n, StringComparer.Ordinal);
        Assert.Equal(Keys(existingJson), Keys(unknownJson));

        var existing = JsonSerializer.Deserialize<TripEmailInvitationDto>(existingJson, JsonOptions)!;
        Assert.Equal("existing@invite.test", existing.Email);
        Assert.Equal(TripRole.Editor, existing.Role);

        // Nobody was added: the member list still holds only the Owner.
        var detail = (await ownerClient.GetFromJsonAsync<TripDetailDto>($"/api/trips/{trip.Id}", JsonOptions))!;
        Assert.Single(detail.Members);

        // Both invitations are pending for the Owner.
        var pending = await PendingAsync(ownerClient, trip.Id);
        Assert.Equal(
            new[] { "existing@invite.test", "nobody@invite.test" },
            pending.Select(p => p.Email).OrderBy(e => e, StringComparer.Ordinal));
    }

    [Fact]
    public async Task PendingInvitation_GrantsNoAccess_UntilAccepted_ThenBecomesMember()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var ownerClient = factory.CreateCookieClient();
        using var inviteeClient = factory.CreateCookieClient();
        using var otherClient = factory.CreateCookieClient();
        await RegisterAsync(ownerClient, "owner@accept.test", "Olga Owner");
        var invitee = await RegisterAsync(inviteeClient, "invitee@accept.test", "Ivan");
        await RegisterAsync(otherClient, "other@accept.test", "Other");
        var trip = await CreateTripAsync(ownerClient, "Dolomites");

        (await InviteRawAsync(ownerClient, trip.Id, invitee.Email, TripRole.Viewer)).EnsureSuccessStatusCode();
        // Re-inviting updates the role instead of duplicating.
        (await InviteRawAsync(ownerClient, trip.Id, invitee.Email, TripRole.Editor)).EnsureSuccessStatusCode();
        var pending = Assert.Single(await PendingAsync(ownerClient, trip.Id));
        Assert.Equal(TripRole.Editor, pending.Role);

        // No access while pending.
        Assert.Equal(HttpStatusCode.Forbidden, (await inviteeClient.GetAsync($"/api/trips/{trip.Id}")).StatusCode);
        Assert.Empty((await inviteeClient.GetFromJsonAsync<List<TripSummaryDto>>("/api/trips", JsonOptions))!);

        var mine = Assert.Single(await MyInvitationsAsync(inviteeClient));
        Assert.Equal(pending.Id, mine.Id);
        Assert.Equal(trip.Id, mine.TripId);
        Assert.Equal("Dolomites", mine.TripTitle);
        Assert.Equal("Olga Owner", mine.InvitedByDisplayName);
        Assert.Equal(TripRole.Editor, mine.Role);

        // Another account can neither see nor accept or decline it.
        Assert.Empty(await MyInvitationsAsync(otherClient));
        Assert.Equal(HttpStatusCode.NotFound, (await otherClient.PostAsync($"/api/invitations/{mine.Id}/accept", null)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await otherClient.PostAsync($"/api/invitations/{mine.Id}/decline", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await otherClient.GetAsync($"/api/trips/{trip.Id}")).StatusCode);

        // Non-owners cannot list the trip's pending invitations.
        Assert.Equal(HttpStatusCode.Forbidden, (await otherClient.GetAsync($"/api/trips/{trip.Id}/members/invitations")).StatusCode);

        var acceptResp = await inviteeClient.PostAsync($"/api/invitations/{mine.Id}/accept", null);
        Assert.Equal(HttpStatusCode.OK, acceptResp.StatusCode);
        Assert.Equal(trip.Id, (await acceptResp.Content.ReadFromJsonAsync<AcceptInviteResponseDto>(JsonOptions))!.TripId);

        var detail = (await inviteeClient.GetFromJsonAsync<TripDetailDto>($"/api/trips/{trip.Id}", JsonOptions))!;
        Assert.Contains(detail.Members, m => m.UserId == invitee.Id && m.Role == TripRole.Editor);
        Assert.Empty(await MyInvitationsAsync(inviteeClient));
        Assert.Empty(await PendingAsync(ownerClient, trip.Id));

        // Accepting twice is not possible; inviting an existing member is a conflict.
        Assert.Equal(HttpStatusCode.NotFound, (await inviteeClient.PostAsync($"/api/invitations/{mine.Id}/accept", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await InviteRawAsync(ownerClient, trip.Id, "INVITEE@accept.test", TripRole.Viewer)).StatusCode);
    }

    [Fact]
    public async Task Decline_Revoke_Validation_LaterRegistration_AndTripDeletion()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var ownerClient = factory.CreateCookieClient();
        using var declinerClient = factory.CreateCookieClient();
        await RegisterAsync(ownerClient, "owner@decline.test", "Owner");
        var decliner = await RegisterAsync(declinerClient, "decliner@decline.test", "Decliner");
        var trip = await CreateTripAsync(ownerClient, "Coast");
        var otherTrip = await CreateTripAsync(ownerClient, "Other");

        // Owner role and malformed emails are rejected.
        Assert.Equal(HttpStatusCode.BadRequest, (await InviteRawAsync(ownerClient, trip.Id, "x@decline.test", TripRole.Owner)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await InviteRawAsync(ownerClient, trip.Id, "not-an-email", TripRole.Viewer)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await InviteRawAsync(ownerClient, trip.Id, "   ", TripRole.Viewer)).StatusCode);

        // Decline removes the invitation without granting access.
        var invite = await TestMembers.InviteAsync(ownerClient, trip.Id, decliner.Email, TripRole.Viewer);
        Assert.Equal(HttpStatusCode.NoContent, (await declinerClient.PostAsync($"/api/invitations/{invite.Id}/decline", null)).StatusCode);
        Assert.Empty(await PendingAsync(ownerClient, trip.Id));
        Assert.Equal(HttpStatusCode.Forbidden, (await declinerClient.GetAsync($"/api/trips/{trip.Id}")).StatusCode);

        // Revoke: wrong trip -> 404, right trip -> 204 and the invitee no longer sees it.
        var revoked = await TestMembers.InviteAsync(ownerClient, trip.Id, decliner.Email, TripRole.Viewer);
        Assert.Equal(HttpStatusCode.NotFound, (await ownerClient.DeleteAsync($"/api/trips/{otherTrip.Id}/members/invitations/{revoked.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await declinerClient.DeleteAsync($"/api/trips/{trip.Id}/members/invitations/{revoked.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await ownerClient.DeleteAsync($"/api/trips/{trip.Id}/members/invitations/{revoked.Id}")).StatusCode);
        Assert.Empty(await MyInvitationsAsync(declinerClient));
        Assert.Equal(HttpStatusCode.NotFound, (await declinerClient.PostAsync($"/api/invitations/{revoked.Id}/accept", null)).StatusCode);

        // Emails are not verified on sign-up, so an invitation sent before the account existed
        // cannot be claimed by whoever registers that address later.
        var early = await TestMembers.InviteAsync(ownerClient, trip.Id, "Later@Decline.test", TripRole.Viewer);
        await Task.Delay(20);
        using var laterClient = factory.CreateCookieClient();
        await RegisterAsync(laterClient, "later@decline.test", "Later");
        Assert.Empty(await MyInvitationsAsync(laterClient));
        Assert.Equal(HttpStatusCode.NotFound, (await laterClient.PostAsync($"/api/invitations/{early.Id}/accept", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await laterClient.GetAsync($"/api/trips/{trip.Id}")).StatusCode);

        // Re-sending after registration makes it acceptable for the now-existing account.
        await Task.Delay(20);
        var resent = await TestMembers.InviteAsync(ownerClient, trip.Id, "later@decline.test", TripRole.Viewer);
        Assert.Equal(early.Id, resent.Id);
        Assert.Equal(resent.Id, Assert.Single(await MyInvitationsAsync(laterClient)).Id);

        // Deleting the trip removes its pending invitations.
        await TestMembers.InviteAsync(ownerClient, otherTrip.Id, "later@decline.test", TripRole.Editor);
        Assert.Equal(2, (await MyInvitationsAsync(laterClient)).Count);
        Assert.Equal(HttpStatusCode.NoContent, (await ownerClient.DeleteAsync($"/api/trips/{trip.Id}")).StatusCode);
        var remaining = Assert.Single(await MyInvitationsAsync(laterClient));
        Assert.Equal(otherTrip.Id, remaining.TripId);

        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
        Assert.False(await db.TripEmailInvitations.AnyAsync(i => i.TripId == trip.Id));
    }

    [Fact]
    public async Task LeftoverEmailInvitation_CannotRaiseRole_OrReAddARemovedMember()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var ownerClient = factory.CreateCookieClient();
        using var aliceClient = factory.CreateCookieClient();
        await RegisterAsync(ownerClient, "owner@stale.test", "Owner");
        var alice = await RegisterAsync(aliceClient, "alice@stale.test", "Alice");
        var trip = await CreateTripAsync(ownerClient, "Stale");

        // Owner sends an Editor email invitation, then Alice joins through a Viewer link instead.
        var emailInvite = await TestMembers.InviteAsync(ownerClient, trip.Id, alice.Email, TripRole.Editor);
        var linkResp = await ownerClient.PostAsJsonAsync($"/api/trips/{trip.Id}/invites",
            new CreateInviteRequest(TripRole.Viewer, 24), JsonOptions);
        var link = (await linkResp.Content.ReadFromJsonAsync<InviteResponseDto>(JsonOptions))!;
        Assert.True((await aliceClient.PostAsync($"/api/invites/{link.Token}/accept", null)).IsSuccessStatusCode);

        // Joining by link withdraws the email invitation, so it can no longer upgrade her to Editor.
        Assert.Empty(await PendingAsync(ownerClient, trip.Id));
        Assert.Equal(HttpStatusCode.NotFound, (await aliceClient.PostAsync($"/api/invitations/{emailInvite.Id}/accept", null)).StatusCode);
        var detail = await ownerClient.GetFromJsonAsync<TripDetailDto>($"/api/trips/{trip.Id}", JsonOptions);
        Assert.Equal(TripRole.Viewer, detail!.Members.Single(m => m.UserId == alice.Id).Role);

        // Removing her also withdraws any invitation for her address.
        Assert.Equal(HttpStatusCode.Conflict, (await InviteRawAsync(ownerClient, trip.Id, alice.Email, TripRole.Editor)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await ownerClient.DeleteAsync($"/api/trips/{trip.Id}/members/{alice.Id}")).StatusCode);
        Assert.Empty(await MyInvitationsAsync(aliceClient));
        Assert.Equal(HttpStatusCode.Forbidden, (await aliceClient.GetAsync($"/api/trips/{trip.Id}")).StatusCode);
    }
}
