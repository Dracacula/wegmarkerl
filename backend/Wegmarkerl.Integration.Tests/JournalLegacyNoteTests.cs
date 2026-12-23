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
        doc.Pages.SelectMany(p => p.Elements).Where(e => e.Type == "note" && e.LegacyNote == true).ToList();

    [Fact]
    public async Task SharedJournal_MigratedLegacyNote_NotShared()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, client, anon, trip) = await SeedTripWithLegacyNoteAsync(baseFactory, "legacy1@share.test", LongLegacyNote());
        using var _app = app;
        var stored = (await ReadChapterAsync(client, trip.Id)).Doc;
        Assert.Contains(stored.Pages, p => p.Kind == JournalPageKinds.Custom && p.Elements.Any(e => e.LegacyNote == true));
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
    }

    [Fact]
    public async Task SharedJournal_LegacyNoteEditedInBook_IsShared()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, client, anon, trip) = await SeedTripWithLegacyNoteAsync(baseFactory, "legacy2@share.test", LongLegacyNote());
        using var _app = app;
        var opener = (await ReadChapterAsync(client, trip.Id)).Doc.Pages[0];
        Assert.Contains(opener.Elements, e => e.Type == "note" && e.LegacyNote == true);
        await SaveChapterDocumentAsync(client, trip.Id, doc =>
        {
            var note = doc.Pages[0].Elements.Single(e => e.Type == "note");
            note.Text = "Rewritten for sharing";
        });
        var share = await CreateJournalShareAsync(client, trip.Id);

        var shared = await GetSharedJournalAsync(anon, share.Token);

        var doc = ReadDocument(shared);
        Assert.Equal("Rewritten for sharing", doc.Pages[0].Elements.Single(e => e.Type == "note").Text);
        Assert.DoesNotContain(LegacyHead, shared.DocumentJson, StringComparison.Ordinal);
        Assert.DoesNotContain(doc.Pages, p => p.Kind == JournalPageKinds.Custom);
    }

    [Fact]
    public async Task Put_UnchangedLegacyNote_KeepsMarker()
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
    }

    [Fact]
    public async Task Put_ChangedLegacyNote_ClearsMarker_EvenWhenClientEchoesIt()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, client, _, trip) = await SeedTripWithLegacyNoteAsync(baseFactory, "legacy5@share.test", "A private memory");
        using var _app = app;

        await SaveChapterDocumentAsync(client, trip.Id, doc =>
            doc.Pages.SelectMany(p => p.Elements).Single(e => e.Type == "note" && e.LegacyNote == true).Text = "A public memory");

        var stored = (await ReadChapterAsync(client, trip.Id)).Doc;
        Assert.Empty(LegacyNotes(stored));
        Assert.Contains(stored.Pages.SelectMany(p => p.Elements), e => e.Text == "A public memory");
    }

    [Fact]
    public async Task Put_ClientMarkerOnUnmarkedNote_IsKept()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, client, _, trip) = await SeedTripWithLegacyNoteAsync(baseFactory, "legacy6@share.test", null);
        using var _app = app;

        await SaveChapterDocumentAsync(client, trip.Id, doc =>
            doc.Pages.SelectMany(p => p.Elements).First(e => e.Type == "note").LegacyNote = true);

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
            doc.Pages.SelectMany(p => p.Elements).Single(e => e.Type == "note" && e.LegacyNote == true).Text = "Book text");
        Assert.Empty(LegacyNotes((await ReadChapterAsync(client, trip.Id)).Doc));
        await SaveLegacyNoteAsync(client, trip.Id, "SYNCED_AGAIN");
        Assert.Equal("SYNCED_AGAIN", Assert.Single(LegacyNotes((await ReadChapterAsync(client, trip.Id)).Doc)).Text);
    }
}
