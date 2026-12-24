using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.Businesslogic.Services;
using Wegmarkerl.DataAccess.Persistence;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Xunit;
using static Wegmarkerl.Integration.Tests.JournalTestApi;
using static Wegmarkerl.Integration.Tests.TestApi;

namespace Wegmarkerl.Integration.Tests;

public sealed class JournalPrivateNoteSharingTests
{
    private const string Secret = "DOORCODE-4417";

    private static async Task<string?> OldNoteAsync(HttpClient client, Guid tripId) =>
        (await JournalTripAsync(client, tripId)).Sharing!.OldPrivateNote;

    private static async Task InDatabaseAsync(IServiceProvider services, Func<WegmarkerlDbContext, Task> work)
    {
        using var scope = services.CreateScope();
        await work(scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>());
    }

    [Theory]
    [InlineData("""{ "sharedJournalEnabled": true }""")]
    [InlineData("""{ "sharedJournalEnabled": true, "sharePrivateNote": false }""")]
    public async Task TurningOn_LeavesTheNoteOutByDefault(string body)
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, client, _, trip) = await SeedTripWithLegacyNoteAsync(baseFactory, "out@private.test", Secret);
        using var _app = app;
        var before = await ActiveChapterAsync(client, trip.Id);
        Assert.Contains(Secret, before.DocumentJson, StringComparison.Ordinal);
        Assert.Null(await OldNoteAsync(client, trip.Id));

        var response = await client.PatchAsync($"/api/trips/{trip.Id}/journal/settings", new StringContent(body, System.Text.Encoding.UTF8, "application/json"));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var state = (await response.Content.ReadFromJsonAsync<JournalChapterStateDto>(TestApi.JsonOptions))!;
        Assert.True(state.ActiveChapter!.IsShared);
        Assert.True(state.ActiveChapter.Revision > before.Revision);
        Assert.DoesNotContain(Secret, state.ActiveChapter.DocumentJson, StringComparison.Ordinal);
        Assert.DoesNotContain("legacyNote", state.ActiveChapter.DocumentJson, StringComparison.Ordinal);
        Assert.Equal(Secret, state.Sharing.OldPrivateNote);
    }

    [Fact]
    public async Task TurningOn_LeavesAnEditedOldNoteOutToo()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, client, _, trip) = await SeedTripWithLegacyNoteAsync(baseFactory, "typo@private.test", $"{Secret} at the old houze");
        using var _app = app;
        await WriteNoteAsync(client, trip.Id, await ActiveChapterAsync(client, trip.Id), $"{Secret} at the old house");

        var state = await SetSharedAsync(client, trip.Id, true);

        Assert.DoesNotContain(Secret, state.ActiveChapter!.DocumentJson, StringComparison.Ordinal);
        Assert.DoesNotContain("legacyNote", state.ActiveChapter.DocumentJson, StringComparison.Ordinal);
        Assert.Contains($"{Secret} at the old house", state.Sharing.OldPrivateNote, StringComparison.Ordinal);
    }

    [Fact]
    public async Task TurningOn_SharesATextWrittenAfterTheOldNoteWasEmptied()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, client, _, trip) = await SeedTripWithLegacyNoteAsync(baseFactory, "fresh@private.test", Secret);
        using var _app = app;
        var emptied = await WriteNoteAsync(client, trip.Id, await ActiveChapterAsync(client, trip.Id), string.Empty);
        await WriteNoteAsync(client, trip.Id, emptied, "Sunny all day");

        var state = await SetSharedAsync(client, trip.Id, true);

        Assert.Contains("Sunny all day", state.ActiveChapter!.DocumentJson, StringComparison.Ordinal);
    }

    [Fact]
    public async Task TurningOn_WithConsent_SharesTheNoteAsBefore()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, client, _, trip) = await SeedTripWithLegacyNoteAsync(baseFactory, "yes@private.test", Secret);
        using var _app = app;
        await ActiveChapterAsync(client, trip.Id);

        var state = await SetSharedAsync(client, trip.Id, true, sharePrivateNote: true);

        Assert.Contains(Secret, state.ActiveChapter!.DocumentJson, StringComparison.Ordinal);
        Assert.Contains("legacyNote", state.ActiveChapter.DocumentJson, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task TurningOn_WithoutAChapterYet_DoesNotFillTheNoteUnlessAsked(bool share)
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, client, _, trip) = await SeedTripWithLegacyNoteAsync(baseFactory, "new@private.test", Secret);
        using var _app = app;

        var state = await SetSharedAsync(client, trip.Id, true, share);

        Assert.Equal(share, state.ActiveChapter!.DocumentJson.Contains(Secret, StringComparison.Ordinal));
        Assert.Equal(Secret, state.Sharing.OldPrivateNote);
    }

    [Theory]
    [InlineData(null, Secret)]
    [InlineData("Newer words", "Newer words\n\n" + Secret)]
    public async Task TurningOn_KeepsTheTextEvenWhenTheStoredNoteDoesNotHoldIt(string? stored, string expected)
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, client, _, trip) = await SeedTripWithLegacyNoteAsync(baseFactory, "row@private.test", Secret);
        using var _app = app;
        await ActiveChapterAsync(client, trip.Id);
        await InDatabaseAsync(app.Services, async db =>
        {
            var note = await db.JournalNotes.SingleAsync(n => n.TripId == trip.Id);
            if (stored is null)
            {
                db.JournalNotes.Remove(note);
            }
            else
            {
                note.Text = stored;
            }

            await db.SaveChangesAsync();
        });

        var state = await SetSharedAsync(client, trip.Id, true);

        Assert.DoesNotContain(Secret, state.ActiveChapter!.DocumentJson, StringComparison.Ordinal);
        Assert.Equal(expected, state.Sharing.OldPrivateNote);
    }

    [Fact]
    public async Task TurningOn_FailsAndSharesNothingWhenTheTextCannotBeKept()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, client, _, trip) = await SeedTripWithLegacyNoteAsync(baseFactory, "full@private.test", Secret);
        using var _app = app;
        var before = await ActiveChapterAsync(client, trip.Id);
        var full = new string('x', AtlasService.MaxJournalNoteLength);
        await InDatabaseAsync(app.Services, async db =>
        {
            (await db.JournalNotes.SingleAsync(n => n.TripId == trip.Id)).Text = full;
            await db.SaveChangesAsync();
        });

        var response = await client.PatchAsJsonAsync($"/api/trips/{trip.Id}/journal/settings", new UpdateJournalSettingsRequest(true));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var trips = await JournalTripAsync(client, trip.Id);
        Assert.False(trips.Sharing!.Enabled);
        Assert.Equal((before.Id, before.Revision, before.DocumentJson), (trips.ActiveChapter!.Id, trips.ActiveChapter.Revision, trips.ActiveChapter.DocumentJson));
        await InDatabaseAsync(app.Services, async db => Assert.Equal(full, (await db.JournalNotes.AsNoTracking().SingleAsync(n => n.TripId == trip.Id)).Text));
    }

    [Fact]
    public async Task TheNoteStaysWithItsOwnerAndOutOfTheChapterAfterSharingEnds()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, client, anon, trip) = await SeedTripWithLegacyNoteAsync(baseFactory, "mine@private.test", Secret);
        using var _app = app;
        var editorClient = CreateCookieClient(app);
        var secondClient = CreateCookieClient(app);
        var editor = await RegisterAsync(editorClient, "editor@private.test", "Editor");
        var second = await RegisterAsync(secondClient, "second@private.test", "Second");
        await TestMembers.AddViaInvitationAsync(client, editorClient, trip.Id, editor.Email, TripRole.Editor);
        await TestMembers.AddViaInvitationAsync(client, secondClient, trip.Id, second.Email, TripRole.Editor);
        await SetRoleAsync(client, trip.Id, second.Id, TripRole.Owner);
        await ActiveChapterAsync(client, trip.Id);
        var share = await CreateJournalShareAsync(client, trip.Id);

        await SetSharedAsync(client, trip.Id, true);
        var joined = await AnswerAsync(editorClient, trip.Id, JournalMembershipAnswer.Accept);

        foreach (var other in new[] { editorClient, secondClient })
        {
            var body = await (await other.GetAsync("/api/atlas/journal")).Content.ReadAsStringAsync();
            Assert.DoesNotContain(Secret, body, StringComparison.Ordinal);
            Assert.Null(await OldNoteAsync(other, trip.Id));
        }

        Assert.DoesNotContain(Secret, joined.ActiveChapter!.DocumentJson, StringComparison.Ordinal);
        Assert.DoesNotContain(Secret, (await GetSharedJournalAsync(anon, share.Token)).DocumentJson, StringComparison.Ordinal);

        var left = await AnswerAsync(editorClient, trip.Id, JournalMembershipAnswer.LeaveWithCopy);
        Assert.DoesNotContain(Secret, left.ActiveChapter!.DocumentJson, StringComparison.Ordinal);

        var off = await SetSharedAsync(client, trip.Id, false);

        Assert.DoesNotContain(Secret, off.ActiveChapter!.DocumentJson, StringComparison.Ordinal);
        Assert.Equal(Secret, off.Sharing.OldPrivateNote);
        Assert.DoesNotContain(Secret, (await ActiveChapterAsync(client, trip.Id)).DocumentJson, StringComparison.Ordinal);
        Assert.Null(await OldNoteAsync(secondClient, trip.Id));
    }
}
