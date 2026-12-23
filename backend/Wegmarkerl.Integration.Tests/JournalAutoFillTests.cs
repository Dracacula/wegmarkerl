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

public sealed class JournalAutoFillTests
{
    [Fact]
    public async Task AdventCalendarUnlock_StaggersMultiCountryTripByStopDate()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, clock) = CreateApp(baseFactory, new DateTimeOffset(2026, 7, 1, 10, 0, 0, TimeSpan.Zero));
        using var _app = app;
        var client = CreateCookieClient(app);
        await RegisterAsync(client, "advent@scrapbook.test", "Advent", TestSetup.Token);

        var trip = await CreateTripAsync(client, "Alps to Venice", new DateOnly(2026, 7, 1), new DateOnly(2026, 7, 4));
        Assert.Equal(4, trip.Days.Count);

        await CreateStopAsync(client, trip.Id, trip.Days[0].Id, "Vienna", 48.2082, 16.3738);
        await CreateStopAsync(client, trip.Id, trip.Days[3].Id, "Venice", 45.4408, 12.3155);

        var day1Atlas = (await (await client.GetAsync("/api/atlas")).Content.ReadFromJsonAsync<AtlasResponseDto>(JsonOptions))!;
        Assert.Equal(1, day1Atlas.UnderFoilCount);
        Assert.Equal(1, day1Atlas.PlannedCount);

        var at = day1Atlas.Countries.Single(c => c.Code == "AT");
        Assert.Equal(AtlasCountryState.UnderFoil, at.State);
        Assert.Null(at.AvailableOn);

        var it = day1Atlas.Countries.Single(c => c.Code == "IT");
        Assert.Equal(AtlasCountryState.Planned, it.State);
        Assert.Equal(new DateOnly(2026, 7, 4), it.AvailableOn);

        var routeDay1 = Assert.Single(day1Atlas.Routes);
        Assert.Equal("AT", Assert.Single(routeDay1.Stops).CountryCode);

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
        var (app, clock) = CreateApp(baseFactory, new DateTimeOffset(2026, 7, 1, 10, 0, 0, TimeSpan.Zero));
        using var _app = app;
        var client = CreateCookieClient(app);
        await RegisterAsync(client, "autofill@scrapbook.test", "Writer", TestSetup.Token);

        var trip = await CreateTripAsync(client, "Danube Week", new DateOnly(2026, 7, 1), new DateOnly(2026, 7, 3));
        await CreateStopAsync(client, trip.Id, trip.Days[0].Id, "Vienna", 48.2082, 16.3738);
        await CreateStopAsync(client, trip.Id, trip.Days[1].Id, "Bratislava", 48.1486, 17.1077);
        await CreateStopAsync(client, trip.Id, trip.Days[2].Id, "Budapest", 47.4979, 19.0402);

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

        doc1.Pages[0].Elements.RemoveAll(e => e.Type == "stamp");
        doc1.Pages[0].ArrangedBy = JournalArrangedBy.User;
        doc1.Pages.SelectMany(p => p.Elements).First(e => e.Type == "note").Text = "Day 1 coffee by the canal";
        var saveResp = await client.PutAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/chapter",
            new SaveJournalChapterRequest(jt1.ActiveChapter.Id, jt1.ActiveChapter.Revision, JournalDocumentJson.Serialize(doc1)));
        Assert.Equal(HttpStatusCode.OK, saveResp.StatusCode);
        var savedChapter = (await saveResp.Content.ReadFromJsonAsync<JournalChapterDto>(JsonOptions))!;
        Assert.Equal(2, savedChapter.Revision);

        var reloadDay1 = (await (await client.GetAsync("/api/atlas/journal")).Content.ReadFromJsonAsync<JournalResponseDto>(JsonOptions))!;
        var docReload1 = JournalDocumentJson.TryDeserialize(reloadDay1.Trips[0].ActiveChapter!.DocumentJson)!;
        Assert.DoesNotContain(docReload1.Pages.SelectMany(p => p.Elements), e => e.Type == "stamp");
        Assert.Equal("Day 1 coffee by the canal", JournalAutoFillRules.ExtractPrimaryNoteText(docReload1));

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
        await RegisterAsync(client, "tickets@scrapbook.test", "Traveller", TestSetup.Token);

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
    public async Task ActiveTripJournal_HidesPhotosOfUpcomingDays_WhileListingTheirDayAndStop_UntilTheDayArrives()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, clock) = CreateApp(baseFactory, new DateTimeOffset(2026, 7, 1, 10, 0, 0, TimeSpan.Zero));
        using var _app = app;
        var client = CreateCookieClient(app);
        await RegisterAsync(client, "hidden-photo@scrapbook.test", "Writer", TestSetup.Token);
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

    [Fact]
    public async Task GetJournal_PlannedTrip_HasChapterWithDraftPagesAndUpcomingDays()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, _) = CreateApp(baseFactory, new DateTimeOffset(2026, 6, 15, 10, 0, 0, TimeSpan.Zero));
        using var _app = app;
        var client = CreateCookieClient(app);
        await RegisterAsync(client, "planned@scrapbook.test", "Planner", TestSetup.Token);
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
        await RegisterAsync(client, "undated@scrapbook.test", "Dreamer", TestSetup.Token);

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
        var zone = TimeZoneInfo.CreateCustomTimeZone("test+10", TimeSpan.FromHours(10), "test+10", "test+10");
        var (app, _) = CreateApp(baseFactory, new DateTimeOffset(2026, 6, 15, 20, 0, 0, TimeSpan.Zero), zone);
        using var _app = app;
        var client = CreateCookieClient(app);
        await RegisterAsync(client, "today@scrapbook.test", "Clock", TestSetup.Token);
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
        await RegisterAsync(client, "reconcile@scrapbook.test", "Planner", TestSetup.Token);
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
        await RegisterAsync(client, "stable@scrapbook.test", "Steady", TestSetup.Token);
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
        await RegisterAsync(client, "stale@scrapbook.test", "Editor", TestSetup.Token);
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

    [Fact]
    public async Task JournalDays_FlagWhichDayHoldsATicket_OnTheMemberPath()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var owner = factory.CreateCookieClient();
        await RegisterAsync(owner, "ticket@finalfix.test", "Owner");
        var trip = await CreatePastTripAsync(owner, "Ticket Trip");
        var stopId = await CreateAlfamaStopAsync(owner, trip);
        await UploadStopFileAsync(owner, trip.Id, stopId, AttachmentKind.TicketPdf, "rail", "application/pdf", MinimalPdfBytes);

        var journal = (await (await owner.GetAsync("/api/atlas/journal")).Content.ReadFromJsonAsync<JournalResponseDto>(JsonOptions))!;
        var days = journal.Trips.Single(t => t.TripId == trip.Id).Days!;

        Assert.Equal([true, false, false], days.Select(d => d.HasTicket));
    }
}
