using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.DataAccess.Persistence;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Xunit;
using static Wegmarkerl.Integration.Tests.JournalTestApi;
using static Wegmarkerl.Integration.Tests.TestApi;
using static Wegmarkerl.Integration.Tests.TestClock;

namespace Wegmarkerl.Integration.Tests;

public sealed class JournalChapterNewsTests
{
    private static Task<HttpResponseMessage> AskAsync(HttpClient client, Guid tripId, Guid chapterId, int revision) =>
        client.GetAsync($"/api/trips/{tripId}/journal/chapter?chapterId={chapterId}&revision={revision}");

    private static async Task<JournalChapterDto> NewsAsync(HttpClient client, Guid tripId, Guid chapterId, int revision)
    {
        var resp = await AskAsync(client, tripId, chapterId, revision);
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        return (await resp.Content.ReadFromJsonAsync<JournalChapterDto>(JsonOptions))!;
    }

    private static async Task<(int Revision, string Json)> StoredAsync(WegmarkerlWebApplicationFactory factory, Guid chapterId)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
        var row = await db.JournalChapters.AsNoTracking().SingleAsync(c => c.Id == chapterId);
        return (row.Revision, row.DocumentJson);
    }

    private static async Task SetJoinedAsync(HttpClient client, Guid tripId, bool joined) =>
        Assert.Equal(HttpStatusCode.OK, (await client.PutAsJsonAsync(
            $"/api/trips/{tripId}/journal/membership", new UpdateJournalMembershipRequest(joined))).StatusCode);

    [Fact]
    public async Task OwnerAndJoinedEditor_LearnOfChanges_UntilSharingIsSwitchedOff()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var owner = factory.CreateCookieClient();
        using var editor = factory.CreateCookieClient();
        await RegisterAsync(owner, "owner@news.test", "Owner", TestSetup.Token);
        var editorMe = await RegisterAsync(editor, "editor@news.test", "Editor");
        var trip = await CreatePastTripAsync(owner, "News");
        await TestMembers.AddViaInvitationAsync(owner, editor, trip.Id, editorMe.Email, TripRole.Editor);
        var shared = (await SetSharedAsync(owner, trip.Id, true)).ActiveChapter;
        await SetJoinedAsync(editor, trip.Id, true);

        foreach (var client in new[] { owner, editor })
        {
            var unchanged = await AskAsync(client, trip.Id, shared.Id, shared.Revision);
            Assert.Equal(HttpStatusCode.NoContent, unchanged.StatusCode);
        }

        var saved = await WriteNoteAsync(owner, trip.Id, shared, "FRESH_NEWS");
        var stored = await StoredAsync(factory, shared.Id);

        var news = await NewsAsync(editor, trip.Id, shared.Id, shared.Revision);
        Assert.Equal(saved.Revision, news.Revision);
        Assert.Equal(shared.Id, news.Id);
        Assert.True(news.IsShared);
        Assert.True(news.CanEdit);
        Assert.Contains("FRESH_NEWS", news.DocumentJson);
        Assert.Equal("Owner", news.UpdatedByDisplayName);
        Assert.Equal(saved.Revision, (await NewsAsync(owner, trip.Id, shared.Id, saved.Revision + 5)).Revision);
        Assert.Equal(HttpStatusCode.NoContent, (await AskAsync(editor, trip.Id, shared.Id, saved.Revision)).StatusCode);
        Assert.Equal(stored, await StoredAsync(factory, shared.Id));

        await SetSharedAsync(owner, trip.Id, false);

        foreach (var client in new[] { owner, editor })
        {
            Assert.Equal(HttpStatusCode.NotFound, (await AskAsync(client, trip.Id, shared.Id, saved.Revision)).StatusCode);
        }
    }

    [Fact]
    public async Task WhoIsNotInTheSharedChapter_NeverGetsIt()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var owner = factory.CreateCookieClient();
        using var editor = factory.CreateCookieClient();
        using var viewer = factory.CreateCookieClient();
        using var stranger = factory.CreateCookieClient();
        using var anon = factory.CreateCookieClient();
        await RegisterAsync(owner, "owner@outside.test", "Owner", TestSetup.Token);
        var editorMe = await RegisterAsync(editor, "editor@outside.test", "Editor");
        var viewerMe = await RegisterAsync(viewer, "viewer@outside.test", "Viewer");
        await RegisterAsync(stranger, "stranger@outside.test", "Stranger");
        var trip = await CreatePastTripAsync(owner, "Outside");
        await TestMembers.AddViaInvitationAsync(owner, editor, trip.Id, editorMe.Email, TripRole.Editor);
        await TestMembers.AddViaInvitationAsync(owner, viewer, trip.Id, viewerMe.Email, TripRole.Viewer);
        var shared = (await SetSharedAsync(owner, trip.Id, true)).ActiveChapter;
        shared = await WriteNoteAsync(owner, trip.Id, shared, "MEMBERS_ONLY");

        foreach (var client in new[] { editor, viewer })
        {
            foreach (var revision in new[] { shared.Revision, 1 })
            {
                var refused = await AskAsync(client, trip.Id, shared.Id, revision);
                Assert.Equal(HttpStatusCode.NotFound, refused.StatusCode);
                Assert.DoesNotContain("MEMBERS_ONLY", await refused.Content.ReadAsStringAsync());
            }
        }

        var viewerOwn = await ActiveChapterAsync(viewer, trip.Id);
        Assert.Equal(HttpStatusCode.NoContent, (await AskAsync(viewer, trip.Id, viewerOwn.Id, viewerOwn.Revision)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await AskAsync(owner, trip.Id, viewerOwn.Id, 1)).StatusCode);

        var tripRead = await stranger.GetAsync($"/api/trips/{trip.Id}");
        var strangerAsk = await AskAsync(stranger, trip.Id, shared.Id, 1);
        Assert.Equal(tripRead.StatusCode, strangerAsk.StatusCode);
        Assert.DoesNotContain("MEMBERS_ONLY", await strangerAsk.Content.ReadAsStringAsync());

        Assert.Equal(HttpStatusCode.Unauthorized, (await AskAsync(anon, trip.Id, shared.Id, 1)).StatusCode);
    }

    [Fact]
    public async Task AskingForNews_NeverCreatesOrFillsAChapter_AndRejectsBadInput()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var owner = factory.CreateCookieClient();
        await RegisterAsync(owner, "owner@quiet.test", "Owner", TestSetup.Token);
        var trip = await CreatePastTripAsync(owner, "Quiet");

        Assert.Equal(HttpStatusCode.NotFound, (await AskAsync(owner, trip.Id, Guid.NewGuid(), 1)).StatusCode);
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            Assert.False(await db.JournalChapters.AnyAsync(c => c.TripId == trip.Id));
        }

        var chapter = await ActiveChapterAsync(owner, trip.Id);
        await CreateStopAsync(owner, trip.Id, trip.Days[0].Id, "Innsbruck", 47.2692, 11.4041);
        var stored = await StoredAsync(factory, chapter.Id);

        Assert.Equal(HttpStatusCode.NoContent, (await AskAsync(owner, trip.Id, chapter.Id, stored.Revision)).StatusCode);
        Assert.Equal(stored.Json, (await NewsAsync(owner, trip.Id, chapter.Id, stored.Revision + 1)).DocumentJson);
        Assert.Equal(stored, await StoredAsync(factory, chapter.Id));

        var url = $"/api/trips/{trip.Id}/journal/chapter";
        foreach (var query in new[]
        {
            "", "?revision=1", $"?chapterId={chapter.Id}", $"?chapterId={Guid.Empty}&revision=1",
            $"?chapterId={chapter.Id}&revision=0", "?chapterId=nope&revision=1"
        })
        {
            var resp = await owner.GetAsync(url + query);
            Assert.True(resp.StatusCode == HttpStatusCode.BadRequest, $"{query} gave {resp.StatusCode}");
        }
    }

    [Fact]
    public async Task ADeletedRetiredPage_StaysOffTheLinkWhenAnUndoBringsItBack()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, _) = CreateApp(baseFactory, new DateTimeOffset(2026, 7, 2, 10, 0, 0, TimeSpan.Zero));
        using var _app = app;
        var client = CreateCookieClient(app);
        var anon = app.CreateClient();
        await RegisterAsync(client, "undo@retired.test", "Retired", TestSetup.Token);
        var trip = await CreateTripAsync(client, "Algarve", new DateOnly(2026, 7, 1), new DateOnly(2026, 7, 3));
        var tomorrow = trip.Days.OrderBy(d => d.SortOrder).Last();
        string pageId = string.Empty;
        await SaveChapterDocumentAsync(client, trip.Id, doc =>
        {
            var page = doc.Pages.Single(p => p.DayId == tomorrow.Id.ToString());
            pageId = page.Id;
            page.ArrangedBy = JournalArrangedBy.User;
            page.Elements.Add(new JournalElementDoc { Id = "plan", Type = "note", Text = "Surprise boat tour", FontScale = 1.0, X = 10, Y = 40, W = 60, H = 20, ZIndex = 40 });
        });
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync($"/api/trips/{trip.Id}/days/{tomorrow.Id}")).StatusCode);
        var retired = (await ReadChapterAsync(client, trip.Id)).Doc.Pages.Single(p => p.Id == pageId);

        await SaveChapterDocumentAsync(client, trip.Id, doc => doc.Pages.RemoveAll(p => p.Id == pageId));
        await SaveChapterDocumentAsync(client, trip.Id, doc =>
        {
            retired.RetiredDay = null;
            doc.Pages.Add(retired);
        });

        Assert.Equal("2026-07-03", (await ReadChapterAsync(client, trip.Id)).Doc.Pages.Single(p => p.Id == pageId).RetiredDay?.Date);
        var share = await CreateJournalShareAsync(client, trip.Id);
        var shown = await GetSharedJournalAsync(anon, share.Token);
        Assert.DoesNotContain("Surprise boat tour", shown.DocumentJson, StringComparison.Ordinal);
    }
}
