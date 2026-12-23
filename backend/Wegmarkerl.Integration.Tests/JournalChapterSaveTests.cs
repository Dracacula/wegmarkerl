using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.DataAccess.Persistence;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Xunit;
using static Wegmarkerl.Integration.Tests.JournalTestApi;
using static Wegmarkerl.Integration.Tests.TestApi;
using static Wegmarkerl.Integration.Tests.TestClock;
using static Wegmarkerl.Integration.Tests.TestFiles;

namespace Wegmarkerl.Integration.Tests;

public sealed class JournalChapterSaveTests
{
    private sealed record DeletedStampBook(
        Func<JournalChapterDto, JournalDocument, Task<HttpResponseMessage>> Save,
        JournalChapterDto Deleted,
        JournalDocument Undo,
        string Day1Key);

    private static async Task<DeletedStampBook> DeleteStampPageWhileLockedAsync(
        WebApplicationFactory<Program> app, MutableTimeProvider clock, string email, bool legacyStamp)
    {
        var client = CreateCookieClient(app);
        var me = await RegisterAsync(client, email, "Undoer", TestSetup.Token);
        var trip = await CreateTripAsync(client, "Danube Week", new DateOnly(2026, 7, 1), new DateOnly(2026, 7, 3));
        await CreateStopAsync(client, trip.Id, trip.Days[0].Id, "Vienna", 48.2082, 16.3738);
        var day1Key = trip.Days[0].Id.ToString();

        async Task<JournalChapterDto> LoadAsync() =>
            Assert.Single((await (await client.GetAsync("/api/atlas/journal")).Content.ReadFromJsonAsync<JournalResponseDto>(JsonOptions))!.Trips).ActiveChapter!;

        Task<HttpResponseMessage> SaveAsync(JournalChapterDto chapter, JournalDocument doc) =>
            client.PutAsJsonAsync(
                $"/api/trips/{trip.Id}/journal/chapter",
                new SaveJournalChapterRequest(chapter.Id, chapter.Revision, JournalDocumentJson.Serialize(doc)));

        var chapter = await LoadAsync();
        var withStamp = JournalDocumentJson.TryDeserialize(chapter.DocumentJson)!;
        var stamp = withStamp.Pages.SelectMany(p => p.Elements).Single(e => e.Type == "stamp");
        withStamp.Pages.ForEach(p => p.Elements.Remove(stamp));
        withStamp.Pages.Single(p => p.DayId == day1Key).Elements.Add(stamp);
        if (legacyStamp)
        {
            stamp.CountryCode = null;
            using var scope = app.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            var row = await db.JournalChapters.SingleAsync(c => c.Id == chapter.Id);
            row.DocumentJson = JournalDocumentJson.Serialize(withStamp);
            await db.SaveChangesAsync();
            chapter = await LoadAsync();
        }
        else
        {
            var saved = await SaveAsync(chapter, withStamp);
            Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
            chapter = (await saved.Content.ReadFromJsonAsync<JournalChapterDto>(JsonOptions))!;
        }

        withStamp = JournalDocumentJson.TryDeserialize(chapter.DocumentJson)!;
        Assert.Contains(withStamp.Pages.Single(p => p.DayId == day1Key).Elements, e => e.Type == "stamp");

        clock.CurrentUtc = new DateTimeOffset(2026, 6, 30, 10, 0, 0, TimeSpan.Zero);
        chapter = await LoadAsync();
        var deleted = JournalDocumentJson.TryDeserialize(chapter.DocumentJson)!;
        deleted.Pages.RemoveAll(p => p.DayId == day1Key);
        deleted.RemovedDayKeys.Add(day1Key);
        var afterDelete = await SaveAsync(chapter, deleted);
        Assert.Equal(HttpStatusCode.OK, afterDelete.StatusCode);
        return new DeletedStampBook(SaveAsync, (await afterDelete.Content.ReadFromJsonAsync<JournalChapterDto>(JsonOptions))!, withStamp, day1Key);
    }

    [Fact]
    public async Task ChapterSave_AcceptsNewStampsOnlyForUnlockedCountries_AndKeepsStoredStampsAndSchemaV2()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, clock) = CreateApp(baseFactory, new DateTimeOffset(2026, 7, 1, 10, 0, 0, TimeSpan.Zero));
        using var _app = app;
        var client = CreateCookieClient(app);
        await RegisterAsync(client, "stamps@scrapbook.test", "Stamper", TestSetup.Token);

        var trip = await CreateTripAsync(client, "Alps to Venice", new DateOnly(2026, 7, 1), new DateOnly(2026, 7, 4));
        await CreateStopAsync(client, trip.Id, trip.Days[0].Id, "Vienna", 48.2082, 16.3738);
        await CreateStopAsync(client, trip.Id, trip.Days[3].Id, "Venice", 45.4408, 12.3155);

        async Task<JournalChapterDto> LoadChapterAsync()
        {
            var journal = (await (await client.GetAsync("/api/atlas/journal")).Content.ReadFromJsonAsync<JournalResponseDto>(JsonOptions))!;
            return Assert.Single(journal.Trips).ActiveChapter!;
        }

        Task<HttpResponseMessage> SaveAsync(JournalChapterDto chapter, JournalDocument doc) =>
            client.PutAsJsonAsync(
                $"/api/trips/{trip.Id}/journal/chapter",
                new SaveJournalChapterRequest(chapter.Id, chapter.Revision, JournalDocumentJson.Serialize(doc)));

        JournalElementDoc StampFor(string id, string country) => new()
        {
            Id = id,
            Type = "stamp",
            X = 10,
            Y = 10,
            W = 30,
            H = 18,
            Rotation = 0,
            ZIndex = 20,
            CountryCode = country
        };

        var chapter = await LoadChapterAsync();
        Assert.Equal(2, chapter.SchemaVersion);
        var doc = JournalDocumentJson.TryDeserialize(chapter.DocumentJson)!;
        Assert.Equal(2, doc.Version);

        doc.Pages[0].Elements.Add(StampFor("stamp-it", "IT"));
        var locked = await SaveAsync(chapter, doc);
        Assert.Equal(HttpStatusCode.BadRequest, locked.StatusCode);

        doc.Pages[0].Elements.RemoveAll(e => e.Id == "stamp-it" || e.Type == "stamp");
        doc.Pages[0].Elements.Add(StampFor("stamp-at", "AT"));
        var accepted = await SaveAsync(chapter, doc);
        Assert.Equal(HttpStatusCode.OK, accepted.StatusCode);
        chapter = (await accepted.Content.ReadFromJsonAsync<JournalChapterDto>(JsonOptions))!;
        Assert.Equal(2, chapter.SchemaVersion);

        clock.CurrentUtc = new DateTimeOffset(2026, 7, 4, 10, 0, 0, TimeSpan.Zero);
        doc = JournalDocumentJson.TryDeserialize(chapter.DocumentJson)!;
        doc.Pages[0].Elements.Add(StampFor("stamp-it", "IT"));
        Assert.Equal(HttpStatusCode.OK, (await SaveAsync(chapter, doc)).StatusCode);

        clock.CurrentUtc = new DateTimeOffset(2026, 7, 1, 10, 0, 0, TimeSpan.Zero);
        chapter = await LoadChapterAsync();
        doc = JournalDocumentJson.TryDeserialize(chapter.DocumentJson)!;
        Assert.Contains(doc.Pages.SelectMany(p => p.Elements), e => e.Id == "stamp-it");
        doc.Pages.SelectMany(p => p.Elements).First(e => e.Type == "note").Text = "edited while Italy is locked";
        Assert.Equal(HttpStatusCode.OK, (await SaveAsync(chapter, doc)).StatusCode);
    }

    [Fact]
    public async Task ChapterSave_AcceptsTheUndoOfADeletedDayPageWithStampAndPhoto()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, _) = CreateApp(baseFactory, new DateTimeOffset(2026, 7, 2, 10, 0, 0, TimeSpan.Zero));
        using var _app = app;
        var client = CreateCookieClient(app);
        await RegisterAsync(client, "undo@scrapbook.test", "Undoer", TestSetup.Token);

        var trip = await CreateTripAsync(client, "Danube Week", new DateOnly(2026, 7, 1), new DateOnly(2026, 7, 3));
        var stop = (await CreateStopAsync(client, trip.Id, trip.Days[0].Id, "Vienna", 48.2082, 16.3738)).Stop;
        var photo = await UploadFileAsync(client, trip.Id, AttachmentOwnerType.Stop, stop.Id, AttachmentKind.Image, "Ring", "ring.png", "image/png", MinimalPngBytes);
        var day1Key = trip.Days[0].Id.ToString();

        async Task<JournalChapterDto> LoadChapterAsync()
        {
            var journal = (await (await client.GetAsync("/api/atlas/journal")).Content.ReadFromJsonAsync<JournalResponseDto>(JsonOptions))!;
            return Assert.Single(journal.Trips).ActiveChapter!;
        }

        async Task<HttpResponseMessage> SaveAsync(JournalChapterDto chapter, JournalDocument doc) =>
            await client.PutAsJsonAsync(
                $"/api/trips/{trip.Id}/journal/chapter",
                new SaveJournalChapterRequest(chapter.Id, chapter.Revision, JournalDocumentJson.Serialize(doc)));

        var chapter = await LoadChapterAsync();
        var withDay = JournalDocumentJson.TryDeserialize(chapter.DocumentJson)!;
        var dayPage = withDay.Pages.Single(p => p.DayId == day1Key);
        var stamp = withDay.Pages.SelectMany(p => p.Elements).Single(e => e.Type == "stamp");
        withDay.Pages.ForEach(p => p.Elements.Remove(stamp));
        dayPage.Elements.Add(stamp);
        dayPage.Elements.Add(new JournalElementDoc { Id = "ring-photo", Type = "photo", X = 12, Y = 60, W = 30, H = 22, ZIndex = 40, AttachmentId = photo.Id.ToString(), Frame = "taped" });
        var saved = await SaveAsync(chapter, withDay);
        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        chapter = (await saved.Content.ReadFromJsonAsync<JournalChapterDto>(JsonOptions))!;
        withDay = JournalDocumentJson.TryDeserialize(chapter.DocumentJson)!;

        var deleted = JournalDocumentJson.TryDeserialize(chapter.DocumentJson)!;
        deleted.Pages.RemoveAll(p => p.DayId == day1Key);
        deleted.RemovedDayKeys.Add(day1Key);
        var afterDelete = await SaveAsync(chapter, deleted);
        Assert.Equal(HttpStatusCode.OK, afterDelete.StatusCode);
        chapter = (await afterDelete.Content.ReadFromJsonAsync<JournalChapterDto>(JsonOptions))!;

        var undone = await SaveAsync(chapter, withDay);
        Assert.True(undone.IsSuccessStatusCode, $"undo of the delete was rejected: {(int)undone.StatusCode} {await undone.Content.ReadAsStringAsync()}");
        var restored = JournalDocumentJson.TryDeserialize((await undone.Content.ReadFromJsonAsync<JournalChapterDto>(JsonOptions))!.DocumentJson)!;
        Assert.Contains(restored.Pages.Single(p => p.DayId == day1Key).Elements, e => e.Id == "ring-photo");
    }

    [Fact]
    public async Task ChapterSave_AcceptsTheUndoOfADeletedDayPageWhoseStampCountryLockedAgain()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, clock) = CreateApp(baseFactory, new DateTimeOffset(2026, 7, 2, 10, 0, 0, TimeSpan.Zero));
        using var _app = app;
        var client = CreateCookieClient(app);
        await RegisterAsync(client, "undo-locked@scrapbook.test", "Undoer", TestSetup.Token);

        var trip = await CreateTripAsync(client, "Danube Week", new DateOnly(2026, 7, 1), new DateOnly(2026, 7, 3));
        await CreateStopAsync(client, trip.Id, trip.Days[0].Id, "Vienna", 48.2082, 16.3738);
        var day1Key = trip.Days[0].Id.ToString();

        async Task<JournalChapterDto> LoadChapterAsync()
        {
            var journal = (await (await client.GetAsync("/api/atlas/journal")).Content.ReadFromJsonAsync<JournalResponseDto>(JsonOptions))!;
            return Assert.Single(journal.Trips).ActiveChapter!;
        }

        async Task<HttpResponseMessage> SaveAsync(JournalChapterDto chapter, JournalDocument doc) =>
            await client.PutAsJsonAsync(
                $"/api/trips/{trip.Id}/journal/chapter",
                new SaveJournalChapterRequest(chapter.Id, chapter.Revision, JournalDocumentJson.Serialize(doc)));

        var chapter = await LoadChapterAsync();
        var withStamp = JournalDocumentJson.TryDeserialize(chapter.DocumentJson)!;
        var stamp = withStamp.Pages.SelectMany(p => p.Elements).Single(e => e.Type == "stamp");
        withStamp.Pages.ForEach(p => p.Elements.Remove(stamp));
        withStamp.Pages.Single(p => p.DayId == day1Key).Elements.Add(stamp);
        var saved = await SaveAsync(chapter, withStamp);
        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        chapter = (await saved.Content.ReadFromJsonAsync<JournalChapterDto>(JsonOptions))!;
        withStamp = JournalDocumentJson.TryDeserialize(chapter.DocumentJson)!;

        clock.CurrentUtc = new DateTimeOffset(2026, 6, 30, 10, 0, 0, TimeSpan.Zero);
        chapter = await LoadChapterAsync();
        var deleted = JournalDocumentJson.TryDeserialize(chapter.DocumentJson)!;
        deleted.Pages.RemoveAll(p => p.DayId == day1Key);
        deleted.RemovedDayKeys.Add(day1Key);
        var afterDelete = await SaveAsync(chapter, deleted);
        Assert.Equal(HttpStatusCode.OK, afterDelete.StatusCode);
        chapter = (await afterDelete.Content.ReadFromJsonAsync<JournalChapterDto>(JsonOptions))!;

        var undone = await SaveAsync(chapter, withStamp);
        Assert.True(undone.IsSuccessStatusCode, $"undo of the delete was rejected: {(int)undone.StatusCode} {await undone.Content.ReadAsStringAsync()}");
    }

    [Fact]
    public async Task ChapterSave_AcceptsTheUndoOfADeletedDayPageWhoseStampIsLegacyWithoutCountry()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, clock) = CreateApp(baseFactory, new DateTimeOffset(2026, 7, 2, 10, 0, 0, TimeSpan.Zero));
        using var _app = app;
        var book = await DeleteStampPageWhileLockedAsync(app, clock, "undo-legacy@scrapbook.test", legacyStamp: true);

        var undone = await book.Save(book.Deleted, book.Undo);

        Assert.True(undone.IsSuccessStatusCode, $"undo of the delete was rejected: {(int)undone.StatusCode} {await undone.Content.ReadAsStringAsync()}");
    }

    [Fact]
    public async Task ChapterSave_StillRejectsANewStampIdForALockedCountry_AfterAStampWasRetired()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, clock) = CreateApp(baseFactory, new DateTimeOffset(2026, 7, 2, 10, 0, 0, TimeSpan.Zero));
        using var _app = app;
        var book = await DeleteStampPageWhileLockedAsync(app, clock, "undo-newid@scrapbook.test", legacyStamp: false);
        var doc = JournalDocumentJson.TryDeserialize(book.Deleted.DocumentJson)!;
        doc.Pages[0].Elements.Add(new JournalElementDoc { Id = "brand-new-stamp", Type = "stamp", X = 10, Y = 10, W = 30, H = 18, ZIndex = 50, CountryCode = "AT" });

        var response = await book.Save(book.Deleted, doc);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task ChapterSave_StillRejectsARetiredStampIdSubmittedWithAnotherCountry()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, clock) = CreateApp(baseFactory, new DateTimeOffset(2026, 7, 2, 10, 0, 0, TimeSpan.Zero));
        using var _app = app;
        var book = await DeleteStampPageWhileLockedAsync(app, clock, "undo-other@scrapbook.test", legacyStamp: false);
        book.Undo.Pages.SelectMany(p => p.Elements).Single(e => e.Type == "stamp").CountryCode = "IT";

        var response = await book.Save(book.Deleted, book.Undo);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task ChapterSave_IgnoresRetiredStampsSentByTheClient()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, clock) = CreateApp(baseFactory, new DateTimeOffset(2026, 7, 2, 10, 0, 0, TimeSpan.Zero));
        using var _app = app;
        var book = await DeleteStampPageWhileLockedAsync(app, clock, "undo-forged@scrapbook.test", legacyStamp: false);
        var doc = JournalDocumentJson.TryDeserialize(book.Deleted.DocumentJson)!;
        doc.Pages[0].Elements.Add(new JournalElementDoc { Id = "forged-stamp", Type = "stamp", X = 10, Y = 10, W = 30, H = 18, ZIndex = 50, CountryCode = "IT" });
        var forged = JournalDocumentJson.Serialize(doc).Replace("\"pages\"", "\"retiredStamps\":[{\"id\":\"forged-stamp\",\"countryCode\":\"IT\"}],\"pages\"");

        var rejected = await book.Save(book.Deleted, JournalDocumentJson.TryDeserialize(forged)!);
        Assert.Equal(HttpStatusCode.BadRequest, rejected.StatusCode);

        var undone = await book.Save(book.Deleted, book.Undo);
        Assert.True(undone.IsSuccessStatusCode);
        var stored = JournalDocumentJson.TryDeserialize((await undone.Content.ReadFromJsonAsync<JournalChapterDto>(JsonOptions))!.DocumentJson)!;
        Assert.Null(stored.RetiredStamps);
    }

    [Fact]
    public async Task JournalRead_ReturnsStoredV1ChapterAsSchemaV2()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, _) = CreateApp(baseFactory, new DateTimeOffset(2026, 7, 1, 10, 0, 0, TimeSpan.Zero));
        using var _app = app;
        var client = CreateCookieClient(app);
        var me = await RegisterAsync(client, "legacy@scrapbook.test", "Legacy", TestSetup.Token);
        var trip = await CreateTripAsync(client, "Old Book", new DateOnly(2026, 7, 1), new DateOnly(2026, 7, 3));

        var generatedKeys = string.Join(",", trip.Days.Select(d => $"\"{d.Id}\"").Prepend("\"intro\""));
        var v1Json = "{\"version\":1,\"generatedDayKeys\":[" + generatedKeys + "],\"pages\":["
            + "{\"id\":\"p-1\",\"elements\":[]},"
            + $"{{\"id\":\"p-2\",\"dayId\":\"{trip.Days[0].Id}\",\"dayNumber\":1,\"elements\":[]}}]}}";

        var chapterId = Guid.NewGuid();
        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            db.JournalChapters.Add(new Wegmarkerl.Entities.JournalChapter
            {
                Id = chapterId,
                TripId = trip.Id,
                OwnerUserId = me.Id,
                SchemaVersion = 1,
                DocumentJson = v1Json,
                Revision = 1,
                UpdatedByUserId = me.Id,
                CreatedAt = DateTimeOffset.UtcNow,
                UpdatedAt = DateTimeOffset.UtcNow
            });
            await db.SaveChangesAsync();
        }

        var journal = (await (await client.GetAsync("/api/atlas/journal")).Content.ReadFromJsonAsync<JournalResponseDto>(JsonOptions))!;
        var chapter = Assert.Single(journal.Trips).ActiveChapter!;

        Assert.Equal(chapterId, chapter.Id);
        Assert.Equal(1, chapter.Revision);
        Assert.Equal(2, chapter.SchemaVersion);
        using var json = JsonDocument.Parse(chapter.DocumentJson);
        Assert.Equal(2, json.RootElement.GetProperty("version").GetInt32());
        Assert.Equal("autopilot", json.RootElement.GetProperty("fillMode").GetString());
        var pages = json.RootElement.GetProperty("pages").EnumerateArray().ToList();
        Assert.Equal(2, pages.Count);
        Assert.All(pages, p => Assert.Equal("user", p.GetProperty("arrangedBy").GetString()));
        Assert.Equal(["opener", "day"], pages.Select(p => p.GetProperty("kind").GetString()));
    }

    [Fact]
    public async Task SavingAChapterWithNullPages_IsRejectedAsInvalid()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var alice = factory.CreateCookieClient();
        await RegisterAsync(alice, "alice-null@finalfix.test", "Alice");
        var trip = await CreatePastTripAsync(alice, "Null pages");
        var chapter = await ActiveChapterAsync(alice, trip.Id);

        var response = await alice.PutAsJsonAsync($"/api/trips/{trip.Id}/journal/chapter",
            new { chapterId = chapter.Id, expectedRevision = chapter.Revision, documentJson = """{"version":2,"pages":null}""" });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }
}
