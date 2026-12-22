using System.Net;
using System.Net.Http.Json;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Xunit;
using static Wegmarkerl.Integration.Tests.TestApi;

namespace Wegmarkerl.Integration.Tests;

public sealed class ShareLinkValidationTests : IDisposable
{
    private const string LabelError = "Share label must be at most 200 characters.";
    private const string ExpiryError = "Expiry date must be in the future.";

    private readonly WegmarkerlWebApplicationFactory _factory = new();
    private readonly HttpClient _owner;

    public ShareLinkValidationTests() => _owner = _factory.CreateCookieClient();

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task A_label_over_200_characters_is_refused_and_200_is_accepted(bool journal)
    {
        var tripId = await TripAsync();

        var tooLong = await CreateAsync(tripId, journal, new string('a', 201), null);
        var atLimit = await CreateAsync(tripId, journal, new string('a', 200), null);

        await AssertRefusedAsync(tooLong, LabelError);
        Assert.Equal(HttpStatusCode.Created, atLimit.StatusCode);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task An_expiry_in_the_past_is_refused(bool journal)
    {
        var tripId = await TripAsync();

        var response = await CreateAsync(tripId, journal, "Past", DateTimeOffset.UtcNow.AddMinutes(-1));

        await AssertRefusedAsync(response, ExpiryError);
    }

    private async Task<Guid> TripAsync()
    {
        await RegisterAsync(_owner, "owner@sharelinks.test", "Owner");
        return (await CreateTripAsync(_owner, "Shared Trip", new DateOnly(2026, 7, 1), new DateOnly(2026, 7, 2))).Id;
    }

    private Task<HttpResponseMessage> CreateAsync(Guid tripId, bool journal, string label, DateTimeOffset? expiresAt) =>
        journal
            ? _owner.PostAsJsonAsync($"/api/trips/{tripId}/journal/shares", new CreateJournalShareRequest(label, expiresAt))
            : _owner.PostAsJsonAsync(
                $"/api/trips/{tripId}/shares",
                new CreateShareLinkRequest(label, ShareScopeType.FullTrip, ExpiresAt: expiresAt),
                JsonOptions);

    private static async Task AssertRefusedAsync(HttpResponseMessage response, string message)
    {
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains(message, await response.Content.ReadAsStringAsync());
    }

    public void Dispose()
    {
        _owner.Dispose();
        _factory.Dispose();
    }
}
