using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.DataAccess.Persistence;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Xunit;
using static Wegmarkerl.Integration.Tests.JournalTestApi;
using static Wegmarkerl.Integration.Tests.TestClock;
using static Wegmarkerl.Integration.Tests.TestFiles;

namespace Wegmarkerl.Integration.Tests;

public sealed class JournalLegacyNoteTests
{
    private static List<JournalElementDoc> LegacyNotes(JournalDocument doc) =>
        doc.Pages.SelectMany(p => p.Elements).Where(e => e.Type == "note" && e.LegacyNote == JournalLegacyNoteMarks.Private).ToList();

    [Fact]
    public async Task SharedJournal_MigratedLegacyNote_IsNotShared_UntilEditedInTheBook()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, client, anon, trip) = await SeedTripWithLegacyNoteAsync(baseFactory, "legacy1@share.test", LongLegacyNote());
        using var _app = app;
        var stored = (await ReadChapterAsync(client, trip.Id)).Doc;
        Assert.Contains(stored.Pages, p => p.Kind == JournalPageKinds.Custom && p.Elements.Any(e => e.LegacyNote == JournalLegacyNoteMarks.Private));
        var share = await CreateJournalShareAsync(client, trip.Id);

        var shared = await GetSharedJournalAsync(anon, share.Token);

        Assert.DoesNotContain(LegacyHead, shared.DocumentJson, StringComparison.Ordinal);
        Assert.DoesNotContain(LegacyTail, shared.DocumentJson, StringComparison.Ordinal);
        Assert.DoesNotContain("tram roll past", shared.DocumentJson, StringComparison.Ordinal);
        var doc = ReadDocument(shared);
        Assert.DoesNotContain(doc.Pages, p => p.Kind == JournalPageKinds.Custom);
        Assert.Empty(LegacyNotes(doc));
        Assert.Equal(JournalPageKinds.Opener, doc.Pages[0].Kind);
        Assert.DoesNotContain(doc.Pages[0].Elements, e => e.Type == "note");

        var opener = (await ReadChapterAsync(client, trip.Id)).Doc.Pages[0];
        Assert.Contains(opener.Elements, e => e.Type == "note" && e.LegacyNote == JournalLegacyNoteMarks.Private);
        await SaveChapterDocumentAsync(client, trip.Id, doc =>
        {
            var note = doc.Pages[0].Elements.Single(e => e.Type == "note");
            note.Text = "Rewritten for sharing";
        });

        var edited = await GetSharedJournalAsync(anon, share.Token);

        var editedDoc = ReadDocument(edited);
        Assert.Equal("Rewritten for sharing", editedDoc.Pages[0].Elements.Single(e => e.Type == "note").Text);
        Assert.DoesNotContain(LegacyHead, edited.DocumentJson, StringComparison.Ordinal);
        Assert.DoesNotContain(editedDoc.Pages, p => p.Kind == JournalPageKinds.Custom);
    }

    [Fact]
    public async Task Put_LegacyNoteMarker_StaysWhileTextIsUnchanged_AndClearsOnChange_EvenWhenClientEchoesIt()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, client, _, trip) = await SeedTripWithLegacyNoteAsync(baseFactory, "legacy4@share.test", "A private memory");
        using var _app = app;
        Assert.Single(LegacyNotes((await ReadChapterAsync(client, trip.Id)).Doc));

        await SaveChapterDocumentAsync(client, trip.Id, doc =>
        {
            foreach (var note in doc.Pages.SelectMany(p => p.Elements).Where(e => e.Type == "note"))
            {
                note.LegacyNote = null;
            }
        });

        var note = Assert.Single(LegacyNotes((await ReadChapterAsync(client, trip.Id)).Doc));
        Assert.Equal("A private memory", note.Text);

        await SaveChapterDocumentAsync(client, trip.Id, doc =>
            doc.Pages.SelectMany(p => p.Elements).Single(e => e.Type == "note" && e.LegacyNote == JournalLegacyNoteMarks.Private).Text = "A public memory");

        var stored = (await ReadChapterAsync(client, trip.Id)).Doc;
        Assert.Empty(LegacyNotes(stored));
        Assert.Contains(stored.Pages.SelectMany(p => p.Elements), e => e.Text == "A public memory");
    }

    [Theory]
    [InlineData("\"legacyNote\":true", JournalLegacyNoteMarks.Private)]
    [InlineData("\"legacyNoteEdited\":true", JournalLegacyNoteMarks.Edited)]
    public async Task Put_FromATabOfRelease040_KeepsTheMarkOfACopiedNote(string oldMark, string expected)
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, client, _, trip) = await SeedTripWithLegacyNoteAsync(baseFactory, "tab040@share.test", "A private memory");
        using var _app = app;
        var (chapterId, revision, doc) = await ReadChapterAsync(client, trip.Id);
        var copy = JournalDocumentJson.Clone(doc).Pages.SelectMany(p => p.Elements).Single(e => e.LegacyNote is not null);
        copy.Id = "copied-in-an-old-tab";
        doc.Pages[0].Elements.Add(copy);
        var sent = JournalDocumentJson.Serialize(doc).Replace("\"legacyNote\":\"private\"", oldMark, StringComparison.Ordinal);

        var response = await client.PutAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/chapter", new SaveJournalChapterRequest(chapterId, revision, sent));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var stored = (await ReadChapterAsync(client, trip.Id)).Doc.Pages.SelectMany(p => p.Elements).ToList();
        Assert.Equal(expected, stored.Single(e => e.Id == copy.Id).LegacyNote);
        Assert.Equal(JournalLegacyNoteMarks.Private, stored.Single(e => e.LegacyNote is not null && e.Id != copy.Id).LegacyNote);
    }

    [Fact]
    public async Task Put_ClientMarkerOnUnmarkedNote_IsKept()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, client, _, trip) = await SeedTripWithLegacyNoteAsync(baseFactory, "legacy6@share.test", null);
        using var _app = app;

        await SaveChapterDocumentAsync(client, trip.Id, doc =>
            doc.Pages.SelectMany(p => p.Elements).First(e => e.Type == "note").LegacyNote = JournalLegacyNoteMarks.Private);

        Assert.Single(LegacyNotes((await ReadChapterAsync(client, trip.Id)).Doc));
    }

    [Fact]
    public async Task LegacySync_ExistingChapter_KeepsMarker()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, client, anon, trip) = await SeedTripWithLegacyNoteAsync(baseFactory, "legacy7@share.test", null);
        using var _app = app;
        Assert.Empty(LegacyNotes((await ReadChapterAsync(client, trip.Id)).Doc));

        await SaveLegacyNoteAsync(client, trip.Id, "SYNCED_LEGACY_TEXT");

        var note = Assert.Single(LegacyNotes((await ReadChapterAsync(client, trip.Id)).Doc));
        Assert.Equal("SYNCED_LEGACY_TEXT", note.Text);
        var share = await CreateJournalShareAsync(client, trip.Id);
        Assert.DoesNotContain("SYNCED_LEGACY_TEXT", (await GetSharedJournalAsync(anon, share.Token)).DocumentJson, StringComparison.Ordinal);

        await SaveChapterDocumentAsync(client, trip.Id, doc =>
            doc.Pages.SelectMany(p => p.Elements).Single(e => e.Type == "note" && e.LegacyNote == JournalLegacyNoteMarks.Private).Text = "Book text");
        Assert.Empty(LegacyNotes((await ReadChapterAsync(client, trip.Id)).Doc));
    }

    [Fact]
    public async Task LegacySync_UpdatesTheNoteItSyncedBefore()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, client, _, trip) = await SeedTripWithLegacyNoteAsync(baseFactory, "legacy8@share.test", "First version");
        using var _app = app;
        await ReadChapterAsync(client, trip.Id);

        await SaveLegacyNoteAsync(client, trip.Id, "Second version");

        Assert.Equal("Second version", Assert.Single(LegacyNotes((await ReadChapterAsync(client, trip.Id)).Doc)).Text);
    }

    [Theory]
    [InlineData("LEGACY_TEXT")]
    [InlineData("")]
    public async Task LegacySync_NeverTouchesTextWrittenInTheBook(string legacyText)
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, client, anon, trip) = await SeedTripWithLegacyNoteAsync(baseFactory, "legacy9@share.test", null);
        using var _app = app;
        await SaveChapterDocumentAsync(client, trip.Id, doc =>
            doc.Pages.SelectMany(p => p.Elements).First(e => e.Type == "note").Text = "Written in the book");

        await SaveLegacyNoteAsync(client, trip.Id, legacyText);

        var stored = (await ReadChapterAsync(client, trip.Id)).Doc;
        Assert.Empty(LegacyNotes(stored));
        Assert.Contains(stored.Pages.SelectMany(p => p.Elements), e => e.Text == "Written in the book");
        var share = await CreateJournalShareAsync(client, trip.Id);
        Assert.Contains("Written in the book", (await GetSharedJournalAsync(anon, share.Token)).DocumentJson, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task APrivateNote_IsNeverFilledIntoTheSharedChapter(bool chapterRowExists)
    {
        using var stage = await JournalStage.CreateAsync(samiJoined: true);
        await SaveLegacyNoteAsync(stage.Lena, stage.TripId, "OWNER_SECRET");
        if (chapterRowExists)
        {
            await DropOpenerAsync(stage.Sami, stage.TripId);
        }
        else
        {
            using var scope = stage.Factory.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            await db.JournalChapters.Where(c => c.TripId == stage.TripId && c.OwnerUserId == null).ExecuteDeleteAsync();
        }

        var shown = (await stage.TripAsync(stage.Lena)).ActiveChapter!;

        Assert.True(shown.IsShared);
        Assert.DoesNotContain("OWNER_SECRET", shown.DocumentJson, StringComparison.Ordinal);
        Assert.DoesNotContain("OWNER_SECRET", (await ActiveChapterAsync(stage.Sami, stage.TripId)).DocumentJson, StringComparison.Ordinal);
    }

    [Fact]
    public async Task APrivateNote_IsStillFilledIntoTheOwnChapter()
    {
        using var stage = await JournalStage.CreateAsync();
        await SaveLegacyNoteAsync(stage.Lena, stage.TripId, "OWNER_SECRET");
        await DropOpenerAsync(stage.Lena, stage.TripId);

        var shown = (await stage.TripAsync(stage.Lena)).ActiveChapter!;

        Assert.False(shown.IsShared);
        Assert.Contains("OWNER_SECRET", shown.DocumentJson, StringComparison.Ordinal);
    }

    private static Task DropOpenerAsync(HttpClient client, Guid tripId) =>
        SaveChapterDocumentAsync(client, tripId, doc =>
        {
            doc.Pages.RemoveAll(p => p.Kind == JournalPageKinds.Opener);
            doc.GeneratedDayKeys.Remove(JournalAutoFillRules.IntroKey);
        });
}
