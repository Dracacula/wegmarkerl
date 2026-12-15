using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Integration.Tests;

/// <summary>
/// Adding a member by email only creates a pending invitation; the invitee must accept.
/// Tests that need an established member use this invite + accept round trip.
/// </summary>
public static class TestMembers
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        Converters = { new JsonStringEnumConverter() }
    };

    public static async Task<TripEmailInvitationDto> InviteAsync(
        HttpClient ownerClient,
        Guid tripId,
        string email,
        TripRole role)
    {
        var resp = await ownerClient.PostAsJsonAsync(
            $"/api/trips/{tripId}/members",
            new AddMemberRequest(email, role),
            JsonOptions);
        resp.EnsureSuccessStatusCode();
        return (await resp.Content.ReadFromJsonAsync<TripEmailInvitationDto>(JsonOptions))!;
    }

    public static async Task AddViaInvitationAsync(
        HttpClient ownerClient,
        HttpClient inviteeClient,
        Guid tripId,
        string email,
        TripRole role)
    {
        var invitation = await InviteAsync(ownerClient, tripId, email, role);
        var accept = await inviteeClient.PostAsync($"/api/invitations/{invitation.Id}/accept", null);
        accept.EnsureSuccessStatusCode();
    }
}
