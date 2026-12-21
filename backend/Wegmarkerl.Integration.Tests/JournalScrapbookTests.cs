using System.IO.Compression;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.DataAccess.Persistence;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Xunit;

namespace Wegmarkerl.Integration.Tests;

public sealed class JournalScrapbookTests
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() }
    };

    private static readonly byte[] MinimalPngBytes = Convert.FromBase64String(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=");

    private static readonly byte[] MinimalPdfBytes = Encoding.ASCII.GetBytes("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF");

    private sealed class MutableTimeProvider(DateTimeOffset initialUtc, TimeZoneInfo? localZone = null) : TimeProvider
    {
        public DateTimeOffset CurrentUtc { get; set; } = initialUtc;
        public override DateTimeOffset GetUtcNow() => CurrentUtc;
        public override TimeZoneInfo LocalTimeZone => localZone ?? TimeZoneInfo.Utc;
    }

    private static (WebApplicationFactory<Program> App, MutableTimeProvider Clock) CreateApp(
        WegmarkerlWebApplicationFactory baseFactory,
        DateTimeOffset initialUtc,
        TimeZoneInfo? localZone = null)
    {
        var clock = new MutableTimeProvider(initialUtc, localZone);
        var app = baseFactory.WithWebHostBuilder(builder =>
        {
            builder.ConfigureServices(services =>
            {
                services.RemoveAll<TimeProvider>();
                services.AddSingleton<TimeProvider>(clock);
            });
        });
        return (app, clock);
    }

    private static HttpClient CreateCookieClient(WebApplicationFactory<Program> app) =>
        app.CreateClient(new WebApplicationFactoryClientOptions
        {
            AllowAutoRedirect = false,
            HandleCookies = true
        });

    private static async Task<UserMeDto> RegisterAndAttachCsrfAsync(
        HttpClient client,
        string email,
        string displayName,
        string? setupToken = null)
    {
        var resp = await client.PostAsJsonAsync(
            "/api/auth/register",
            new RegisterRequest(email, displayName, "VeryStrongPass!1", SetupToken: setupToken ?? TestSetup.Token));
        Assert.Equal(HttpStatusCode.Created, resp.StatusCode);
        var me = (await resp.Content.ReadFromJsonAsync<UserMeDto>(JsonOptions))!;
        client.DefaultRequestHeaders.Remove("X-CSRF-Token");
        client.DefaultRequestHeaders.Add("X-CSRF-Token", me.CsrfToken);
        return me;
    }

    private static async Task<TripDetailDto> CreateTripAsync(
        HttpClient client,
        string title,
        DateOnly? start,
        DateOnly? end,
        bool createDefaultJourneys = false)
    {
        var resp = await client.PostAsJsonAsync(
            "/api/trips",
            new CreateTripRequest(title, null, start, end, createDefaultJourneys));
        Assert.Equal(HttpStatusCode.Created, resp.StatusCode);
        return (await resp.Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions))!;
    }

    private static async Task<StopMutationResponse> CreateStopAsync(
        HttpClient client,
        Guid tripId,
        Guid dayId,
        string title,
        double? lat,
        double? lon,
        string? notes = null,
        bool isPrivateNotes = false,
        string? bookingRef = null)
    {
        var resp = await client.PostAsJsonAsync(
            $"/api/trips/{tripId}/days/{dayId}/stops",
            new CreateStopRequest(title, null, null, null, null, lat, lon, null, null, bookingRef, null, notes, isPrivateNotes));
        Assert.Equal(HttpStatusCode.Created, resp.StatusCode);
        return (await resp.Content.ReadFromJsonAsync<StopMutationResponse>(JsonOptions))!;
    }

    private static async Task<AttachmentDto> UploadFileAsync(
        HttpClient client,
        Guid tripId,
        AttachmentOwnerType ownerType,
        Guid ownerId,
        AttachmentKind kind,
        string label,
        string fileName,
        string contentType,
        byte[] content)
    {
        using var form = new MultipartFormDataContent();
        form.Add(new StringContent(ownerType.ToString()), "ownerType");
        form.Add(new StringContent(ownerId.ToString()), "ownerId");
        form.Add(new StringContent(kind.ToString()), "kind");
        form.Add(new StringContent(label), "label");
        var fileContent = new ByteArrayContent(content);
        fileContent.Headers.ContentType = new MediaTypeHeaderValue(contentType);
        form.Add(fileContent, "file", fileName);

        var resp = await client.PostAsync($"/api/trips/{tripId}/attachments", form);
        Assert.Equal(HttpStatusCode.Created, resp.StatusCode);
        return (await resp.Content.ReadFromJsonAsync<AttachmentDto>(JsonOptions))!;
    }

    private static async Task<TripDetailDto> ImportTripZipAsync(HttpClient client, byte[] zipBytes)
    {
        using var form = new MultipartFormDataContent();
        var fileContent = new ByteArrayContent(zipBytes);
        fileContent.Headers.ContentType = new MediaTypeHeaderValue("application/zip");
        form.Add(fileContent, "file", "trip-export.zip");

        var resp = await client.PostAsync("/api/trips/import", form);
        Assert.Equal(HttpStatusCode.Created, resp.StatusCode);
        return (await resp.Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions))!;
    }

    [Fact]
    public async Task AdventCalendarUnlock_StaggersMultiCountryTripByStopDate()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        // Day 1 of the trip: 2026-07-01
        var (app, clock) = CreateApp(baseFactory, new DateTimeOffset(2026, 7, 1, 10, 0, 0, TimeSpan.Zero));
        using var _app = app;
        var client = CreateCookieClient(app);
        await RegisterAndAttachCsrfAsync(client, "advent@scrapbook.test", "Advent", TestSetup.Token);

        // 4-day trip: Day 1 (Jul 1) in Austria, Day 4 (Jul 4) in Italy.
        var trip = await CreateTripAsync(client, "Alps to Venice", new DateOnly(2026, 7, 1), new DateOnly(2026, 7, 4));
        Assert.Equal(4, trip.Days.Count);

        await CreateStopAsync(client, trip.Id, trip.Days[0].Id, "Vienna", 48.2082, 16.3738); // AT on Jul 1
        await CreateStopAsync(client, trip.Id, trip.Days[3].Id, "Venice", 45.4408, 12.3155); // IT on Jul 4

        var day1Atlas = (await (await client.GetAsync("/api/atlas")).Content.ReadFromJsonAsync<AtlasResponseDto>(JsonOptions))!;
        Assert.Equal(1, day1Atlas.UnderFoilCount);
        Assert.Equal(1, day1Atlas.PlannedCount);

        var at = day1Atlas.Countries.Single(c => c.Code == "AT");
        Assert.Equal(AtlasCountryState.UnderFoil, at.State);
        Assert.Null(at.AvailableOn);

        var it = day1Atlas.Countries.Single(c => c.Code == "IT");
        Assert.Equal(AtlasCountryState.Planned, it.State);
        Assert.Equal(new DateOnly(2026, 7, 4), it.AvailableOn);

        // Route on Day 1 only includes unlocked Vienna stop, not Day 4 Venice.
        var routeDay1 = Assert.Single(day1Atlas.Routes);
        Assert.Equal("AT", Assert.Single(routeDay1.Stops).CountryCode);

        // Advance clock to Day 4 (2026-07-04): Italy unlocks!
        clock.CurrentUtc = new DateTimeOffset(2026, 7, 4, 10, 0, 0, TimeSpan.Zero);
        var day4Atlas = (await (await client.GetAsync("/api/atlas")).Content.ReadFromJsonAsync<AtlasResponseDto>(JsonOptions))!;
        Assert.Equal(2, day4Atlas.UnderFoilCount);
        Assert.Equal(0, day4Atlas.PlannedCount);
        Assert.Equal(AtlasCountryState.UnderFoil, day4Atlas.Countries.Single(c => c.Code == "IT").State);
        Assert.Equal(["AT", "IT"], Assert.Single(day4Atlas.Routes).Stops.Select(s => s.CountryCode).ToArray());
    }

    [Fact]
    public async Task ActiveTripJournal_AutoFillsIdempotently_PreservesDeletions_AndAppendsNewDays()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        // Start on Day 1 (2026-07-01)
        var (app, clock) = CreateApp(baseFactory, new DateTimeOffset(2026, 7, 1, 10, 0, 0, TimeSpan.Zero));
        using var _app = app;
        var client = CreateCookieClient(app);
        await RegisterAndAttachCsrfAsync(client, "autofill@scrapbook.test", "Writer", TestSetup.Token);

        var trip = await CreateTripAsync(client, "Danube Week", new DateOnly(2026, 7, 1), new DateOnly(2026, 7, 3));
        await CreateStopAsync(client, trip.Id, trip.Days[0].Id, "Vienna", 48.2082, 16.3738);
        await CreateStopAsync(client, trip.Id, trip.Days[1].Id, "Bratislava", 48.1486, 17.1077);
        await CreateStopAsync(client, trip.Id, trip.Days[2].Id, "Budapest", 47.4979, 19.0402);

        // Day 1 fetch: every trip day is listed (only Day 1 has arrived), with the plan's stops, and the book holds a draft page per day.
        var journalDay1 = (await (await client.GetAsync("/api/atlas/journal")).Content.ReadFromJsonAsync<JournalResponseDto>(JsonOptions))!;
        var jt1 = Assert.Single(journalDay1.Trips);
        Assert.True(jt1.IsActive);
        Assert.Equal(1, jt1.CurrentDayNumber);
        Assert.Equal(trip.Days.Select(d => d.Id), jt1.Days!.Select(d => d.DayId));
        Assert.Equal([false, true, true], jt1.Days!.Select(d => d.IsUpcoming));
        Assert.Equal(["Vienna", "Bratislava", "Budapest"], jt1.Stops.Select(st => st.Title));
        Assert.NotNull(jt1.ActiveChapter);

        var doc1 = JournalDocumentJson.TryDeserialize(jt1.ActiveChapter!.DocumentJson)!;
        Assert.Equal(4, doc1.Pages.Count);
        Assert.Equal(JournalPageKinds.Opener, doc1.Pages[0].Kind);
        Assert.Contains("intro", doc1.GeneratedDayKeys);
        Assert.All(trip.Days, d => Assert.Contains(d.Id.ToString(), doc1.GeneratedDayKeys));
        var stamp = Assert.Single(doc1.Pages[0].Elements, e => e.Type == "stamp");
        Assert.Equal("AT", stamp.CountryCode);

        // User deletes the stamp element and edits the note, then saves. Arranging a page marks it as the user's.
        doc1.Pages[0].Elements.RemoveAll(e => e.Type == "stamp");
        doc1.Pages[0].ArrangedBy = JournalArrangedBy.User;
        doc1.Pages.SelectMany(p => p.Elements).First(e => e.Type == "note").Text = "Day 1 coffee by the canal";
        var saveResp = await client.PutAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/chapter",
            new SaveJournalChapterRequest(jt1.ActiveChapter.Id, jt1.ActiveChapter.Revision, JournalDocumentJson.Serialize(doc1)));
        Assert.Equal(HttpStatusCode.OK, saveResp.StatusCode);
        var savedChapter = (await saveResp.Content.ReadFromJsonAsync<JournalChapterDto>(JsonOptions))!;
        Assert.Equal(2, savedChapter.Revision);

        // Reload on Day 1: stamp must NOT be re-added!
        var reloadDay1 = (await (await client.GetAsync("/api/atlas/journal")).Content.ReadFromJsonAsync<JournalResponseDto>(JsonOptions))!;
        var docReload1 = JournalDocumentJson.TryDeserialize(reloadDay1.Trips[0].ActiveChapter!.DocumentJson)!;
        Assert.DoesNotContain(docReload1.Pages.SelectMany(p => p.Elements), e => e.Type == "stamp");
        Assert.Equal("Day 1 coffee by the canal", JournalAutoFillRules.ExtractPrimaryNoteText(docReload1));

        // Advance clock to Day 2 (2026-07-02): no page is added or duplicated; Day 1 deletion still preserved.
        clock.CurrentUtc = new DateTimeOffset(2026, 7, 2, 10, 0, 0, TimeSpan.Zero);
        var journalDay2 = (await (await client.GetAsync("/api/atlas/journal")).Content.ReadFromJsonAsync<JournalResponseDto>(JsonOptions))!;
        var jt2 = Assert.Single(journalDay2.Trips);
        Assert.Equal(2, jt2.CurrentDayNumber);
        Assert.Equal([false, false, true], jt2.Days!.Select(d => d.IsUpcoming));
        Assert.Equal(["Vienna", "Bratislava", "Budapest"], jt2.Stops.Select(s => s.Title).ToArray());

        var doc2 = JournalDocumentJson.TryDeserialize(jt2.ActiveChapter!.DocumentJson)!;
        Assert.Equal(4, doc2.Pages.Count);
        Assert.Equal(trip.Days.Select(d => d.Id.ToString()), doc2.Pages.Skip(1).Select(p => p.DayId));
        Assert.DoesNotContain(doc2.Pages.SelectMany(p => p.Elements), e => e.Type == "stamp");
    }

    [Fact]
    public async Task AutoFilledTickets_NeverCarryBookingRefs_FromLegsOrTicketAttachments()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, _) = CreateApp(baseFactory, new DateTimeOffset(2026, 7, 1, 10, 0, 0, TimeSpan.Zero));
        using var _app = app;
        var client = CreateCookieClient(app);
        await RegisterAndAttachCsrfAsync(client, "tickets@scrapbook.test", "Traveller", TestSetup.Token);

        var trip = await CreateTripAsync(client, "Rail Week", new DateOnly(2026, 7, 1), new DateOnly(2026, 7, 3));
        var from = (await CreateStopAsync(client, trip.Id, trip.Days[0].Id, "Wien", 48.2082, 16.3738)).Stop;
        var to = (await CreateStopAsync(client, trip.Id, trip.Days[0].Id, "Salzburg", 47.8095, 13.055)).Stop;

        var legId = Guid.NewGuid();
        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            db.TravelLegs.Add(new Wegmarkerl.Entities.TravelLeg
            {
                Id = legId,
                TripDayId = trip.Days[0].Id,
                FromStopId = from.Id,
                ToStopId = to.Id,
                Mode = TravelMode.Train,
                Carrier = "OeBB",
                LineOrFlightNumber = "RJ 563",
                BookingRef = "SECRET-LEG-REF"
            });
            db.Attachments.Add(new Wegmarkerl.Entities.Attachment
            {
                Id = Guid.NewGuid(),
                TripId = trip.Id,
                OwnerType = AttachmentOwnerType.Leg,
                OwnerId = legId,
                Kind = AttachmentKind.TicketPdf,
                Label = "Rail ticket",
                BookingCode = "SECRET-LEG-ATTACHMENT-CODE",
                CreatedAt = DateTimeOffset.UtcNow
            });
            db.Attachments.Add(new Wegmarkerl.Entities.Attachment
            {
                Id = Guid.NewGuid(),
                TripId = trip.Id,
                OwnerType = AttachmentOwnerType.Day,
                OwnerId = trip.Days[2].Id,
                Kind = AttachmentKind.TicketPdf,
                Label = "Return ticket",
                BookingCode = "SECRET-DAY-ATTACHMENT-CODE",
                CreatedAt = DateTimeOffset.UtcNow
            });
            await db.SaveChangesAsync();
        }

        var journal = (await (await client.GetAsync("/api/atlas/journal")).Content.ReadFromJsonAsync<JournalResponseDto>(JsonOptions))!;
        var chapter = Assert.Single(journal.Trips).ActiveChapter!;

        Assert.DoesNotContain("SECRET", chapter.DocumentJson);
        var doc = JournalDocumentJson.TryDeserialize(chapter.DocumentJson)!;
        var tickets = doc.Pages.SelectMany(p => p.Elements).Where(e => e.Type == "ticket").ToList();
        Assert.Equal(2, tickets.Count);
        Assert.Contains(tickets, t => t.LineNumber == "RJ 563" && t.OriginLabel == "Wien" && t.DestinationLabel == "Salzburg");
    }

    [Fact]
    public async Task ChapterSave_AcceptsNewStampsOnlyForUnlockedCountries_AndKeepsStoredStampsAndSchemaV2()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, clock) = CreateApp(baseFactory, new DateTimeOffset(2026, 7, 1, 10, 0, 0, TimeSpan.Zero));
        using var _app = app;
        var client = CreateCookieClient(app);
        await RegisterAndAttachCsrfAsync(client, "stamps@scrapbook.test", "Stamper", TestSetup.Token);

        var trip = await CreateTripAsync(client, "Alps to Venice", new DateOnly(2026, 7, 1), new DateOnly(2026, 7, 4));
        await CreateStopAsync(client, trip.Id, trip.Days[0].Id, "Vienna", 48.2082, 16.3738); // AT unlocked Jul 1
        await CreateStopAsync(client, trip.Id, trip.Days[3].Id, "Venice", 45.4408, 12.3155); // IT unlocked Jul 4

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
            Id = id, Type = "stamp", X = 10, Y = 10, W = 30, H = 18, Rotation = 0, ZIndex = 20, CountryCode = country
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

        // Rolling the clock back locks Italy again; the stored stamp must survive a re-save.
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
        await RegisterAndAttachCsrfAsync(client, "undo@scrapbook.test", "Undoer", TestSetup.Token);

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
        await RegisterAndAttachCsrfAsync(client, "undo-locked@scrapbook.test", "Undoer", TestSetup.Token);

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

        // The country locks again (clock rolled back); the stored stamp stays valid while it is on the page.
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

    private sealed record DeletedStampBook(
        Func<JournalChapterDto, JournalDocument, Task<HttpResponseMessage>> Save,
        JournalChapterDto Deleted,
        JournalDocument Undo,
        string Day1Key);

    /// <summary>A day page that holds a stamp for AT is saved while AT is unlocked, then deleted and saved while AT is locked again.</summary>
    private static async Task<DeletedStampBook> DeleteStampPageWhileLockedAsync(
        WebApplicationFactory<Program> app, MutableTimeProvider clock, string email, bool legacyStamp)
    {
        var client = CreateCookieClient(app);
        var me = await RegisterAndAttachCsrfAsync(client, email, "Undoer", TestSetup.Token);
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
        var me = await RegisterAndAttachCsrfAsync(client, "legacy@scrapbook.test", "Legacy", TestSetup.Token);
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
    public async Task SharedJournalCollaboration_OptInConflictOptOutAndViewerForbidden()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, _) = CreateApp(baseFactory, new DateTimeOffset(2026, 8, 10, 12, 0, 0, TimeSpan.Zero));
        using var _app = app;

        var ownerClient = CreateCookieClient(app);
        var editorClient = CreateCookieClient(app);
        var viewerClient = CreateCookieClient(app);

        await RegisterAndAttachCsrfAsync(ownerClient, "owner@collab.test", "Owner", TestSetup.Token);
        var editor = await RegisterAndAttachCsrfAsync(editorClient, "editor@collab.test", "Editor");
        var viewer = await RegisterAndAttachCsrfAsync(viewerClient, "viewer@collab.test", "Viewer");

        var trip = await CreateTripAsync(ownerClient, "Shared Alps", new DateOnly(2026, 8, 1), new DateOnly(2026, 8, 3));
        await CreateStopAsync(ownerClient, trip.Id, trip.Days[0].Id, "Innsbruck", 47.2692, 11.4041);

        await TestMembers.AddViaInvitationAsync(ownerClient, editorClient, trip.Id, editor.Email, TripRole.Editor);
        await TestMembers.AddViaInvitationAsync(ownerClient, viewerClient, trip.Id, viewer.Email, TripRole.Viewer);

        // Owner initializes personal chapter and writes a note before enabling shared journal.
        var ownerJournal1 = (await (await ownerClient.GetAsync("/api/atlas/journal")).Content.ReadFromJsonAsync<JournalResponseDto>(JsonOptions))!;
        var ownerPersonal = ownerJournal1.Trips[0].ActiveChapter!;
        var ownerDoc = JournalDocumentJson.TryDeserialize(ownerPersonal.DocumentJson)!;
        ownerDoc.Pages.SelectMany(p => p.Elements).First(e => e.Type == "note").Text = "Owner initial memory";
        var saveOwnerPersonal = await ownerClient.PutAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/chapter",
            new SaveJournalChapterRequest(ownerPersonal.Id, ownerPersonal.Revision, JournalDocumentJson.Serialize(ownerDoc)));
        Assert.Equal(HttpStatusCode.OK, saveOwnerPersonal.StatusCode);

        // Owner enables SharedJournalEnabled -> promotes Owner's content into shared chapter.
        var enableResp = await ownerClient.PatchAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/settings",
            new UpdateJournalSettingsRequest(true));
        Assert.Equal(HttpStatusCode.OK, enableResp.StatusCode);
        var enabledState = (await enableResp.Content.ReadFromJsonAsync<JournalChapterStateDto>(JsonOptions))!;
        Assert.True(enabledState.SharedJournalEnabled);
        Assert.True(enabledState.ActiveChapter.IsShared);
        Assert.Contains("Owner initial memory", enabledState.ActiveChapter.DocumentJson);

        // Viewer cannot opt into shared journal (403) and cannot edit the shared chapter (403).
        var viewerOptIn = await viewerClient.PutAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/membership",
            new UpdateJournalMembershipRequest(true));
        Assert.Equal(HttpStatusCode.Forbidden, viewerOptIn.StatusCode);

        var viewerEditShared = await viewerClient.PutAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/chapter",
            new SaveJournalChapterRequest(enabledState.ActiveChapter.Id, enabledState.ActiveChapter.Revision, enabledState.ActiveChapter.DocumentJson));
        Assert.Equal(HttpStatusCode.Forbidden, viewerEditShared.StatusCode);

        // Editor opts into shared journal and co-edits.
        var editorOptInResp = await editorClient.PutAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/membership",
            new UpdateJournalMembershipRequest(true));
        Assert.Equal(HttpStatusCode.OK, editorOptInResp.StatusCode);
        var editorSharedState = (await editorOptInResp.Content.ReadFromJsonAsync<JournalChapterStateDto>(JsonOptions))!;
        Assert.Equal(enabledState.ActiveChapter.Id, editorSharedState.ActiveChapter.Id);
        Assert.True(editorSharedState.ActiveChapter.IsShared);
        Assert.True(editorSharedState.ActiveChapter.CanEdit);

        var sharedDoc = JournalDocumentJson.TryDeserialize(editorSharedState.ActiveChapter.DocumentJson)!;
        sharedDoc.Pages.SelectMany(p => p.Elements).First(e => e.Type == "note").Text = "Co-edited by Editor";
        var editorSaveResp = await editorClient.PutAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/chapter",
            new SaveJournalChapterRequest(editorSharedState.ActiveChapter.Id, editorSharedState.ActiveChapter.Revision, JournalDocumentJson.Serialize(sharedDoc)));
        Assert.Equal(HttpStatusCode.OK, editorSaveResp.StatusCode);
        var afterEditorSave = (await editorSaveResp.Content.ReadFromJsonAsync<JournalChapterDto>(JsonOptions))!;
        Assert.Equal(editorSharedState.ActiveChapter.Revision + 1, afterEditorSave.Revision);

        // Owner tries to save with stale revision -> 409 Conflict returning latest chapter!
        var staleSaveResp = await ownerClient.PutAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/chapter",
            new SaveJournalChapterRequest(enabledState.ActiveChapter.Id, enabledState.ActiveChapter.Revision, enabledState.ActiveChapter.DocumentJson));
        Assert.Equal(HttpStatusCode.Conflict, staleSaveResp.StatusCode);
        var conflict = (await staleSaveResp.Content.ReadFromJsonAsync<JournalConflictResponseDto>(JsonOptions))!;
        Assert.Equal(afterEditorSave.Revision, conflict.LatestChapter.Revision);
        Assert.Contains("Co-edited by Editor", conflict.LatestChapter.DocumentJson);

        // Editor opts out -> gets independent personal chapter without affecting shared chapter.
        var optOutResp = await editorClient.PutAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/membership",
            new UpdateJournalMembershipRequest(false));
        Assert.Equal(HttpStatusCode.OK, optOutResp.StatusCode);
        var personalState = (await optOutResp.Content.ReadFromJsonAsync<JournalChapterStateDto>(JsonOptions))!;
        Assert.False(personalState.ActiveChapter.IsShared);
        Assert.NotEqual(enabledState.ActiveChapter.Id, personalState.ActiveChapter.Id);

        var personalDoc = JournalDocumentJson.TryDeserialize(personalState.ActiveChapter.DocumentJson)!;
        personalDoc.Pages.SelectMany(p => p.Elements).First(e => e.Type == "note").Text = "Editor private scrapbook";
        var savePersonalResp = await editorClient.PutAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/chapter",
            new SaveJournalChapterRequest(personalState.ActiveChapter.Id, personalState.ActiveChapter.Revision, JournalDocumentJson.Serialize(personalDoc)));
        Assert.Equal(HttpStatusCode.OK, savePersonalResp.StatusCode);

        // Shared chapter still holds "Co-edited by Editor" and not Editor's private note.
        var ownerReload = (await (await ownerClient.GetAsync("/api/atlas/journal")).Content.ReadFromJsonAsync<JournalResponseDto>(JsonOptions))!;
        Assert.Contains("Co-edited by Editor", ownerReload.Trips[0].ActiveChapter!.DocumentJson);
        Assert.DoesNotContain("Editor private scrapbook", ownerReload.Trips[0].ActiveChapter!.DocumentJson);
    }

    [Fact]
    public async Task PublicJournalShareLinks_EnforceScopingRevocationMemberRemovalAndDemotion()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        // Active 3-day trip: today is Day 1 (2026-09-01), Day 3 is in the future (2026-09-03).
        var (app, _) = CreateApp(baseFactory, new DateTimeOffset(2026, 9, 1, 12, 0, 0, TimeSpan.Zero));
        using var _app = app;

        var ownerClient = CreateCookieClient(app);
        var editorClient = CreateCookieClient(app);
        var editor2Client = CreateCookieClient(app);
        var viewerClient = CreateCookieClient(app);
        var anonClient = CreateCookieClient(app);

        await RegisterAndAttachCsrfAsync(ownerClient, "owner@jshare.test", "Alice Owner", TestSetup.Token);
        var editor = await RegisterAndAttachCsrfAsync(editorClient, "editor@jshare.test", "Bob Editor");
        var editor2 = await RegisterAndAttachCsrfAsync(editor2Client, "editor2@jshare.test", "Cara Editor");
        var viewer = await RegisterAndAttachCsrfAsync(viewerClient, "viewer@jshare.test", "Dave Viewer");

        var trip = await CreateTripAsync(ownerClient, "Baltic Rail", new DateOnly(2026, 9, 1), new DateOnly(2026, 9, 3));
        var day1 = trip.Days[0];
        var day3 = trip.Days[2];
        var stop1 = (await CreateStopAsync(
            ownerClient,
            trip.Id,
            day1.Id,
            "Tallinn Old Town",
            59.4370,
            24.7536,
            notes: "SUPER_PRIVATE_DOOR_CODE_777",
            isPrivateNotes: true,
            bookingRef: "SECRET-BOOKING-888")).Stop;
        var stop3 = (await CreateStopAsync(
            ownerClient,
            trip.Id,
            day3.Id,
            "Future Vilnius",
            54.6872,
            25.2797)).Stop;

        var day1Photo = await UploadFileAsync(ownerClient, trip.Id, AttachmentOwnerType.Stop, stop1.Id, AttachmentKind.Image, "Tallinn Photo", "tallinn.png", "image/png", MinimalPngBytes);
        // Two photos: a day with a ticket and a single photo gets the ticket layout, which has no photo slot.
        var day1SecondPhoto = await UploadFileAsync(ownerClient, trip.Id, AttachmentOwnerType.Stop, stop1.Id, AttachmentKind.Image, "Tallinn Harbour", "harbour.png", "image/png", MinimalPngBytes);
        var day3Photo = await UploadFileAsync(ownerClient, trip.Id, AttachmentOwnerType.Stop, stop3.Id, AttachmentKind.Image, "Future Photo", "vilnius.png", "image/png", MinimalPngBytes);
        var tripPhotoReferenced = await UploadFileAsync(ownerClient, trip.Id, AttachmentOwnerType.Trip, trip.Id, AttachmentKind.Image, "Referenced Cover", "cover.png", "image/png", MinimalPngBytes);
        var tripPhotoUnreferenced = await UploadFileAsync(ownerClient, trip.Id, AttachmentOwnerType.Trip, trip.Id, AttachmentKind.Image, "Unreferenced Extra", "extra.png", "image/png", MinimalPngBytes);
        var ticketPdf = await UploadFileAsync(ownerClient, trip.Id, AttachmentOwnerType.Stop, stop1.Id, AttachmentKind.TicketPdf, "Rail Ticket", "ticket.pdf", "application/pdf", MinimalPdfBytes);

        await TestMembers.AddViaInvitationAsync(ownerClient, editorClient, trip.Id, editor.Email, TripRole.Editor);
        await TestMembers.AddViaInvitationAsync(ownerClient, editor2Client, trip.Id, editor2.Email, TripRole.Editor);
        await TestMembers.AddViaInvitationAsync(ownerClient, viewerClient, trip.Id, viewer.Email, TripRole.Viewer);

        // 1. Owner creates a Journal share BEFORE any JournalChapter row exists in DB.
        var ownerJournalShareResp = await ownerClient.PostAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/shares",
            new CreateJournalShareRequest("Family Journal"));
        Assert.Equal(HttpStatusCode.Created, ownerJournalShareResp.StatusCode);
        var ownerJournalShare = (await ownerJournalShareResp.Content.ReadFromJsonAsync<ShareLinkDto>(JsonOptions))!;
        Assert.Equal(ShareScopeType.Journal, ownerJournalShare.ScopeType);
        Assert.True(ownerJournalShare.IncludeJournal);
        Assert.Null(ownerJournalShare.JournalChapterId);
        Assert.Equal("Alice Owner", ownerJournalShare.CreatedByDisplayName);

        // Anonymous GET renders in-memory auto-fill WITHOUT writing to DB, filters Day 3 out, and leaks zero private notes/tickets/emails.
        var anonOwnerResp = await anonClient.GetAsync($"/api/shares/{ownerJournalShare.Token}");
        Assert.Equal(HttpStatusCode.OK, anonOwnerResp.StatusCode);
        var anonOwnerRaw = await anonOwnerResp.Content.ReadAsStringAsync();
        Assert.DoesNotContain("SUPER_PRIVATE_DOOR_CODE_777", anonOwnerRaw, StringComparison.Ordinal);
        Assert.DoesNotContain("SECRET-BOOKING-888", anonOwnerRaw, StringComparison.Ordinal);
        Assert.DoesNotContain("Future Vilnius", anonOwnerRaw, StringComparison.Ordinal);
        Assert.DoesNotContain("owner@jshare.test", anonOwnerRaw, StringComparison.Ordinal);

        var anonOwnerDto = JsonSerializer.Deserialize<SharedTripDto>(anonOwnerRaw, JsonOptions)!;
        Assert.Empty(anonOwnerDto.Days);
        Assert.Empty(anonOwnerDto.Attachments);
        Assert.NotNull(anonOwnerDto.Journal);
        Assert.True(anonOwnerDto.Journal!.IsActive);
        Assert.Equal(1, anonOwnerDto.Journal.CurrentDayNumber);
        Assert.Single(anonOwnerDto.Journal.Stops);
        Assert.Equal("Tallinn Old Town", anonOwnerDto.Journal.Stops[0].Title);
        Assert.Contains(anonOwnerDto.Journal.Images, i => i.Id == day1Photo.Id);
        Assert.Contains(anonOwnerDto.Journal.Images, i => i.Id == day1SecondPhoto.Id);
        Assert.DoesNotContain(anonOwnerDto.Journal.Images, i => i.Id == day3Photo.Id);

        // Verify anonymous GET did NOT create any JournalChapter row in DB!
        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            Assert.Equal(0, await db.JournalChapters.CountAsync(c => c.TripId == trip.Id));
        }

        // Owner journal link serves what a shown page holds. A hidden image, a ticket and an image no shown page
        // references all answer 404, so a link never confirms they exist.
        Assert.Equal(HttpStatusCode.OK, (await anonClient.GetAsync($"/api/shares/{ownerJournalShare.Token}/attachments/{day1Photo.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await anonClient.GetAsync($"/api/shares/{ownerJournalShare.Token}/attachments/{tripPhotoUnreferenced.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await anonClient.GetAsync($"/api/shares/{ownerJournalShare.Token}/attachments/{day3Photo.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await anonClient.GetAsync($"/api/shares/{ownerJournalShare.Token}/attachments/{ticketPdf.Id}")).StatusCode);

        // 2. Viewer is forbidden from listing/creating/revoking journal shares.
        Assert.Equal(HttpStatusCode.Forbidden, (await viewerClient.GetAsync($"/api/trips/{trip.Id}/journal/shares")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await viewerClient.PostAsJsonAsync($"/api/trips/{trip.Id}/journal/shares", new CreateJournalShareRequest("Viewer Try"))).StatusCode);

        // 3. Owner enables SharedJournalEnabled -> Editor cannot share until opting out!
        Assert.Equal(HttpStatusCode.OK, (await ownerClient.PatchAsJsonAsync($"/api/trips/{trip.Id}/journal/settings", new UpdateJournalSettingsRequest(true))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await editorClient.PostAsJsonAsync($"/api/trips/{trip.Id}/journal/shares", new CreateJournalShareRequest("Before Opt Out"))).StatusCode);

        // Editor opts in -> still forbidden from creating a personal journal share.
        Assert.Equal(HttpStatusCode.OK, (await editorClient.PutAsJsonAsync($"/api/trips/{trip.Id}/journal/membership", new UpdateJournalMembershipRequest(true))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await editorClient.PostAsJsonAsync($"/api/trips/{trip.Id}/journal/shares", new CreateJournalShareRequest("While Opted In"))).StatusCode);

        // Editor opts out -> edits personal chapter with ONLY a photo element for tripPhotoReferenced (removing galleries and day photos).
        var editorPersonalState = (await (await editorClient.PutAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/membership",
            new UpdateJournalMembershipRequest(false))).Content.ReadFromJsonAsync<JournalChapterStateDto>(JsonOptions))!;
        var editorDoc = JournalDocumentJson.TryDeserialize(editorPersonalState.ActiveChapter.DocumentJson)!;
        foreach (var page in editorDoc.Pages)
        {
            page.Elements.RemoveAll(e => e.Type is "gallery" or "photo");
            page.ArrangedBy = JournalArrangedBy.User;
        }
        editorDoc.Pages[0].Elements.Add(new JournalElementDoc
        {
            Id = "pinned-photo-1",
            Type = "photo",
            X = 10,
            Y = 66,
            W = 35,
            H = 24,
            Rotation = 0,
            ZIndex = 5,
            AttachmentId = tripPhotoReferenced.Id.ToString(),
            Frame = "polaroid",
            Caption = "Bob's favorite"
        });
        Assert.Equal(HttpStatusCode.OK, (await editorClient.PutAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/chapter",
            new SaveJournalChapterRequest(editorPersonalState.ActiveChapter.Id, editorPersonalState.ActiveChapter.Revision, JournalDocumentJson.Serialize(editorDoc)))).StatusCode);

        // Editor creates personal journal share link.
        var editorShareResp = await editorClient.PostAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/shares",
            new CreateJournalShareRequest("Bob's Scrapbook"));
        Assert.Equal(HttpStatusCode.Created, editorShareResp.StatusCode);
        var editorShare = (await editorShareResp.Content.ReadFromJsonAsync<ShareLinkDto>(JsonOptions))!;
        Assert.Equal(editorPersonalState.ActiveChapter.Id, editorShare.JournalChapterId);
        Assert.Equal("Bob Editor", editorShare.CreatedByDisplayName);

        // Scoped-image enforcement on Editor's personal link:
        // Referenced photo -> 200; Unreferenced Day 1 photo (gallery removed!), unreferenced trip photo, future photo, ticket -> 404!
        var editorSharedDto = (await (await anonClient.GetAsync($"/api/shares/{editorShare.Token}")).Content.ReadFromJsonAsync<SharedTripDto>(JsonOptions))!;
        Assert.Single(editorSharedDto.Journal!.Images);
        Assert.Equal(tripPhotoReferenced.Id, editorSharedDto.Journal.Images[0].Id);

        Assert.Equal(HttpStatusCode.OK, (await anonClient.GetAsync($"/api/shares/{editorShare.Token}/attachments/{tripPhotoReferenced.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await anonClient.GetAsync($"/api/shares/{editorShare.Token}/attachments/{day1Photo.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await anonClient.GetAsync($"/api/shares/{editorShare.Token}/attachments/{tripPhotoUnreferenced.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await anonClient.GetAsync($"/api/shares/{editorShare.Token}/attachments/{day3Photo.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await anonClient.GetAsync($"/api/shares/{editorShare.Token}/attachments/{ticketPdf.Id}")).StatusCode);

        // Owner sees BOTH Owner's link and Editor's personal link in GET /api/trips/{id}/shares with CreatedByDisplayName!
        var allShares = (await (await ownerClient.GetAsync($"/api/trips/{trip.Id}/shares")).Content.ReadFromJsonAsync<List<ShareLinkDto>>(JsonOptions))!;
        Assert.Contains(allShares, s => s.Id == ownerJournalShare.Id && s.CreatedByDisplayName == "Alice Owner");
        Assert.Contains(allShares, s => s.Id == editorShare.Id && s.CreatedByDisplayName == "Bob Editor");

        // Editor cannot revoke Owner's link (403).
        Assert.Equal(HttpStatusCode.Forbidden, (await editorClient.DeleteAsync($"/api/trips/{trip.Id}/journal/shares/{ownerJournalShare.Id}")).StatusCode);

        // Owner revokes Editor's link -> immediately returns 404 (token cache poisoned).
        Assert.Equal(HttpStatusCode.NoContent, (await ownerClient.DeleteAsync($"/api/trips/{trip.Id}/shares/{editorShare.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await anonClient.GetAsync($"/api/shares/{editorShare.Token}")).StatusCode);

        // 4. Demoting Editor -> Viewer auto-revokes Editor's active personal journal share immediately!
        var editorShare2 = (await (await editorClient.PostAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/shares",
            new CreateJournalShareRequest("Bob's Second Link"))).Content.ReadFromJsonAsync<ShareLinkDto>(JsonOptions))!;
        Assert.Equal(HttpStatusCode.OK, (await anonClient.GetAsync($"/api/shares/{editorShare2.Token}")).StatusCode);

        var demoteResp = await ownerClient.PatchAsJsonAsync(
            $"/api/trips/{trip.Id}/members/{editor.Id}",
            new UpdateMemberRequest(TripRole.Viewer));
        Assert.Equal(HttpStatusCode.OK, demoteResp.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await anonClient.GetAsync($"/api/shares/{editorShare2.Token}")).StatusCode);

        // 5. Removing Editor2 auto-revokes Editor2's active personal journal share immediately!
        Assert.Equal(HttpStatusCode.OK, (await editor2Client.PutAsJsonAsync($"/api/trips/{trip.Id}/journal/membership", new UpdateJournalMembershipRequest(false))).StatusCode);
        var editor2Share = (await (await editor2Client.PostAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/shares",
            new CreateJournalShareRequest("Cara's Scrapbook"))).Content.ReadFromJsonAsync<ShareLinkDto>(JsonOptions))!;
        Assert.Equal(HttpStatusCode.OK, (await anonClient.GetAsync($"/api/shares/{editor2Share.Token}")).StatusCode);

        var removeResp = await ownerClient.DeleteAsync($"/api/trips/{trip.Id}/members/{editor2.Id}");
        Assert.Equal(HttpStatusCode.NoContent, removeResp.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await anonClient.GetAsync($"/api/shares/{editor2Share.Token}")).StatusCode);
    }

    [Fact]
    public async Task FullTripShare_IncludeJournalFlag_AndLegacyIsolation()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, _) = CreateApp(baseFactory, new DateTimeOffset(2026, 8, 20, 12, 0, 0, TimeSpan.Zero));
        using var _app = app;

        var ownerClient = CreateCookieClient(app);
        var anonClient = CreateCookieClient(app);
        await RegisterAndAttachCsrfAsync(ownerClient, "owner@fullshare.test", "Owner", TestSetup.Token);

        var trip = await CreateTripAsync(ownerClient, "Kyoto Autumn", new DateOnly(2026, 8, 1), new DateOnly(2026, 8, 3));
        var stop = (await CreateStopAsync(ownerClient, trip.Id, trip.Days[0].Id, "Fushimi Inari", 34.9671, 135.7727)).Stop;

        // Owner writes a scrapbook note in their journal chapter.
        var journal = (await (await ownerClient.GetAsync("/api/atlas/journal")).Content.ReadFromJsonAsync<JournalResponseDto>(JsonOptions))!;
        var ch = journal.Trips[0].ActiveChapter!;
        var doc = JournalDocumentJson.TryDeserialize(ch.DocumentJson)!;
        doc.Pages.SelectMany(p => p.Elements).First(e => e.Type == "note").Text = "RED_TORII_GATES_JOURNAL_TEXT";
        Assert.Equal(HttpStatusCode.OK, (await ownerClient.PutAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/chapter",
            new SaveJournalChapterRequest(ch.Id, ch.Revision, JournalDocumentJson.Serialize(doc)))).StatusCode);

        // Days / Stops scopes reject IncludeJournal = true (400).
        Assert.Equal(HttpStatusCode.BadRequest, (await ownerClient.PostAsJsonAsync(
            $"/api/trips/{trip.Id}/shares",
            new CreateShareLinkRequest("Bad Days", ShareScopeType.Days, [trip.Days[0].Id], null, IncludeJournal: true))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await ownerClient.PostAsJsonAsync(
            $"/api/trips/{trip.Id}/shares",
            new CreateShareLinkRequest("Bad Stops", ShareScopeType.Stops, null, [stop.Id], IncludeJournal: true))).StatusCode);

        // Legacy FullTrip share (IncludeJournal = false) NEVER exposes journal.
        var legacyShare = (await (await ownerClient.PostAsJsonAsync(
            $"/api/trips/{trip.Id}/shares",
            new CreateShareLinkRequest("Legacy Link", ShareScopeType.FullTrip))).Content.ReadFromJsonAsync<ShareLinkDto>(JsonOptions))!;
        Assert.False(legacyShare.IncludeJournal);

        var legacyRaw = await (await anonClient.GetAsync($"/api/shares/{legacyShare.Token}")).Content.ReadAsStringAsync();
        Assert.DoesNotContain("RED_TORII_GATES_JOURNAL_TEXT", legacyRaw, StringComparison.Ordinal);
        var legacyDto = JsonSerializer.Deserialize<SharedTripDto>(legacyRaw, JsonOptions)!;
        Assert.Null(legacyDto.Journal);

        // FullTrip + IncludeJournal = true serves both itinerary and journal.
        var comboShare = (await (await ownerClient.PostAsJsonAsync(
            $"/api/trips/{trip.Id}/shares",
            new CreateShareLinkRequest("Full + Journal", ShareScopeType.FullTrip, IncludeJournal: true))).Content.ReadFromJsonAsync<ShareLinkDto>(JsonOptions))!;
        Assert.True(comboShare.IncludeJournal);

        var comboDto = (await (await anonClient.GetAsync($"/api/shares/{comboShare.Token}")).Content.ReadFromJsonAsync<SharedTripDto>(JsonOptions))!;
        Assert.Equal(3, comboDto.Days.Count);
        Assert.NotNull(comboDto.Journal);
        Assert.Contains("RED_TORII_GATES_JOURNAL_TEXT", comboDto.Journal!.DocumentJson);
    }

    [Fact]
    public async Task BackupZipExportImport_RemapsJournalReferences_IsolatesNonOwners_AndSupportsDisasterBackup()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, _) = CreateApp(baseFactory, new DateTimeOffset(2026, 9, 10, 12, 0, 0, TimeSpan.Zero));
        using var _app = app;

        var ownerClient = CreateCookieClient(app);
        var editorClient = CreateCookieClient(app);
        var viewerClient = CreateCookieClient(app);

        await RegisterAndAttachCsrfAsync(ownerClient, "owner@backup.test", "Owner Admin", TestSetup.Token);
        var editor = await RegisterAndAttachCsrfAsync(editorClient, "editor@backup.test", "Opted Out Editor");
        var viewer = await RegisterAndAttachCsrfAsync(viewerClient, "viewer@backup.test", "Viewer");

        var trip = await CreateTripAsync(ownerClient, "Lisbon Sun", new DateOnly(2026, 8, 1), new DateOnly(2026, 8, 2));
        var day1 = trip.Days[0];
        var day2 = trip.Days[1];
        var stop1 = (await CreateStopAsync(ownerClient, trip.Id, day1.Id, "Alfama", 38.7117, -9.1303)).Stop;
        var photo = await UploadFileAsync(ownerClient, trip.Id, AttachmentOwnerType.Stop, stop1.Id, AttachmentKind.Image, "Tram 28", "tram.png", "image/png", MinimalPngBytes);

        await TestMembers.AddViaInvitationAsync(ownerClient, editorClient, trip.Id, editor.Email, TripRole.Editor);
        await TestMembers.AddViaInvitationAsync(ownerClient, viewerClient, trip.Id, viewer.Email, TripRole.Viewer);

        // Owner enables shared journal and saves a chapter referencing photo + day1 + day2.
        var ownerSharedState = (await (await ownerClient.PatchAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/settings",
            new UpdateJournalSettingsRequest(true))).Content.ReadFromJsonAsync<JournalChapterStateDto>(JsonOptions))!;
        var ownerDoc = JournalDocumentJson.TryDeserialize(ownerSharedState.ActiveChapter.DocumentJson)!;
        ownerDoc.Pages.SelectMany(p => p.Elements).First(e => e.Type == "note").Text = "OWNER_SHARED_SCRAPBOOK_SECRET";
        ownerDoc.Pages.Single(p => p.DayId == day1.Id.ToString()).Elements.Add(new JournalElementDoc
        {
            Id = "tram-photo",
            Type = "photo",
            X = 12,
            Y = 68,
            W = 30,
            H = 22,
            Rotation = -3,
            ZIndex = 4,
            AttachmentId = photo.Id.ToString(),
            Frame = "taped",
            Caption = "Yellow tram"
        });
        Assert.Equal(HttpStatusCode.OK, (await ownerClient.PutAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/chapter",
            new SaveJournalChapterRequest(ownerSharedState.ActiveChapter.Id, ownerSharedState.ActiveChapter.Revision, JournalDocumentJson.Serialize(ownerDoc)))).StatusCode);

        // Opted-out Editor and Viewer each save their own personal chapters.
        var editorPersonal = (await (await editorClient.PutAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/membership",
            new UpdateJournalMembershipRequest(false))).Content.ReadFromJsonAsync<JournalChapterStateDto>(JsonOptions))!.ActiveChapter;
        var editorDoc = JournalDocumentJson.TryDeserialize(editorPersonal.DocumentJson)!;
        editorDoc.Pages.SelectMany(p => p.Elements).First(e => e.Type == "note").Text = "EDITOR_PERSONAL_ONLY_TEXT";
        Assert.Equal(HttpStatusCode.OK, (await editorClient.PutAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/chapter",
            new SaveJournalChapterRequest(editorPersonal.Id, editorPersonal.Revision, JournalDocumentJson.Serialize(editorDoc)))).StatusCode);

        var viewerChapter = (await (await viewerClient.GetAsync("/api/atlas/journal")).Content.ReadFromJsonAsync<JournalResponseDto>(JsonOptions))!.Trips[0].ActiveChapter!;
        var viewerDoc = JournalDocumentJson.TryDeserialize(viewerChapter.DocumentJson)!;
        viewerDoc.Pages.SelectMany(p => p.Elements).First(e => e.Type == "note").Text = "VIEWER_PERSONAL_ONLY_TEXT";
        Assert.Equal(HttpStatusCode.OK, (await viewerClient.PutAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/chapter",
            new SaveJournalChapterRequest(viewerChapter.Id, viewerChapter.Revision, JournalDocumentJson.Serialize(viewerDoc)))).StatusCode);

        // 1. Viewer export contains ONLY Viewer's chapter, never Owner/shared or Editor chapter.
        var viewerZip = await (await viewerClient.GetAsync($"/api/trips/{trip.Id}/export")).Content.ReadAsByteArrayAsync();
        var viewerTripJson = ReadZipEntryText(viewerZip, "trip.json");
        Assert.Contains("VIEWER_PERSONAL_ONLY_TEXT", viewerTripJson);
        Assert.DoesNotContain("OWNER_SHARED_SCRAPBOOK_SECRET", viewerTripJson);
        Assert.DoesNotContain("EDITOR_PERSONAL_ONLY_TEXT", viewerTripJson);

        // 2. Opted-out Editor export contains ONLY Editor's chapter, never Owner/shared or Viewer chapter.
        var editorZip = await (await editorClient.GetAsync($"/api/trips/{trip.Id}/export")).Content.ReadAsByteArrayAsync();
        var editorTripJson = ReadZipEntryText(editorZip, "trip.json");
        Assert.Contains("EDITOR_PERSONAL_ONLY_TEXT", editorTripJson);
        Assert.DoesNotContain("OWNER_SHARED_SCRAPBOOK_SECRET", editorTripJson);
        Assert.DoesNotContain("VIEWER_PERSONAL_ONLY_TEXT", editorTripJson);

        // 3. Owner export -> import round-trip remaps DayId, GeneratedDayKeys, and AttachmentId and resets SharedJournalEnabled = false.
        var ownerZip = await (await ownerClient.GetAsync($"/api/trips/{trip.Id}/export")).Content.ReadAsByteArrayAsync();
        var importedTrip = await ImportTripZipAsync(ownerClient, ownerZip);
        Assert.NotEqual(trip.Id, importedTrip.Id);
        Assert.Equal(2, importedTrip.Days.Count);
        var newDay1Id = importedTrip.Days[0].Id;
        var newDay2Id = importedTrip.Days[1].Id;
        var newPhotoId = Assert.Single(importedTrip.Days[0].Stops[0].Attachments).Id;
        Assert.NotEqual(day1.Id, newDay1Id);
        Assert.NotEqual(day2.Id, newDay2Id);
        Assert.NotEqual(photo.Id, newPhotoId);

        var ownerJournalAfterImport = (await (await ownerClient.GetAsync("/api/atlas/journal")).Content.ReadFromJsonAsync<JournalResponseDto>(JsonOptions))!;
        var importedJournalTrip = ownerJournalAfterImport.Trips.Single(t => t.TripId == importedTrip.Id);
        Assert.False(importedJournalTrip.SharedJournalEnabled);
        Assert.False(importedJournalTrip.ActiveChapter!.IsShared);

        var importedDoc = JournalDocumentJson.TryDeserialize(importedJournalTrip.ActiveChapter.DocumentJson)!;
        Assert.Contains("OWNER_SHARED_SCRAPBOOK_SECRET", importedJournalTrip.ActiveChapter.DocumentJson);
        Assert.Contains(newDay1Id.ToString(), importedDoc.GeneratedDayKeys);
        Assert.Contains(newDay2Id.ToString(), importedDoc.GeneratedDayKeys);
        Assert.DoesNotContain(day1.Id.ToString(), importedDoc.GeneratedDayKeys);
        Assert.Single(importedDoc.Pages, p => p.DayId == newDay1Id.ToString());

        var remappedPhotoElem = importedDoc.Pages.Single(p => p.DayId == newDay1Id.ToString()).Elements.Single(e => e.Id == "tram-photo");
        Assert.Equal(newPhotoId.ToString(), remappedPhotoElem.AttachmentId);
        Assert.Equal("Yellow tram", remappedPhotoElem.Caption);

        // 4. Admin disaster backup contains SharedJournalEnabled, UseSharedJournal, and ALL JournalChapter rows.
        var disasterZip = await (await ownerClient.GetAsync("/api/admin/backup")).Content.ReadAsByteArrayAsync();
        var backupJson = ReadZipEntryText(disasterZip, "backup.json");
        Assert.Contains("OWNER_SHARED_SCRAPBOOK_SECRET", backupJson);
        Assert.Contains("EDITOR_PERSONAL_ONLY_TEXT", backupJson);
        Assert.Contains("VIEWER_PERSONAL_ONLY_TEXT", backupJson);
        Assert.Contains("\"sharedJournalEnabled\": true", backupJson);
        Assert.Contains("\"useSharedJournal\": false", backupJson);
        Assert.Contains("\"journalChapters\"", backupJson);

        // 5. Legacy ZIP without journalChapter still imports cleanly.
        var legacyZipBytes = StripJournalChapterFromZip(ownerZip);
        var legacyImported = await ImportTripZipAsync(ownerClient, legacyZipBytes);
        Assert.NotEqual(trip.Id, legacyImported.Id);
        Assert.Equal("Lisbon Sun", legacyImported.Title);
    }

    [Fact]
    public async Task ActiveTripJournal_HidesPhotosOfUpcomingDays_WhileListingTheirDayAndStop_UntilTheDayArrives()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, clock) = CreateApp(baseFactory, new DateTimeOffset(2026, 7, 1, 10, 0, 0, TimeSpan.Zero));
        using var _app = app;
        var client = CreateCookieClient(app);
        await RegisterAndAttachCsrfAsync(client, "hidden-photo@scrapbook.test", "Writer", TestSetup.Token);
        var trip = await CreateTripAsync(client, "Danube Week", new DateOnly(2026, 7, 1), new DateOnly(2026, 7, 3));
        await CreateStopAsync(client, trip.Id, trip.Days[0].Id, "Vienna", 48.2082, 16.3738);
        var futureStop = await CreateStopAsync(client, trip.Id, trip.Days[2].Id, "Budapest", 47.4979, 19.0402);
        var photo = await UploadFileAsync(
            client, trip.Id, AttachmentOwnerType.Day, trip.Days[2].Id, AttachmentKind.Image, "Parliament", "p.png", "image/png", MinimalPngBytes);

        var day1 = Assert.Single((await GetJournalAsync(client)).Trips);
        Assert.Equal(3, day1.Days!.Count);
        Assert.True(day1.Days[2].IsUpcoming);
        Assert.Contains(day1.Stops, st => st.StopId == futureStop.Stop.Id && st.DayId == trip.Days[2].Id);
        Assert.DoesNotContain(photo.Id, day1.ImageAttachmentIds);
        Assert.DoesNotContain(day1.Images, i => i.Id == photo.Id);
        var docDay1 = JournalDocumentJson.TryDeserialize(day1.ActiveChapter!.DocumentJson)!;
        Assert.Contains(docDay1.Pages, p => p.DayId == trip.Days[2].Id.ToString());
        Assert.DoesNotContain(docDay1.Pages.SelectMany(p => p.Elements), e => e.AttachmentId == photo.Id.ToString());

        clock.CurrentUtc = new DateTimeOffset(2026, 7, 3, 10, 0, 0, TimeSpan.Zero);
        var day3 = Assert.Single((await GetJournalAsync(client)).Trips);
        Assert.Contains(photo.Id, day3.ImageAttachmentIds);
        Assert.Contains(day3.Images, i => i.Id == photo.Id && i.DayId == trip.Days[2].Id);
        Assert.False(day3.Days![2].IsUpcoming);
    }

    private static async Task<ShareLinkDto> CreateJournalShareAsync(HttpClient client, Guid tripId)
    {
        var resp = await client.PostAsJsonAsync($"/api/trips/{tripId}/journal/shares", new CreateJournalShareRequest("Journal"));
        Assert.Equal(HttpStatusCode.Created, resp.StatusCode);
        return (await resp.Content.ReadFromJsonAsync<ShareLinkDto>(JsonOptions))!;
    }

    private static async Task<SharedJournalDto> GetSharedJournalAsync(HttpClient anon, string token)
    {
        var resp = await anon.GetAsync($"/api/shares/{token}");
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        return (await resp.Content.ReadFromJsonAsync<SharedTripDto>(JsonOptions))!.Journal!;
    }

    private static Task<HttpResponseMessage> GetSharedAttachmentAsync(HttpClient anon, string token, Guid attachmentId) =>
        anon.GetAsync($"/api/shares/{token}/attachments/{attachmentId}");

    private static JournalDocument ReadDocument(SharedJournalDto journal) =>
        JournalDocumentJson.TryDeserialize(journal.DocumentJson)!;

    private static async Task SaveChapterDocumentAsync(HttpClient client, Guid tripId, Action<JournalDocument> edit)
    {
        var journal = await GetJournalAsync(client);
        var chapter = journal.Trips.Single(t => t.TripId == tripId).ActiveChapter!;
        var doc = JournalDocumentJson.TryDeserialize(chapter.DocumentJson)!;
        edit(doc);
        var resp = await client.PutAsJsonAsync(
            $"/api/trips/{tripId}/journal/chapter",
            new SaveJournalChapterRequest(chapter.Id, chapter.Revision, JournalDocumentJson.Serialize(doc)));
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
    }

    private static async Task SaveBookCoverAsync(HttpClient client, Guid? photoAttachmentId, string front)
    {
        var book = JournalBookDocument.CreateDefault();
        book.Cover.Title = "Summer";
        book.Cover.NameLine = "Alex";
        book.Cover.Front = front;
        book.Cover.PhotoAttachmentId = photoAttachmentId;
        var resp = await client.PutAsJsonAsync(
            "/api/atlas/journal/book",
            new SaveJournalBookRequest(0, JournalBookDocumentJson.Serialize(book)));
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
    }

    [Fact]
    public async Task SharedJournal_PayloadHasNoUpcomingStopsOrCountries()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, clock) = CreateApp(baseFactory, new DateTimeOffset(2026, 9, 1, 12, 0, 0, TimeSpan.Zero));
        using var _app = app;
        var client = CreateCookieClient(app);
        var anon = CreateCookieClient(app);
        await RegisterAndAttachCsrfAsync(client, "payload@share.test", "Sharer", TestSetup.Token);
        var trip = await CreateTripAsync(client, "Baltic Loop", new DateOnly(2026, 9, 1), new DateOnly(2026, 9, 3));
        await CreateStopAsync(client, trip.Id, trip.Days[0].Id, "Tallinn Old Town", 59.4370, 24.7536);
        await CreateStopAsync(client, trip.Id, trip.Days[1].Id, "Riga Cathedral", 56.9496, 24.1052);
        await CreateStopAsync(client, trip.Id, trip.Days[2].Id, "Vilnius Gate", 54.6872, 25.2797);
        var share = await CreateJournalShareAsync(client, trip.Id);

        var shared = await GetSharedJournalAsync(anon, share.Token);

        Assert.Equal(new DateOnly(2026, 9, 1), shared.Today);
        Assert.Null(shared.BeginsOn);
        Assert.Equal([trip.Days[0].Id], shared.Days.Select(d => d.DayId).ToArray());
        Assert.Equal(["Tallinn Old Town"], shared.Stops.Select(st => st.Title).ToArray());
        Assert.Equal(["EE"], shared.Countries.Select(c => c.Code).ToArray());
        var doc = ReadDocument(shared);
        Assert.Equal(
            [JournalPageKinds.Opener, JournalPageKinds.Day],
            doc.Pages.Select(p => p.Kind).ToArray());
        foreach (var hidden in new[] { trip.Days[1].Id, trip.Days[2].Id })
        {
            Assert.DoesNotContain(hidden.ToString(), shared.DocumentJson, StringComparison.Ordinal);
        }

        // The next day arrives: its page, stop and country join the link, nothing is persisted by the read itself.
        clock.CurrentUtc = new DateTimeOffset(2026, 9, 2, 12, 0, 0, TimeSpan.Zero);
        var nextDay = await GetSharedJournalAsync(anon, share.Token);
        Assert.Equal(["EE", "LV"], nextDay.Countries.Select(c => c.Code).ToArray());
        Assert.Equal(2, nextDay.Days.Count);
        Assert.DoesNotContain("Vilnius Gate", nextDay.Stops.Select(st => st.Title));
    }

    [Fact]
    public async Task SharedJournal_UndatedTrip_ExposesOnlyTheOpener()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, _) = CreateApp(baseFactory, new DateTimeOffset(2026, 9, 1, 12, 0, 0, TimeSpan.Zero));
        using var _app = app;
        var client = CreateCookieClient(app);
        var anon = CreateCookieClient(app);
        await RegisterAndAttachCsrfAsync(client, "undated@share.test", "Sharer", TestSetup.Token);
        var trip = await CreateTripAsync(client, "Someday", null, null);
        await CreateStopAsync(client, trip.Id, trip.Days[0].Id, "Secret Cabin", 59.4370, 24.7536);
        var photo = await UploadFileAsync(client, trip.Id, AttachmentOwnerType.Day, trip.Days[0].Id, AttachmentKind.Image, "Cabin", "c.png", "image/png", MinimalPngBytes);
        var share = await CreateJournalShareAsync(client, trip.Id);

        var shared = await GetSharedJournalAsync(anon, share.Token);

        Assert.Empty(shared.Days);
        Assert.Empty(shared.Stops);
        Assert.Empty(shared.Countries);
        Assert.Empty(shared.Images);
        Assert.Null(shared.BeginsOn);
        Assert.Equal([JournalPageKinds.Opener], ReadDocument(shared).Pages.Select(p => p.Kind).ToArray());
        Assert.DoesNotContain("Secret Cabin", shared.DocumentJson, StringComparison.Ordinal);
        Assert.Equal(HttpStatusCode.NotFound, (await GetSharedAttachmentAsync(anon, share.Token, photo.Id)).StatusCode);
    }

    [Fact]
    public async Task SharedJournal_ImageOnUpcomingPage_Returns404()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, clock) = CreateApp(baseFactory, new DateTimeOffset(2026, 9, 1, 12, 0, 0, TimeSpan.Zero));
        using var _app = app;
        var client = CreateCookieClient(app);
        var anon = CreateCookieClient(app);
        await RegisterAndAttachCsrfAsync(client, "upcoming@share.test", "Sharer", TestSetup.Token);
        var trip = await CreateTripAsync(client, "Three Days", new DateOnly(2026, 9, 1), new DateOnly(2026, 9, 3));
        var futurePhoto = await UploadFileAsync(client, trip.Id, AttachmentOwnerType.Day, trip.Days[2].Id, AttachmentKind.Image, "Later", "l.png", "image/png", MinimalPngBytes);
        var share = await CreateJournalShareAsync(client, trip.Id);

        Assert.Equal(HttpStatusCode.NotFound, (await GetSharedAttachmentAsync(anon, share.Token, futurePhoto.Id)).StatusCode);

        clock.CurrentUtc = new DateTimeOffset(2026, 9, 3, 12, 0, 0, TimeSpan.Zero);
        Assert.Equal(HttpStatusCode.OK, (await GetSharedAttachmentAsync(anon, share.Token, futurePhoto.Id)).StatusCode);
    }

    [Fact]
    public async Task SharedJournal_PhotoStripImage_IsDownloadable()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, _) = CreateApp(baseFactory, new DateTimeOffset(2026, 9, 1, 12, 0, 0, TimeSpan.Zero));
        using var _app = app;
        var client = CreateCookieClient(app);
        var anon = CreateCookieClient(app);
        await RegisterAndAttachCsrfAsync(client, "strip@share.test", "Sharer", TestSetup.Token);
        var trip = await CreateTripAsync(client, "Strip Trip", new DateOnly(2026, 9, 1), new DateOnly(2026, 9, 3));
        var stripPhoto = await UploadFileAsync(client, trip.Id, AttachmentOwnerType.Trip, trip.Id, AttachmentKind.Image, "Strip", "s.png", "image/png", MinimalPngBytes);
        var loosePhoto = await UploadFileAsync(client, trip.Id, AttachmentOwnerType.Trip, trip.Id, AttachmentKind.Image, "Loose", "o.png", "image/png", MinimalPngBytes);
        await SaveChapterDocumentAsync(client, trip.Id, doc =>
        {
            var dayPage = doc.Pages.First(p => p.Kind == JournalPageKinds.Day);
            dayPage.ArrangedBy = JournalArrangedBy.User;
            dayPage.Elements.Add(new JournalElementDoc
            {
                Id = "strip-1",
                Type = "photo-strip",
                X = 10,
                Y = 60,
                W = 80,
                H = 25,
                AttachmentIds = [stripPhoto.Id.ToString()]
            });
        });
        var share = await CreateJournalShareAsync(client, trip.Id);

        Assert.Equal(HttpStatusCode.OK, (await GetSharedAttachmentAsync(anon, share.Token, stripPhoto.Id)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await GetSharedAttachmentAsync(anon, share.Token, loosePhoto.Id)).StatusCode);
        var shared = await GetSharedJournalAsync(anon, share.Token);
        Assert.Equal([stripPhoto.Id], shared.Images.Select(i => i.Id).ToArray());
    }

    [Fact]
    public async Task SharedJournal_CoverPhotoFromOtherTrip_FallsBackToLabel()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, _) = CreateApp(baseFactory, new DateTimeOffset(2026, 9, 1, 12, 0, 0, TimeSpan.Zero));
        using var _app = app;
        var client = CreateCookieClient(app);
        var anon = CreateCookieClient(app);
        await RegisterAndAttachCsrfAsync(client, "cover@share.test", "Sharer", TestSetup.Token);
        var shared = await CreateTripAsync(client, "Shared Trip", new DateOnly(2026, 9, 1), new DateOnly(2026, 9, 3));
        var other = await CreateTripAsync(client, "Other Trip", new DateOnly(2026, 8, 1), new DateOnly(2026, 8, 3));
        var ownCover = await UploadFileAsync(client, shared.Id, AttachmentOwnerType.Trip, shared.Id, AttachmentKind.Image, "Own", "a.png", "image/png", MinimalPngBytes);
        var foreignCover = await UploadFileAsync(client, other.Id, AttachmentOwnerType.Trip, other.Id, AttachmentKind.Image, "Foreign", "b.png", "image/png", MinimalPngBytes);
        var share = await CreateJournalShareAsync(client, shared.Id);

        await SaveBookCoverAsync(client, foreignCover.Id, front: "photo");
        var foreign = (await GetSharedJournalAsync(anon, share.Token)).Cover!;
        Assert.Equal("label", foreign.Front);
        Assert.Null(foreign.PhotoAttachmentId);
        Assert.Equal(HttpStatusCode.Forbidden, (await GetSharedAttachmentAsync(anon, share.Token, foreignCover.Id)).StatusCode);

        var book = (await (await client.GetAsync("/api/atlas/journal/book")).Content.ReadFromJsonAsync<JournalBookDto>(JsonOptions))!;
        var update = JournalBookDocumentJson.TryDeserialize(book.DocumentJson)!;
        update.Cover.PhotoAttachmentId = ownCover.Id;
        Assert.Equal(HttpStatusCode.OK, (await client.PutAsJsonAsync(
            "/api/atlas/journal/book",
            new SaveJournalBookRequest(book.Revision, JournalBookDocumentJson.Serialize(update)))).StatusCode);

        var own = (await GetSharedJournalAsync(anon, share.Token)).Cover!;
        Assert.Equal("photo", own.Front);
        Assert.Equal(ownCover.Id, own.PhotoAttachmentId);
        Assert.Equal("Summer", own.Title);
        Assert.Equal(HttpStatusCode.OK, (await GetSharedAttachmentAsync(anon, share.Token, ownCover.Id)).StatusCode);
    }

    [Fact]
    public async Task SharedJournal_OwnerWithoutBook_GetsCatalogDefaultCover()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, _) = CreateApp(baseFactory, new DateTimeOffset(2026, 9, 1, 12, 0, 0, TimeSpan.Zero));
        using var _app = app;
        var client = CreateCookieClient(app);
        var anon = CreateCookieClient(app);
        await RegisterAndAttachCsrfAsync(client, "nobook@share.test", "Sharer", TestSetup.Token);
        var trip = await CreateTripAsync(client, "Plain", new DateOnly(2026, 9, 1), new DateOnly(2026, 9, 2));
        var share = await CreateJournalShareAsync(client, trip.Id);

        var cover = (await GetSharedJournalAsync(anon, share.Token)).Cover!;

        Assert.Null(cover.Title);
        Assert.Equal(JournalCatalog.DefaultLinen, cover.Linen);
        Assert.Equal(JournalCatalog.DefaultFront, cover.Front);
        Assert.Null(cover.PhotoAttachmentId);
    }

    [Fact]
    public async Task SharedJournal_LinkCreatedBeforeStart_ShowsBeginsOn()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, clock) = CreateApp(baseFactory, new DateTimeOffset(2026, 8, 20, 12, 0, 0, TimeSpan.Zero));
        using var _app = app;
        var client = CreateCookieClient(app);
        var anon = CreateCookieClient(app);
        await RegisterAndAttachCsrfAsync(client, "before@share.test", "Sharer", TestSetup.Token);
        var trip = await CreateTripAsync(client, "Autumn", new DateOnly(2026, 9, 1), new DateOnly(2026, 9, 3));
        await CreateStopAsync(client, trip.Id, trip.Days[0].Id, "Vienna Hotel", 48.2082, 16.3738);
        var share = await CreateJournalShareAsync(client, trip.Id);

        var before = await GetSharedJournalAsync(anon, share.Token);

        Assert.Equal(new DateOnly(2026, 9, 1), before.BeginsOn);
        Assert.Equal([JournalPageKinds.Opener], ReadDocument(before).Pages.Select(p => p.Kind).ToArray());
        Assert.Empty(before.Days);
        Assert.Empty(before.Stops);
        Assert.Empty(before.Countries);
        Assert.DoesNotContain("Vienna Hotel", before.DocumentJson, StringComparison.Ordinal);

        clock.CurrentUtc = new DateTimeOffset(2026, 9, 1, 12, 0, 0, TimeSpan.Zero);
        var started = await GetSharedJournalAsync(anon, share.Token);
        Assert.Null(started.BeginsOn);
        Assert.Equal(2, ReadDocument(started).Pages.Count);
    }

    [Fact]
    public async Task SharedJournal_NeverContainsPrivateNotesPackingOrEmails()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, _) = CreateApp(baseFactory, new DateTimeOffset(2026, 9, 2, 12, 0, 0, TimeSpan.Zero));
        using var _app = app;
        var ownerClient = CreateCookieClient(app);
        var memberClient = CreateCookieClient(app);
        var anon = CreateCookieClient(app);
        await RegisterAndAttachCsrfAsync(ownerClient, "owner@private.share.test", "Owner", TestSetup.Token);
        var member = await RegisterAndAttachCsrfAsync(memberClient, "member@private.share.test", "Member");
        var trip = await CreateTripAsync(ownerClient, "Private Things", new DateOnly(2026, 9, 1), new DateOnly(2026, 9, 3));
        await TestMembers.AddViaInvitationAsync(ownerClient, memberClient, trip.Id, member.Email, TripRole.Editor);
        await CreateStopAsync(
            ownerClient, trip.Id, trip.Days[0].Id, "Hostel", 59.4370, 24.7536,
            notes: "PRIVATE_DOOR_CODE_4711", isPrivateNotes: true, bookingRef: "STOP-BOOKING-77");
        var categoryId = Guid.NewGuid();
        (await ownerClient.PutAsJsonAsync($"/api/trips/{trip.Id}/packing/categories/{categoryId}", new PutPackingCategoryRequest("Clothes"))).EnsureSuccessStatusCode();
        (await ownerClient.PutAsJsonAsync($"/api/trips/{trip.Id}/packing/items/{Guid.NewGuid()}", new PutPackingItemRequest(categoryId, "SECRET_PACKING_ITEM"))).EnsureSuccessStatusCode();
        var share = await CreateJournalShareAsync(ownerClient, trip.Id);

        var raw = await (await anon.GetAsync($"/api/shares/{share.Token}")).Content.ReadAsStringAsync();

        foreach (var secret in new[] { "PRIVATE_DOOR_CODE_4711", "STOP-BOOKING-77", "SECRET_PACKING_ITEM", "owner@private.share.test", member.Email })
        {
            Assert.DoesNotContain(secret, raw, StringComparison.Ordinal);
        }
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task SharedJournal_CountryUnlockedByAnotherTrip_NeverStampsAnUpcomingOrUndatedTrip(bool undated)
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, _) = CreateApp(baseFactory, new DateTimeOffset(2026, 9, 1, 12, 0, 0, TimeSpan.Zero));
        using var _app = app;
        var client = CreateCookieClient(app);
        var anon = CreateCookieClient(app);
        await RegisterAndAttachCsrfAsync(client, "stamp@share.test", "Sharer", TestSetup.Token);

        // An earlier trip already unlocked Italy in the user's Atlas.
        var earlier = await CreateTripAsync(client, "Venice 2024", new DateOnly(2024, 5, 1), new DateOnly(2024, 5, 2));
        await CreateStopAsync(client, earlier.Id, earlier.Days[0].Id, "Venice", 45.4408, 12.3155);

        var upcoming = undated
            ? await CreateTripAsync(client, "Someday Italy", null, null)
            : await CreateTripAsync(client, "Italy Next Month", new DateOnly(2026, 10, 1), new DateOnly(2026, 10, 3));
        await CreateStopAsync(client, upcoming.Id, upcoming.Days[0].Id, "Rome", 41.9028, 12.4964);

        // The member read stamps the opener with the Atlas-unlocked country and stores it.
        var journal = await GetJournalAsync(client);
        var stored = journal.Trips.Single(t => t.TripId == upcoming.Id).ActiveChapter!.DocumentJson;
        Assert.Contains("\"countryCode\":\"IT\"", stored, StringComparison.Ordinal);

        var share = await CreateJournalShareAsync(client, upcoming.Id);
        var shared = await GetSharedJournalAsync(anon, share.Token);

        Assert.Empty(shared.Countries);
        Assert.DoesNotContain("\"IT\"", shared.DocumentJson, StringComparison.Ordinal);
        Assert.DoesNotContain("countryCode", shared.DocumentJson, StringComparison.Ordinal);
    }

    [Fact]
    public async Task SharedJournal_StampOfCountryOnAShownDay_Stays()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, _) = CreateApp(baseFactory, new DateTimeOffset(2026, 9, 1, 12, 0, 0, TimeSpan.Zero));
        using var _app = app;
        var client = CreateCookieClient(app);
        var anon = CreateCookieClient(app);
        await RegisterAndAttachCsrfAsync(client, "stamp2@share.test", "Sharer", TestSetup.Token);
        var trip = await CreateTripAsync(client, "Tallinn Start", new DateOnly(2026, 9, 1), new DateOnly(2026, 9, 3));
        await CreateStopAsync(client, trip.Id, trip.Days[0].Id, "Tallinn", 59.4370, 24.7536);
        await CreateStopAsync(client, trip.Id, trip.Days[2].Id, "Vilnius", 54.6872, 25.2797);
        _ = await GetJournalAsync(client);
        var share = await CreateJournalShareAsync(client, trip.Id);

        var shared = await GetSharedJournalAsync(anon, share.Token);

        var stamps = ReadDocument(shared).Pages.SelectMany(p => p.Elements).Where(e => e.Type == "stamp").ToList();
        Assert.Equal(["EE"], stamps.Select(e => e.CountryCode!).ToArray());
    }

    private const string LegacyHead = "LEGACYHEAD";
    private const string LegacyTail = "LEGACYTAIL";

    private static string LongLegacyNote()
    {
        var filler = string.Join("\n", Enumerable.Repeat("Morning coffee in the sunlit piazza watching the tram roll past old stone facades.", 23));
        return $"{LegacyHead} {filler} {LegacyTail}";
    }

    private static async Task SaveLegacyNoteAsync(HttpClient client, Guid tripId, string text) =>
        Assert.Equal(HttpStatusCode.NoContent, (await client.PutAsJsonAsync($"/api/trips/{tripId}/journal-note", new SaveJournalNoteRequest(text))).StatusCode);

    private static async Task<(Guid ChapterId, int Revision, JournalDocument Doc)> ReadChapterAsync(HttpClient client, Guid tripId)
    {
        var chapter = (await GetJournalAsync(client)).Trips.Single(t => t.TripId == tripId).ActiveChapter!;
        return (chapter.Id, chapter.Revision, JournalDocumentJson.TryDeserialize(chapter.DocumentJson)!);
    }

    private static List<JournalElementDoc> LegacyNotes(JournalDocument doc) =>
        doc.Pages.SelectMany(p => p.Elements).Where(e => e.Type == "note" && e.LegacyNote == true).ToList();

    private static async Task<(WebApplicationFactory<Program> App, HttpClient Client, HttpClient Anon, TripDetailDto Trip)> SeedTripWithLegacyNoteAsync(
        WegmarkerlWebApplicationFactory baseFactory, string email, string? legacyNote)
    {
        var (app, _) = CreateApp(baseFactory, new DateTimeOffset(2026, 9, 2, 12, 0, 0, TimeSpan.Zero));
        var client = CreateCookieClient(app);
        var anon = CreateCookieClient(app);
        await RegisterAndAttachCsrfAsync(client, email, "Sharer", TestSetup.Token);
        var trip = await CreateTripAsync(client, "Legacy Trip", new DateOnly(2026, 9, 1), new DateOnly(2026, 9, 3));
        await CreateStopAsync(client, trip.Id, trip.Days[0].Id, "Tallinn", 59.4370, 24.7536);
        if (legacyNote is not null)
        {
            await SaveLegacyNoteAsync(client, trip.Id, legacyNote);
        }

        return (app, client, anon, trip);
    }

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
            // The client echoes the marker it was given; only the server decides that an edit clears it.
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
    public async Task ARemovedFutureDaysPage_StaysOffTheLinkUntilItsDate_EvenAfterTheBrowserSavesWithoutTheField()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, clock) = CreateApp(baseFactory, new DateTimeOffset(2026, 7, 2, 10, 0, 0, TimeSpan.Zero));
        using var _app = app;
        var client = CreateCookieClient(app);
        var anon = app.CreateClient();
        await RegisterAndAttachCsrfAsync(client, "retired@scrapbook.test", "Retired");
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
        Assert.Equal(JournalPageKinds.Custom, retired.Kind);
        Assert.Equal("2026-07-03", retired.RetiredDay?.Date);

        await SaveChapterDocumentAsync(client, trip.Id, doc => doc.Pages.ForEach(p => p.RetiredDay = null));
        Assert.Equal("2026-07-03", (await ReadChapterAsync(client, trip.Id)).Doc.Pages.Single(p => p.Id == pageId).RetiredDay?.Date);

        var share = await CreateJournalShareAsync(client, trip.Id);
        var before = await GetSharedJournalAsync(anon, share.Token);
        Assert.DoesNotContain("Surprise boat tour", before.DocumentJson, StringComparison.Ordinal);

        clock.CurrentUtc = new DateTimeOffset(2026, 7, 3, 10, 0, 0, TimeSpan.Zero);
        var onTheDay = await GetSharedJournalAsync(anon, share.Token);
        Assert.Contains("Surprise boat tour", onTheDay.DocumentJson, StringComparison.Ordinal);
    }

    [Fact]
    public async Task SharedJournal_EditedSpillPageShares_WhileUntouchedSpillPageStaysPrivate()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, client, anon, trip) = await SeedTripWithLegacyNoteAsync(baseFactory, "legacy3@share.test", LongLegacyNote());
        using var _app = app;
        var spill = (await ReadChapterAsync(client, trip.Id)).Doc.Pages.Where(p => p.Kind == JournalPageKinds.Custom).ToList();
        Assert.True(spill.Count >= 2);
        var editedPageId = spill[0].Id;
        await SaveChapterDocumentAsync(client, trip.Id, doc =>
            doc.Pages.Single(p => p.Id == editedPageId).Elements.Single(e => e.Type == "note").Text = "Edited spill");
        var share = await CreateJournalShareAsync(client, trip.Id);

        var shared = ReadDocument(await GetSharedJournalAsync(anon, share.Token));

        var customPages = shared.Pages.Where(p => p.Kind == JournalPageKinds.Custom).ToList();
        var page = Assert.Single(customPages);
        Assert.Equal(editedPageId, page.Id);
        Assert.Equal("Edited spill", page.Elements.Single().Text);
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

        // The person rewrites it in the book, then the legacy note is saved again: the overwrite is legacy text again.
        await SaveChapterDocumentAsync(client, trip.Id, doc =>
            doc.Pages.SelectMany(p => p.Elements).Single(e => e.Type == "note" && e.LegacyNote == true).Text = "Book text");
        Assert.Empty(LegacyNotes((await ReadChapterAsync(client, trip.Id)).Doc));
        await SaveLegacyNoteAsync(client, trip.Id, "SYNCED_AGAIN");
        Assert.Equal("SYNCED_AGAIN", Assert.Single(LegacyNotes((await ReadChapterAsync(client, trip.Id)).Doc)).Text);
    }

    [Fact]
    public async Task SharedJournal_StoredV1Chapter_IsUpgradedAndStillFiltersUpcomingDays()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, _) = CreateApp(baseFactory, new DateTimeOffset(2026, 9, 2, 12, 0, 0, TimeSpan.Zero));
        using var _app = app;
        var client = CreateCookieClient(app);
        var anon = CreateCookieClient(app);
        var me = await RegisterAndAttachCsrfAsync(client, "v1share@share.test", "Legacy", TestSetup.Token);
        var trip = await CreateTripAsync(client, "Old Book", new DateOnly(2026, 9, 1), new DateOnly(2026, 9, 3));

        var generatedKeys = string.Join(",", trip.Days.Select(d => $"\"{d.Id}\"").Prepend("\"intro\""));
        string Note(string text) => $"{{\"id\":\"n-{text}\",\"type\":\"note\",\"x\":10,\"y\":10,\"w\":50,\"h\":20,\"text\":\"{text}\"}}";
        var v1Json = "{\"version\":1,\"generatedDayKeys\":[" + generatedKeys + "],\"pages\":["
            + "{\"id\":\"p-1\",\"elements\":[]},"
            + $"{{\"id\":\"p-2\",\"dayId\":\"{trip.Days[0].Id}\",\"dayNumber\":1,\"elements\":[{Note("PAST_V1_NOTE")}]}},"
            + $"{{\"id\":\"p-3\",\"dayId\":\"{trip.Days[2].Id}\",\"dayNumber\":3,\"elements\":[{Note("FUTURE_V1_NOTE")}]}}]}}";
        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            db.JournalChapters.Add(new Wegmarkerl.Entities.JournalChapter
            {
                Id = Guid.NewGuid(),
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

        var share = await CreateJournalShareAsync(client, trip.Id);
        var shared = await GetSharedJournalAsync(anon, share.Token);

        Assert.Equal(2, shared.SchemaVersion);
        Assert.Contains("PAST_V1_NOTE", shared.DocumentJson, StringComparison.Ordinal);
        Assert.DoesNotContain("FUTURE_V1_NOTE", shared.DocumentJson, StringComparison.Ordinal);
        Assert.DoesNotContain(ReadDocument(shared).Pages, p => p.DayId == trip.Days[2].Id.ToString());
        Assert.DoesNotContain(trip.Days[2].Id.ToString(), shared.DocumentJson, StringComparison.Ordinal);
    }

    [Fact]
    public async Task SharedJournal_TicketBookingRef_IsStrippedUnlessTicketsAreIncluded()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, _) = CreateApp(baseFactory, new DateTimeOffset(2026, 9, 2, 12, 0, 0, TimeSpan.Zero));
        using var _app = app;
        var client = CreateCookieClient(app);
        var anon = CreateCookieClient(app);
        await RegisterAndAttachCsrfAsync(client, "pnr@share.test", "Sharer", TestSetup.Token);
        var trip = await CreateTripAsync(client, "Rail", new DateOnly(2026, 9, 1), new DateOnly(2026, 9, 3));
        await SaveChapterDocumentAsync(client, trip.Id, doc =>
        {
            var dayPage = doc.Pages.First(p => p.Kind == JournalPageKinds.Day);
            dayPage.ArrangedBy = JournalArrangedBy.User;
            dayPage.Elements.Add(new JournalElementDoc
            {
                Id = "user-ticket",
                Type = "ticket",
                X = 10,
                Y = 55,
                W = 80,
                H = 25,
                Carrier = "ÖBB",
                BookingRef = "PNR9Z"
            });
        });

        var withoutTickets = await CreateJournalShareAsync(client, trip.Id);
        var rawWithout = await (await anon.GetAsync($"/api/shares/{withoutTickets.Token}")).Content.ReadAsStringAsync();
        var sharedWithout = JsonSerializer.Deserialize<SharedTripDto>(rawWithout, JsonOptions)!.Journal!;
        var ticket = ReadDocument(sharedWithout).Pages.SelectMany(p => p.Elements).Single(e => e.Id == "user-ticket");
        Assert.Equal("ÖBB", ticket.Carrier);
        Assert.Null(ticket.BookingRef);
        Assert.DoesNotContain("PNR9Z", rawWithout, StringComparison.Ordinal);

        var withTickets = (await (await client.PostAsJsonAsync(
            $"/api/trips/{trip.Id}/shares",
            new CreateShareLinkRequest("With tickets", ShareScopeType.FullTrip, IncludeTickets: true, IncludeJournal: true)))
            .Content.ReadFromJsonAsync<ShareLinkDto>(JsonOptions))!;
        var sharedWith = await GetSharedJournalAsync(anon, withTickets.Token);
        var ticketWith = ReadDocument(sharedWith).Pages.SelectMany(p => p.Elements).Single(e => e.Id == "user-ticket");
        Assert.Equal("PNR9Z", ticketWith.BookingRef);
    }

    private static async Task<JournalResponseDto> GetJournalAsync(HttpClient client)
    {
        var resp = await client.GetAsync("/api/atlas/journal");
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        return (await resp.Content.ReadFromJsonAsync<JournalResponseDto>(JsonOptions))!;
    }

    [Fact]
    public async Task GetJournal_PlannedTrip_HasChapterWithDraftPagesAndUpcomingDays()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, _) = CreateApp(baseFactory, new DateTimeOffset(2026, 6, 15, 10, 0, 0, TimeSpan.Zero));
        using var _app = app;
        var client = CreateCookieClient(app);
        await RegisterAndAttachCsrfAsync(client, "planned@scrapbook.test", "Planner", TestSetup.Token);
        var trip = await CreateTripAsync(client, "Summer Plan", new DateOnly(2026, 7, 1), new DateOnly(2026, 7, 3));
        await CreateStopAsync(client, trip.Id, trip.Days[0].Id, "Vienna", 48.2082, 16.3738);

        var journal = await GetJournalAsync(client);

        var jt = Assert.Single(journal.Trips);
        Assert.True(jt.IsUpcoming);
        Assert.Equal(3, jt.Days!.Count);
        Assert.All(jt.Days, d => Assert.True(d.IsUpcoming));
        var chapter = Assert.IsType<JournalChapterDto>(jt.ActiveChapter);
        Assert.Equal(1, chapter.Revision);
        var doc = JournalDocumentJson.TryDeserialize(chapter.DocumentJson)!;
        Assert.Equal(JournalPageKinds.Opener, doc.Pages[0].Kind);
        Assert.Equal(trip.Days.Select(d => d.Id.ToString()), doc.Pages.Skip(1).Select(p => p.DayId));
        Assert.All(doc.Pages.Skip(1), p => Assert.Equal(JournalPageKinds.Day, p.Kind));
    }

    [Fact]
    public async Task GetJournal_UndatedTrip_IsListedLast_AllDaysUpcoming()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, _) = CreateApp(baseFactory, new DateTimeOffset(2026, 6, 15, 10, 0, 0, TimeSpan.Zero));
        using var _app = app;
        var client = CreateCookieClient(app);
        await RegisterAndAttachCsrfAsync(client, "undated@scrapbook.test", "Dreamer", TestSetup.Token);

        var zeta = await CreateTripAsync(client, "Zeta Someday", null, null);
        var alpha = await CreateTripAsync(client, "Alpha Someday", null, null);
        var twinA = await CreateTripAsync(client, "Twin", null, null);
        var twinB = await CreateTripAsync(client, "Twin", null, null);
        var dated = await CreateTripAsync(client, "Dated Last Created", new DateOnly(2026, 3, 1), new DateOnly(2026, 3, 2));
        await CreateStopAsync(client, dated.Id, dated.Days[0].Id, "Vienna", 48.2082, 16.3738);

        var journal = await GetJournalAsync(client);

        var twinsById = new[] { twinA.Id, twinB.Id }.OrderBy(id => id).ToArray();
        Assert.Equal(
            [dated.Id, alpha.Id, twinsById[0], twinsById[1], zeta.Id],
            journal.Trips.Select(t => t.TripId).ToArray());

        foreach (var jt in journal.Trips.Skip(1))
        {
            Assert.True(jt.IsUpcoming);
            var day = Assert.Single(jt.Days!);
            Assert.Null(day.Date);
            Assert.True(day.IsUpcoming);
            var doc = JournalDocumentJson.TryDeserialize(jt.ActiveChapter!.DocumentJson)!;
            Assert.Equal(JournalPageKinds.Opener, doc.Pages[0].Kind);
            Assert.Equal(day.DayId.ToString(), Assert.Single(doc.Pages.Skip(1)).DayId);
        }

        Assert.Equal(1, journal.UnderFoilCount + journal.ScratchedCount);
    }

    [Fact]
    public async Task GetJournal_ReturnsServerLocalToday()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        // 20:00 UTC on Jun 15 is already 06:00 on Jun 16 at UTC+10.
        var zone = TimeZoneInfo.CreateCustomTimeZone("test+10", TimeSpan.FromHours(10), "test+10", "test+10");
        var (app, _) = CreateApp(baseFactory, new DateTimeOffset(2026, 6, 15, 20, 0, 0, TimeSpan.Zero), zone);
        using var _app = app;
        var client = CreateCookieClient(app);
        await RegisterAndAttachCsrfAsync(client, "today@scrapbook.test", "Clock", TestSetup.Token);
        var trip = await CreateTripAsync(client, "Starts Local Today", new DateOnly(2026, 6, 16), new DateOnly(2026, 6, 17));

        var journal = await GetJournalAsync(client);

        Assert.Equal(new DateOnly(2026, 6, 16), journal.Today);
        var jt = Assert.Single(journal.Trips);
        Assert.Equal(trip.Id, jt.TripId);
        Assert.False(jt.IsUpcoming);
        Assert.Equal([new DateOnly(2026, 6, 16), new DateOnly(2026, 6, 17)], jt.Days!.Select(d => d.Date!.Value));
        Assert.Equal([false, true], jt.Days!.Select(d => d.IsUpcoming));
        var doc = JournalDocumentJson.TryDeserialize(jt.ActiveChapter!.DocumentJson)!;
        Assert.Equal(3, doc.Pages.Count);
    }

    [Fact]
    public async Task GetJournal_ItineraryDayAdded_ReconciledOnNextRead()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, _) = CreateApp(baseFactory, new DateTimeOffset(2026, 6, 15, 10, 0, 0, TimeSpan.Zero));
        using var _app = app;
        var client = CreateCookieClient(app);
        await RegisterAndAttachCsrfAsync(client, "reconcile@scrapbook.test", "Planner", TestSetup.Token);
        var trip = await CreateTripAsync(client, "Growing Plan", new DateOnly(2026, 7, 1), new DateOnly(2026, 7, 2));

        var before = Assert.Single((await GetJournalAsync(client)).Trips);
        var docBefore = JournalDocumentJson.TryDeserialize(before.ActiveChapter!.DocumentJson)!;
        Assert.Equal(3, docBefore.Pages.Count);

        var addResp = await client.PostAsJsonAsync(
            $"/api/trips/{trip.Id}/days",
            new CreateDayRequest(TripDayKind.Day, new DateOnly(2026, 7, 3), "Bonus day", null));
        Assert.Equal(HttpStatusCode.Created, addResp.StatusCode);
        var newDay = (await addResp.Content.ReadFromJsonAsync<TripDayDto>(JsonOptions))!;

        var after = Assert.Single((await GetJournalAsync(client)).Trips);
        var docAfter = JournalDocumentJson.TryDeserialize(after.ActiveChapter!.DocumentJson)!;
        Assert.Equal(4, docAfter.Pages.Count);
        Assert.Equal(newDay.Id.ToString(), docAfter.Pages[^1].DayId);
        Assert.Contains(newDay.Id, after.Days!.Select(d => d.DayId));
        Assert.Equal(before.ActiveChapter.Revision + 1, after.ActiveChapter.Revision);
    }

    [Fact]
    public async Task GetJournal_SecondRead_DoesNotBumpRevision()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, _) = CreateApp(baseFactory, new DateTimeOffset(2026, 6, 15, 10, 0, 0, TimeSpan.Zero));
        using var _app = app;
        var client = CreateCookieClient(app);
        await RegisterAndAttachCsrfAsync(client, "stable@scrapbook.test", "Steady", TestSetup.Token);
        var planned = await CreateTripAsync(client, "Planned", new DateOnly(2026, 7, 1), new DateOnly(2026, 7, 3));
        await CreateStopAsync(client, planned.Id, planned.Days[0].Id, "Vienna", 48.2082, 16.3738);
        await CreateTripAsync(client, "Someday", null, null);
        var past = await CreateTripAsync(client, "Past", new DateOnly(2026, 5, 1), new DateOnly(2026, 5, 2));
        await CreateStopAsync(client, past.Id, past.Days[0].Id, "Graz", 47.0707, 15.4395);

        var first = await GetJournalAsync(client);
        var second = await GetJournalAsync(client);

        Assert.Equal(3, first.Trips.Count);
        Assert.Equal(
            first.Trips.Select(t => (t.TripId, t.ActiveChapter!.Id, t.ActiveChapter.Revision, t.ActiveChapter.DocumentJson, t.ActiveChapter.UpdatedAt)),
            second.Trips.Select(t => (t.TripId, t.ActiveChapter!.Id, t.ActiveChapter.Revision, t.ActiveChapter.DocumentJson, t.ActiveChapter.UpdatedAt)));
        Assert.All(second.Trips, t => Assert.Equal(1, t.ActiveChapter!.Revision));
    }

    [Fact]
    public async Task SaveChapter_OnStaleRevisionAfterServerFill_Returns409WithLatest()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, _) = CreateApp(baseFactory, new DateTimeOffset(2026, 6, 15, 10, 0, 0, TimeSpan.Zero));
        using var _app = app;
        var client = CreateCookieClient(app);
        await RegisterAndAttachCsrfAsync(client, "stale@scrapbook.test", "Editor", TestSetup.Token);
        var trip = await CreateTripAsync(client, "Stale Plan", new DateOnly(2026, 7, 1), new DateOnly(2026, 7, 2));

        var held = Assert.Single((await GetJournalAsync(client)).Trips).ActiveChapter!;

        var addResp = await client.PostAsJsonAsync(
            $"/api/trips/{trip.Id}/days",
            new CreateDayRequest(TripDayKind.Day, new DateOnly(2026, 7, 3), "Bonus day", null));
        Assert.Equal(HttpStatusCode.Created, addResp.StatusCode);
        var filled = Assert.Single((await GetJournalAsync(client)).Trips).ActiveChapter!;
        Assert.Equal(held.Revision + 1, filled.Revision);

        var staleSave = await client.PutAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/chapter",
            new SaveJournalChapterRequest(held.Id, held.Revision, held.DocumentJson));

        Assert.Equal(HttpStatusCode.Conflict, staleSave.StatusCode);
        var conflict = (await staleSave.Content.ReadFromJsonAsync<JournalConflictResponseDto>(JsonOptions))!;
        Assert.Equal(filled.Revision, conflict.LatestChapter.Revision);
        Assert.Equal(filled.DocumentJson, conflict.LatestChapter.DocumentJson);
    }

    private static string ReadZipEntryText(byte[] zipBytes, string entryName)
    {
        using var ms = new MemoryStream(zipBytes);
        using var archive = new ZipArchive(ms, ZipArchiveMode.Read);
        var entry = archive.GetEntry(entryName);
        Assert.NotNull(entry);
        using var reader = new StreamReader(entry!.Open(), Encoding.UTF8);
        return reader.ReadToEnd();
    }

    private static byte[] StripJournalChapterFromZip(byte[] sourceZip)
    {
        using var inStream = new MemoryStream(sourceZip);
        using var outStream = new MemoryStream();
        using (var inArchive = new ZipArchive(inStream, ZipArchiveMode.Read))
        using (var outArchive = new ZipArchive(outStream, ZipArchiveMode.Create, leaveOpen: true))
        {
            foreach (var entry in inArchive.Entries)
            {
                var outEntry = outArchive.CreateEntry(entry.FullName, CompressionLevel.Optimal);
                if (entry.FullName == "trip.json")
                {
                    using var reader = new StreamReader(entry.Open(), Encoding.UTF8);
                    var json = reader.ReadToEnd();
                    using var doc = JsonDocument.Parse(json);
                    var node = System.Text.Json.Nodes.JsonNode.Parse(json)!.AsObject();
                    var tripObj = node["trip"]!.AsObject();
                    tripObj.Remove("journalChapter");
                    tripObj.Remove("sharedJournalEnabled");
                    using var writer = new StreamWriter(outEntry.Open(), Encoding.UTF8);
                    writer.Write(node.ToJsonString());
                }
                else
                {
                    using var src = entry.Open();
                    using var dst = outEntry.Open();
                    src.CopyTo(dst);
                }
            }
        }
        return outStream.ToArray();
    }
}
