using System.IO.Compression;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Wegmarkerl.API.Json;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.Businesslogic.Services;
using Wegmarkerl.DataAccess.Persistence;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Xunit;

namespace Wegmarkerl.Integration.Tests;

public sealed class JournalIntegrationTests
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        Converters = { new JsonStringEnumConverter(), new TimeOnlyJsonConverter() }
    };

    private sealed class MutableTimeProvider(DateTimeOffset initialUtc) : TimeProvider
    {
        private DateTimeOffset _utcNow = initialUtc;

        public override DateTimeOffset GetUtcNow() => _utcNow;

        public override TimeZoneInfo LocalTimeZone => TimeZoneInfo.Utc;

        public void SetUtcNow(DateTimeOffset value) => _utcNow = value;
    }

    private static (WebApplicationFactory<Program> App, MutableTimeProvider Clock) CreateApp(
        WegmarkerlWebApplicationFactory baseFactory,
        DateTimeOffset? initialUtc = null)
    {
        var clock = new MutableTimeProvider(initialUtc ?? new DateTimeOffset(2026, 6, 15, 12, 0, 0, TimeSpan.Zero));
        var app = baseFactory.WithWebHostBuilder(builder =>
            builder.ConfigureServices(services =>
            {
                services.RemoveAll<TimeProvider>();
                services.AddSingleton<TimeProvider>(clock);
            }));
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
        string name,
        string password = "Password123!")
    {
        var resp = await client.PostAsJsonAsync("/api/auth/register", new RegisterRequest(email, name, password, SetupToken: TestSetup.Token));
        resp.EnsureSuccessStatusCode();
        var me = await resp.Content.ReadFromJsonAsync<UserMeDto>(JsonOptions);
        Assert.NotNull(me);
        client.DefaultRequestHeaders.Remove("X-CSRF-Token");
        client.DefaultRequestHeaders.Add("X-CSRF-Token", me!.CsrfToken);
        return me;
    }

    private static async Task<TripDetailDto> CreateTripWithDayAsync(
        HttpClient client,
        string title,
        DateOnly? startDate,
        DateOnly? endDate)
    {
        var tripResp = await client.PostAsJsonAsync(
            "/api/trips",
            new CreateTripRequest(title, null, startDate, endDate, false));
        tripResp.EnsureSuccessStatusCode();
        var trip = (await tripResp.Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions))!;

        if (trip.Days.Count == 0)
        {
            var dayResp = await client.PostAsJsonAsync(
                $"/api/trips/{trip.Id}/days",
                new CreateDayRequest(TripDayKind.Day, startDate, "Day 1", null));
            dayResp.EnsureSuccessStatusCode();

            var detailResp = await client.GetAsync($"/api/trips/{trip.Id}");
            detailResp.EnsureSuccessStatusCode();
            trip = (await detailResp.Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions))!;
        }

        return trip;
    }

    private static async Task<StopMutationResponse> CreateStopAsync(
        HttpClient client,
        Guid tripId,
        Guid dayId,
        string title,
        double? lat,
        double? lon)
    {
        var resp = await client.PostAsJsonAsync(
            $"/api/trips/{tripId}/days/{dayId}/stops",
            new CreateStopRequest(title, null, null, null, null, lat, lon, null, null, null, null, null, false));
        resp.EnsureSuccessStatusCode();
        return (await resp.Content.ReadFromJsonAsync<StopMutationResponse>(JsonOptions))!;
    }

    private static async Task<AttachmentDto> UploadAttachmentAsync(
        HttpClient client,
        Guid tripId,
        AttachmentOwnerType ownerType,
        Guid ownerId,
        AttachmentKind kind,
        string label,
        string contentType,
        string fileName)
    {
        using var form = new MultipartFormDataContent();
        form.Add(new StringContent(ownerType.ToString()), "ownerType");
        form.Add(new StringContent(ownerId.ToString()), "ownerId");
        form.Add(new StringContent(kind.ToString()), "kind");
        form.Add(new StringContent(label), "label");

        byte[] bytes = contentType switch
        {
            "image/png" => [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D],
            "image/jpeg" => [0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10],
            "application/pdf" => Encoding.UTF8.GetBytes($"%PDF-1.4\n{fileName}"),
            _ => Encoding.UTF8.GetBytes($"dummy-content-for-{fileName}")
        };
        var content = new ByteArrayContent(bytes);
        content.Headers.ContentType = new MediaTypeHeaderValue(contentType);
        form.Add(content, "file", fileName);

        var resp = await client.PostAsync($"/api/trips/{tripId}/attachments", form);
        resp.EnsureSuccessStatusCode();
        return (await resp.Content.ReadFromJsonAsync<AttachmentDto>(JsonOptions))!;
    }

    private static async Task<AttachmentDto> UploadLinkAttachmentAsync(
        HttpClient client,
        Guid tripId,
        AttachmentOwnerType ownerType,
        Guid ownerId,
        string label,
        string externalUrl)
    {
        using var form = new MultipartFormDataContent();
        form.Add(new StringContent(ownerType.ToString()), "ownerType");
        form.Add(new StringContent(ownerId.ToString()), "ownerId");
        form.Add(new StringContent(AttachmentKind.Link.ToString()), "kind");
        form.Add(new StringContent(label), "label");
        form.Add(new StringContent(externalUrl), "externalUrl");

        var resp = await client.PostAsync($"/api/trips/{tripId}/attachments", form);
        resp.EnsureSuccessStatusCode();
        return (await resp.Content.ReadFromJsonAsync<AttachmentDto>(JsonOptions))!;
    }

    [Fact]
    public async Task GetJournal_OrdersOldestFirstThenUndated_ExcludesNonMemberTrips_AndComputesFirstVisitAndItinerary()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        // Server today: 2026-06-15
        using var app = CreateApp(baseFactory, new DateTimeOffset(2026, 6, 15, 12, 0, 0, TimeSpan.Zero)).App;
        var ownerClient = CreateCookieClient(app);
        var otherClient = CreateCookieClient(app);

        await RegisterAndAttachCsrfAsync(ownerClient, "owner@journal-order.test", "Owner");
        await RegisterAndAttachCsrfAsync(otherClient, "other@journal-order.test", "Other");

        // Later over trip (May 2026): revisits AT and visits IT for the first time, with multi-day itinerary + ungeocoded stop.
        var laterTrip = await CreateTripWithDayAsync(ownerClient, "May Return", new DateOnly(2026, 5, 10), new DateOnly(2026, 5, 11));
        var day1Id = laterTrip.Days[0].Id;
        var day2Id = laterTrip.Days[1].Id;
        await CreateStopAsync(ownerClient, laterTrip.Id, day2Id, "Venice Day 2", 45.4408, 12.3155); // IT
        await CreateStopAsync(ownerClient, laterTrip.Id, day1Id, "Graz Day 1", 47.0707, 15.4395); // AT
        await CreateStopAsync(ownerClient, laterTrip.Id, day1Id, "Ungeocoded Break", null, null); // no country

        // Earlier over trip (March 2026): first visit to AT.
        var earlierTrip = await CreateTripWithDayAsync(ownerClient, "March Vienna", new DateOnly(2026, 3, 1), new DateOnly(2026, 3, 3));
        await CreateStopAsync(ownerClient, earlierTrip.Id, earlierTrip.Days[0].Id, "Vienna", 48.2082, 16.3738); // AT

        // Over trip with 0 geocoded country stops -> included in journal with empty Countries list.
        var noGeoTrip = await CreateTripWithDayAsync(ownerClient, "No Coords Past", new DateOnly(2026, 2, 1), new DateOnly(2026, 2, 2));
        await CreateStopAsync(ownerClient, noGeoTrip.Id, noGeoTrip.Days[0].Id, "Nowhere", null, null);

        // Undated trip with country stop -> listed after every dated trip, upcoming, and unlocks no country.
        var undatedTrip = await CreateTripWithDayAsync(ownerClient, "Undated", null, null);
        await CreateStopAsync(ownerClient, undatedTrip.Id, undatedTrip.Days[0].Id, "Paris", 48.8566, 2.3522);

        // Active trip (started 2026-06-13, ends today 2026-06-15) -> included in journal with IsActive = true.
        var activeTrip = await CreateTripWithDayAsync(ownerClient, "Active Today", new DateOnly(2026, 6, 13), new DateOnly(2026, 6, 15));
        await CreateStopAsync(ownerClient, activeTrip.Id, activeTrip.Days[0].Id, "Berlin", 52.52, 13.405);

        // Future trip -> included in journal index with IsUpcoming = true (Atlas stays Planned, not UnderFoil).
        var futureTrip = await CreateTripWithDayAsync(ownerClient, "Future Trip", new DateOnly(2026, 7, 1), new DateOnly(2026, 7, 5));
        await CreateStopAsync(ownerClient, futureTrip.Id, futureTrip.Days[0].Id, "Madrid", 40.4168, -3.7038);

        // Non-member over trip -> excluded for owner.
        var otherTrip = await CreateTripWithDayAsync(otherClient, "Other User Trip", new DateOnly(2026, 1, 10), new DateOnly(2026, 1, 12));
        await CreateStopAsync(otherClient, otherTrip.Id, otherTrip.Days[0].Id, "Zurich", 47.3769, 8.5417);

        // Reveal AT only; IT and active-trip DE stay UnderFoil.
        Assert.Equal(HttpStatusCode.NoContent, (await ownerClient.PostAsync("/api/atlas/countries/AT/reveal", null)).StatusCode);

        var resp = await ownerClient.GetAsync("/api/atlas/journal");
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        var journal = await resp.Content.ReadFromJsonAsync<JournalResponseDto>(JsonOptions);
        Assert.NotNull(journal);

        Assert.Equal(1, journal!.ScratchedCount);
        Assert.Equal(2, journal.UnderFoilCount);
        Assert.Equal(6, journal.Trips.Count);

        // Oldest first: No Coords Past (Feb), March Vienna (Mar), May Return (May), Active Today (Jun), Future Trip (Jul), then Undated.
        Assert.Equal(noGeoTrip.Id, journal.Trips[0].TripId);
        Assert.Empty(journal.Trips[0].Countries);
        Assert.Equal(earlierTrip.Id, journal.Trips[1].TripId);
        Assert.Equal(laterTrip.Id, journal.Trips[2].TripId);
        Assert.Equal(activeTrip.Id, journal.Trips[3].TripId);
        Assert.True(journal.Trips[3].IsActive);
        Assert.False(journal.Trips[3].IsUpcoming);
        Assert.Equal("DE", Assert.Single(journal.Trips[3].Countries).Code);
        Assert.Equal(futureTrip.Id, journal.Trips[4].TripId);
        Assert.True(journal.Trips[4].IsUpcoming);
        Assert.False(journal.Trips[4].IsActive);
        Assert.Equal(AtlasCountryState.Planned, Assert.Single(journal.Trips[4].Countries).State);
        Assert.Equal(undatedTrip.Id, journal.Trips[5].TripId);
        Assert.True(journal.Trips[5].IsUpcoming);
        Assert.Empty(journal.Trips[5].Countries);

        // March trip: AT is Scratched and FirstVisit == true.
        var firstCountry = Assert.Single(journal.Trips[1].Countries);
        Assert.Equal("AT", firstCountry.Code);
        Assert.Equal(AtlasCountryState.Scratched, firstCountry.State);
        Assert.True(firstCountry.IsFirstVisit);
        Assert.True(journal.Trips[1].CanUploadPhotos);

        // May trip: strict itinerary order (Day 1 stops then Day 2 stops), AT repeat (IsFirstVisit false), IT first visit (IsFirstVisit true, UnderFoil).
        var secondTrip = journal.Trips[2];
        Assert.Equal(["Graz Day 1", "Ungeocoded Break", "Venice Day 2"], secondTrip.Stops.Select(s => s.Title));
        Assert.Equal<string?>(["AT", null, "IT"], secondTrip.Stops.Select(s => s.CountryCode));
        Assert.Equal(2, secondTrip.Countries.Count);
        Assert.Equal("AT", secondTrip.Countries[0].Code);
        Assert.Equal(AtlasCountryState.Scratched, secondTrip.Countries[0].State);
        Assert.False(secondTrip.Countries[0].IsFirstVisit);
        Assert.Equal("IT", secondTrip.Countries[1].Code);
        Assert.Equal(AtlasCountryState.UnderFoil, secondTrip.Countries[1].State);
        Assert.True(secondTrip.Countries[1].IsFirstVisit);
    }

    [Fact]
    public async Task GetJournal_IncludesOnlyImageAttachmentsAcrossAllOwners_NewestFirst()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        using var app = CreateApp(baseFactory).App;
        var ownerClient = CreateCookieClient(app);

        await RegisterAndAttachCsrfAsync(ownerClient, "owner@journal-images.test", "Owner");

        var trip = await CreateTripWithDayAsync(ownerClient, "Photo Trip", new DateOnly(2026, 4, 1), new DateOnly(2026, 4, 2));
        var dayId = trip.Days[0].Id;
        var stop1 = await CreateStopAsync(ownerClient, trip.Id, dayId, "Vienna", 48.2082, 16.3738);
        await CreateStopAsync(ownerClient, trip.Id, dayId, "Salzburg", 47.8095, 13.055);

        // Fetch trip detail to obtain the auto-created TravelLeg between stop1 and stop2.
        var detail = (await (await ownerClient.GetAsync($"/api/trips/{trip.Id}")).Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions))!;
        var legId = Assert.Single(detail.Days[0].Legs).Id;

        // Upload images across Trip, Day, Stop, and Leg in chronological order, plus non-Image kinds that must be excluded.
        var tripImg = await UploadAttachmentAsync(ownerClient, trip.Id, AttachmentOwnerType.Trip, trip.Id, AttachmentKind.Image, "Trip Shot", "image/png", "trip.png");
        await Task.Delay(25);
        await UploadAttachmentAsync(ownerClient, trip.Id, AttachmentOwnerType.Trip, trip.Id, AttachmentKind.TicketImage, "Boarding Pass", "image/png", "ticket.png");
        await Task.Delay(25);
        var dayImg = await UploadAttachmentAsync(ownerClient, trip.Id, AttachmentOwnerType.Day, dayId, AttachmentKind.Image, "Day Shot", "image/jpeg", "day.jpg");
        await Task.Delay(25);
        await UploadAttachmentAsync(ownerClient, trip.Id, AttachmentOwnerType.Day, dayId, AttachmentKind.TicketPdf, "Rail Ticket", "application/pdf", "rail.pdf");
        await Task.Delay(25);
        var stopImg = await UploadAttachmentAsync(ownerClient, trip.Id, AttachmentOwnerType.Stop, stop1.Stop.Id, AttachmentKind.Image, "Stop Shot", "image/png", "stop.png");
        await Task.Delay(25);
        await UploadLinkAttachmentAsync(ownerClient, trip.Id, AttachmentOwnerType.Stop, stop1.Stop.Id, "Museum Website", "https://example.com/museum");
        await Task.Delay(25);
        var legImg = await UploadAttachmentAsync(ownerClient, trip.Id, AttachmentOwnerType.Leg, legId, AttachmentKind.Image, "Leg Shot", "image/png", "leg.png");

        var journal = (await (await ownerClient.GetAsync("/api/atlas/journal")).Content.ReadFromJsonAsync<JournalResponseDto>(JsonOptions))!;
        var journalTrip = Assert.Single(journal.Trips);

        var expectedIds = new[] { legImg.Id, stopImg.Id, dayImg.Id, tripImg.Id };
        var expectedLabels = new[] { "Leg Shot", "Stop Shot", "Day Shot", "Trip Shot" };
        Assert.Equal(expectedIds, journalTrip.ImageAttachmentIds.ToArray());
        Assert.Equal(expectedIds, journalTrip.Images.Select(i => i.Id).ToArray());
        Assert.Equal(expectedLabels, journalTrip.Images.Select(i => i.Label).ToArray());
    }

    [Fact]
    public async Task JournalNotes_RolePermissions_Validation_Clear_AndPerUserIsolation()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        using var app = CreateApp(baseFactory).App;
        var ownerClient = CreateCookieClient(app);
        var editorClient = CreateCookieClient(app);
        var viewerClient = CreateCookieClient(app);
        var strangerClient = CreateCookieClient(app);

        var owner = await RegisterAndAttachCsrfAsync(ownerClient, "owner@journal-notes.test", "Owner");
        var editor = await RegisterAndAttachCsrfAsync(editorClient, "editor@journal-notes.test", "Editor");
        var viewer = await RegisterAndAttachCsrfAsync(viewerClient, "viewer@journal-notes.test", "Viewer");
        await RegisterAndAttachCsrfAsync(strangerClient, "stranger@journal-notes.test", "Stranger");

        var trip = await CreateTripWithDayAsync(ownerClient, "Shared Alpine Trip", new DateOnly(2026, 4, 10), new DateOnly(2026, 4, 12));
        await CreateStopAsync(ownerClient, trip.Id, trip.Days[0].Id, "Innsbruck", 47.2692, 11.4041);

        await TestMembers.AddViaInvitationAsync(ownerClient, editorClient, trip.Id, editor.Email, TripRole.Editor);
        await TestMembers.AddViaInvitationAsync(ownerClient, viewerClient, trip.Id, viewer.Email, TripRole.Viewer);

        // CanUploadPhotos reflects Owner/Editor vs Viewer.
        var ownerJournal = (await (await ownerClient.GetAsync("/api/atlas/journal")).Content.ReadFromJsonAsync<JournalResponseDto>(JsonOptions))!;
        var editorJournal = (await (await editorClient.GetAsync("/api/atlas/journal")).Content.ReadFromJsonAsync<JournalResponseDto>(JsonOptions))!;
        var viewerJournal = (await (await viewerClient.GetAsync("/api/atlas/journal")).Content.ReadFromJsonAsync<JournalResponseDto>(JsonOptions))!;
        Assert.True(Assert.Single(ownerJournal.Trips).CanUploadPhotos);
        Assert.True(Assert.Single(editorJournal.Trips).CanUploadPhotos);
        Assert.False(Assert.Single(viewerJournal.Trips).CanUploadPhotos);

        // Stranger gets 403 on existing trip; any user gets 404 on unknown trip.
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await strangerClient.PutAsJsonAsync($"/api/trips/{trip.Id}/journal-note", new SaveJournalNoteRequest("Snooping"))).StatusCode);
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await ownerClient.PutAsJsonAsync($"/api/trips/{Guid.NewGuid()}/journal-note", new SaveJournalNoteRequest("Missing"))).StatusCode);

        // Validation: > 2000 chars rejected with 400; exactly 2000 chars accepted.
        var tooLong = new string('x', 2001);
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await ownerClient.PutAsJsonAsync($"/api/trips/{trip.Id}/journal-note", new SaveJournalNoteRequest(tooLong))).StatusCode);

        var maxLenNote = new string('a', 2000);
        Assert.Equal(
            HttpStatusCode.NoContent,
            (await ownerClient.PutAsJsonAsync($"/api/trips/{trip.Id}/journal-note", new SaveJournalNoteRequest(maxLenNote))).StatusCode);

        // Viewer CAN save their own note, completely independent from Owner.
        Assert.Equal(
            HttpStatusCode.NoContent,
            (await viewerClient.PutAsJsonAsync($"/api/trips/{trip.Id}/journal-note", new SaveJournalNoteRequest("Viewer private memory"))).StatusCode);

        var ownerAfter = (await (await ownerClient.GetAsync("/api/atlas/journal")).Content.ReadFromJsonAsync<JournalResponseDto>(JsonOptions))!;
        var viewerAfter = (await (await viewerClient.GetAsync("/api/atlas/journal")).Content.ReadFromJsonAsync<JournalResponseDto>(JsonOptions))!;
        var editorAfter = (await (await editorClient.GetAsync("/api/atlas/journal")).Content.ReadFromJsonAsync<JournalResponseDto>(JsonOptions))!;
        Assert.Equal(maxLenNote, Assert.Single(ownerAfter.Trips).Note);
        Assert.Equal("Viewer private memory", Assert.Single(viewerAfter.Trips).Note);
        Assert.Equal(string.Empty, Assert.Single(editorAfter.Trips).Note);

        // Clearing to "" deletes the JournalNote row.
        Assert.Equal(
            HttpStatusCode.NoContent,
            (await ownerClient.PutAsJsonAsync($"/api/trips/{trip.Id}/journal-note", new SaveJournalNoteRequest(string.Empty))).StatusCode);

        var ownerCleared = (await (await ownerClient.GetAsync("/api/atlas/journal")).Content.ReadFromJsonAsync<JournalResponseDto>(JsonOptions))!;
        Assert.Equal(string.Empty, Assert.Single(ownerCleared.Trips).Note);

        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            Assert.False(await db.JournalNotes.AsNoTracking().AnyAsync(n => n.TripId == trip.Id && n.UserId == owner.Id));
            Assert.True(await db.JournalNotes.AsNoTracking().AnyAsync(n => n.TripId == trip.Id && n.UserId == viewer.Id));
        }
    }

    [Fact]
    public async Task JournalNotes_CascadeDeleteOnMemberRemoval_AndZeroLeakageInTripShareAndExport()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        using var app = CreateApp(baseFactory).App;
        var ownerClient = CreateCookieClient(app);
        var viewerClient = CreateCookieClient(app);
        var anonClient = CreateCookieClient(app);

        var owner = await RegisterAndAttachCsrfAsync(ownerClient, "owner@journal-leak.test", "Owner");
        var viewer = await RegisterAndAttachCsrfAsync(viewerClient, "viewer@journal-leak.test", "Viewer");

        var trip = await CreateTripWithDayAsync(ownerClient, "Confidential Alps", new DateOnly(2026, 4, 1), new DateOnly(2026, 4, 3));
        await CreateStopAsync(ownerClient, trip.Id, trip.Days[0].Id, "Salzburg", 47.8095, 13.055);
        await TestMembers.AddViaInvitationAsync(ownerClient, viewerClient, trip.Id, viewer.Email, TripRole.Viewer);

        const string ownerSecretNote = "SUPER_SECRET_OWNER_JOURNAL_MEMO_9911";
        const string viewerSecretNote = "SUPER_SECRET_VIEWER_JOURNAL_MEMO_8822";
        Assert.Equal(
            HttpStatusCode.NoContent,
            (await ownerClient.PutAsJsonAsync($"/api/trips/{trip.Id}/journal-note", new SaveJournalNoteRequest(ownerSecretNote))).StatusCode);
        Assert.Equal(
            HttpStatusCode.NoContent,
            (await viewerClient.PutAsJsonAsync($"/api/trips/{trip.Id}/journal-note", new SaveJournalNoteRequest(viewerSecretNote))).StatusCode);

        // Zero leakage in GET /api/trips/{id}.
        var detailJson = await (await ownerClient.GetAsync($"/api/trips/{trip.Id}")).Content.ReadAsStringAsync();
        Assert.DoesNotContain(ownerSecretNote, detailJson, StringComparison.Ordinal);
        Assert.DoesNotContain(viewerSecretNote, detailJson, StringComparison.Ordinal);
        Assert.DoesNotContain("journalNote", detailJson, StringComparison.OrdinalIgnoreCase);

        // Zero leakage in GET /api/shares/{token}.
        var shareResp = await ownerClient.PostAsJsonAsync(
            $"/api/trips/{trip.Id}/shares",
            new CreateShareLinkRequest("Public", ShareScopeType.FullTrip, [], [], true, true, null));
        shareResp.EnsureSuccessStatusCode();
        var share = (await shareResp.Content.ReadFromJsonAsync<ShareLinkDto>(JsonOptions))!;
        var sharedJson = await (await anonClient.GetAsync($"/api/shares/{share.Token}")).Content.ReadAsStringAsync();
        Assert.DoesNotContain(ownerSecretNote, sharedJson, StringComparison.Ordinal);
        Assert.DoesNotContain(viewerSecretNote, sharedJson, StringComparison.Ordinal);
        Assert.DoesNotContain("journalNote", sharedJson, StringComparison.OrdinalIgnoreCase);

        // Zero leakage in GET /api/trips/{id}/export ZIP.
        var exportResp = await ownerClient.GetAsync($"/api/trips/{trip.Id}/export");
        exportResp.EnsureSuccessStatusCode();
        var zipBytes = await exportResp.Content.ReadAsByteArrayAsync();
        using (var zipStream = new MemoryStream(zipBytes))
        using (var archive = new ZipArchive(zipStream, ZipArchiveMode.Read))
        {
            foreach (var entry in archive.Entries)
            {
                using var reader = new StreamReader(entry.Open(), Encoding.UTF8);
                var entryContent = await reader.ReadToEndAsync();
                Assert.DoesNotContain(ownerSecretNote, entryContent, StringComparison.Ordinal);
                Assert.DoesNotContain(viewerSecretNote, entryContent, StringComparison.Ordinal);
                Assert.DoesNotContain("journalNote", entryContent, StringComparison.OrdinalIgnoreCase);
            }
        }

        // Zero leakage in GET /api/admin/backup ZIP.
        Assert.Equal(UserRole.Admin, owner.Role);
        var backupResp = await ownerClient.GetAsync("/api/admin/backup");
        Assert.Equal(HttpStatusCode.OK, backupResp.StatusCode);
        var backupBytes = await backupResp.Content.ReadAsByteArrayAsync();
        using (var backupStream = new MemoryStream(backupBytes))
        using (var backupArchive = new ZipArchive(backupStream, ZipArchiveMode.Read))
        {
            Assert.NotNull(backupArchive.GetEntry("backup.json"));
            foreach (var entry in backupArchive.Entries)
            {
                using var reader = new StreamReader(entry.Open(), Encoding.UTF8);
                var entryContent = await reader.ReadToEndAsync();
                Assert.DoesNotContain(ownerSecretNote, entryContent, StringComparison.Ordinal);
                Assert.DoesNotContain(viewerSecretNote, entryContent, StringComparison.Ordinal);
                Assert.DoesNotContain("journalNote", entryContent, StringComparison.OrdinalIgnoreCase);
            }
        }

        // Removing Viewer member cascades and deletes only Viewer's JournalNote.
        var removeResp = await ownerClient.DeleteAsync($"/api/trips/{trip.Id}/members/{viewer.Id}");
        Assert.Equal(HttpStatusCode.NoContent, removeResp.StatusCode);

        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            Assert.False(await db.JournalNotes.AsNoTracking().AnyAsync(n => n.TripId == trip.Id && n.UserId == viewer.Id));
            Assert.True(await db.JournalNotes.AsNoTracking().AnyAsync(n => n.TripId == trip.Id && n.UserId == owner.Id));
        }

        // Deleting the trip cascades and deletes Owner's JournalNote.
        var deleteTripResp = await ownerClient.DeleteAsync($"/api/trips/{trip.Id}");
        Assert.Equal(HttpStatusCode.NoContent, deleteTripResp.StatusCode);

        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            Assert.False(await db.JournalNotes.AsNoTracking().AnyAsync(n => n.TripId == trip.Id));
        }
    }

    private sealed class ConcurrentInsertRaceInterceptor(
        DbContextOptions<WegmarkerlDbContext> peerOptions,
        Guid tripId,
        Guid userId,
        string racedText,
        DateTimeOffset racedAt) : SaveChangesInterceptor
    {
        private bool _injected;

        public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(
            DbContextEventData eventData,
            InterceptionResult<int> result,
            CancellationToken cancellationToken = default)
        {
            if (!_injected)
            {
                _injected = true;
                await using var peerDb = new WegmarkerlDbContext(peerOptions);
                peerDb.JournalNotes.Add(new JournalNote
                {
                    TripId = tripId,
                    UserId = userId,
                    Text = racedText,
                    UpdatedAt = racedAt
                });
                await peerDb.SaveChangesAsync(cancellationToken);
            }

            return result;
        }
    }

    [Fact]
    public async Task SaveJournalNote_HandlesConcurrentInsertRace_AndRepeatedUpserts()
    {
        var tempDbPath = Path.Combine(Path.GetTempPath(), $"wegmarkerl-journal-race-{Guid.NewGuid():N}.db");
        try
        {
            var baseOptions = new DbContextOptionsBuilder<WegmarkerlDbContext>()
                .UseSqlite($"Data Source={tempDbPath}")
                .Options;

            var userId = Guid.NewGuid();
            var tripId = Guid.NewGuid();
            var now = new DateTimeOffset(2026, 6, 15, 12, 0, 0, TimeSpan.Zero);

            await using (var setupDb = new WegmarkerlDbContext(baseOptions))
            {
                await setupDb.Database.EnsureCreatedAsync();
                setupDb.Users.Add(new User
                {
                    Id = userId,
                    Email = "race@journal.test",
                    DisplayName = "Race",
                    PasswordHash = "hash",
                    SecurityStamp = "stamp",
                    Locale = "en",
                    Role = UserRole.User,
                    CreatedAt = now
                });
                setupDb.Trips.Add(new Trip
                {
                    Id = tripId,
                    Title = "Race Trip",
                    StartDate = new DateOnly(2026, 4, 1),
                    EndDate = new DateOnly(2026, 4, 2),
                    CreatedAt = now,
                    UpdatedAt = now
                });
                setupDb.TripMembers.Add(new TripMember
                {
                    TripId = tripId,
                    UserId = userId,
                    Role = TripRole.Viewer
                });
                await setupDb.SaveChangesAsync();
            }

            var racingOptions = new DbContextOptionsBuilder<WegmarkerlDbContext>()
                .UseSqlite($"Data Source={tempDbPath}")
                .AddInterceptors(new ConcurrentInsertRaceInterceptor(baseOptions, tripId, userId, "Raced earlier note", now))
                .Options;

            await using (var racingDb = new WegmarkerlDbContext(racingOptions))
            using (var memoryCache = new MemoryCache(new MemoryCacheOptions()))
            {
                var clock = new MutableTimeProvider(now.AddSeconds(5));
                var auth = new TripAuthorizationService(racingDb, new ShareTokenCache(memoryCache), clock);
                var service = CreateAtlasService(racingDb, auth, clock);

                await service.SaveJournalNoteAsync(tripId, userId, "Winning latest note");
                await service.SaveJournalNoteAsync(tripId, userId, "Updated after race");
            }

            await using (var verifyDb = new WegmarkerlDbContext(baseOptions))
            {
                var note = await verifyDb.JournalNotes.AsNoTracking().SingleAsync(n => n.TripId == tripId && n.UserId == userId);
                Assert.Equal("Updated after race", note.Text);
            }
        }
        finally
        {
            SqliteConnection.ClearAllPools();
            if (File.Exists(tempDbPath))
            {
                File.Delete(tempDbPath);
            }
        }
    }

    private static AtlasService CreateAtlasService(WegmarkerlDbContext db, TripAuthorizationService auth, TimeProvider clock)
    {
        var journal = new JournalService(db, auth, clock);
        return new AtlasService(db, new CountryLookup(), auth, clock, journal, new JournalReadService(db, clock, journal));
    }

    private sealed class ConcurrentDeleteDuringUpdateInterceptor : SaveChangesInterceptor
    {
        public bool Enabled { get; set; }
        public bool RemoveMemberInsteadOfNote { get; set; }
        public bool Injected { get; private set; }
        public bool ConcurrencyExceptionObserved { get; private set; }
        public int JournalNoteSaveAttempts { get; private set; }

        public void Reset(bool enabled, bool removeMemberInsteadOfNote)
        {
            Enabled = enabled;
            RemoveMemberInsteadOfNote = removeMemberInsteadOfNote;
            Injected = false;
            ConcurrencyExceptionObserved = false;
            JournalNoteSaveAttempts = 0;
        }

        public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(
            DbContextEventData eventData,
            InterceptionResult<int> result,
            CancellationToken cancellationToken = default)
        {
            if (Enabled && eventData.Context is WegmarkerlDbContext ctx)
            {
                var noteEntry = ctx.ChangeTracker.Entries<JournalNote>()
                    .FirstOrDefault(e => e.State is EntityState.Added or EntityState.Modified or EntityState.Deleted);

                if (noteEntry is not null)
                {
                    JournalNoteSaveAttempts++;
                }

                if (!Injected && noteEntry is { State: EntityState.Modified })
                {
                    Injected = true;
                    var tripId = noteEntry.Entity.TripId;
                    var userId = noteEntry.Entity.UserId;
                    if (RemoveMemberInsteadOfNote)
                    {
                        await ctx.TripMembers
                            .Where(m => m.TripId == tripId && m.UserId == userId)
                            .ExecuteDeleteAsync(cancellationToken);
                    }
                    else
                    {
                        await ctx.JournalNotes
                            .Where(n => n.TripId == tripId && n.UserId == userId)
                            .ExecuteDeleteAsync(cancellationToken);
                    }
                }
            }

            return result;
        }

        public override ValueTask<InterceptionResult> ThrowingConcurrencyExceptionAsync(
            ConcurrencyExceptionEventData eventData,
            InterceptionResult result,
            CancellationToken cancellationToken = default)
        {
            ConcurrencyExceptionObserved = true;
            return ValueTask.FromResult(result);
        }

        public override Task SaveChangesFailedAsync(
            DbContextErrorEventData eventData,
            CancellationToken cancellationToken = default)
        {
            if (eventData.Exception is DbUpdateConcurrencyException)
            {
                ConcurrencyExceptionObserved = true;
            }

            return Task.CompletedTask;
        }
    }

    [Fact]
    public async Task SaveJournalNote_HandlesConcurrentUpdateVsDeleteRace_AndConcurrentMemberRemoval()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        await using var connection = new SqliteConnection("DataSource=:memory:");
        await connection.OpenAsync();
        var interceptor = new ConcurrentDeleteDuringUpdateInterceptor();
        var clock = new MutableTimeProvider(new DateTimeOffset(2026, 6, 15, 12, 0, 0, TimeSpan.Zero));

        using var app = baseFactory.WithWebHostBuilder(builder =>
            builder.ConfigureServices(services =>
            {
                services.RemoveAll<TimeProvider>();
                services.AddSingleton<TimeProvider>(clock);
                services.RemoveAll<DbContextOptions<WegmarkerlDbContext>>();
                services.AddDbContext<WegmarkerlDbContext>(options =>
                    options.UseSqlite(connection, o => o.UseQuerySplittingBehavior(QuerySplittingBehavior.SplitQuery))
                        .AddInterceptors(interceptor));
            }));

        var ownerClient = CreateCookieClient(app);
        var viewerClient = CreateCookieClient(app);
        await RegisterAndAttachCsrfAsync(ownerClient, "owner@journal-concurrency.test", "Owner");
        var viewer = await RegisterAndAttachCsrfAsync(viewerClient, "viewer@journal-concurrency.test", "Viewer");

        var trip = await CreateTripWithDayAsync(ownerClient, "Concurrency Alps", new DateOnly(2026, 4, 1), new DateOnly(2026, 4, 3));
        await CreateStopAsync(ownerClient, trip.Id, trip.Days[0].Id, "Vienna", 48.2082, 16.3738);
        await TestMembers.AddViaInvitationAsync(ownerClient, viewerClient, trip.Id, viewer.Email, TripRole.Viewer);

        // Seed initial notes for Owner and Viewer.
        Assert.Equal(
            HttpStatusCode.NoContent,
            (await ownerClient.PutAsJsonAsync($"/api/trips/{trip.Id}/journal-note", new SaveJournalNoteRequest("Initial owner note"))).StatusCode);
        Assert.Equal(
            HttpStatusCode.NoContent,
            (await viewerClient.PutAsJsonAsync($"/api/trips/{trip.Id}/journal-note", new SaveJournalNoteRequest("Initial viewer note"))).StatusCode);

        // Concurrent delete during update triggers DbUpdateConcurrencyException, retries, and preserves the new text with 204.
        interceptor.Reset(enabled: true, removeMemberInsteadOfNote: false);
        var updateResp = await ownerClient.PutAsJsonAsync(
            $"/api/trips/{trip.Id}/journal-note",
            new SaveJournalNoteRequest("Preserved after delete race"));
        Assert.Equal(HttpStatusCode.NoContent, updateResp.StatusCode);
        Assert.True(interceptor.Injected);
        Assert.True(interceptor.ConcurrencyExceptionObserved);
        Assert.Equal(2, interceptor.JournalNoteSaveAttempts);

        var ownerJournal = (await (await ownerClient.GetAsync("/api/atlas/journal")).Content.ReadFromJsonAsync<JournalResponseDto>(JsonOptions))!;
        Assert.Equal("Preserved after delete race", Assert.Single(ownerJournal.Trips).Note);

        // Concurrent member removal during update triggers DbUpdateConcurrencyException, re-verifies auth, and returns 403 (not 500).
        interceptor.Reset(enabled: true, removeMemberInsteadOfNote: true);
        var removedMemberResp = await viewerClient.PutAsJsonAsync(
            $"/api/trips/{trip.Id}/journal-note",
            new SaveJournalNoteRequest("Should be rejected after removal"));
        Assert.Equal(HttpStatusCode.Forbidden, removedMemberResp.StatusCode);
        Assert.True(interceptor.Injected);
        Assert.True(interceptor.ConcurrencyExceptionObserved);
        Assert.Equal(1, interceptor.JournalNoteSaveAttempts);
    }

    [Fact]
    public async Task SaveJournalNote_RejectsNullBodyAndEmbeddedNul_WhileNullTextClearsNote()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        using var app = CreateApp(baseFactory).App;
        var ownerClient = CreateCookieClient(app);

        var owner = await RegisterAndAttachCsrfAsync(ownerClient, "owner@journal-validation.test", "Owner");
        var trip = await CreateTripWithDayAsync(ownerClient, "Validation Trip", new DateOnly(2026, 4, 1), new DateOnly(2026, 4, 2));
        await CreateStopAsync(ownerClient, trip.Id, trip.Days[0].Id, "Graz", 47.0707, 15.4395);

        Assert.Equal(
            HttpStatusCode.NoContent,
            (await ownerClient.PutAsJsonAsync($"/api/trips/{trip.Id}/journal-note", new SaveJournalNoteRequest("Keep this memory"))).StatusCode);

        // Literal JSON null body -> 400 BadRequest and must NOT delete the existing note.
        using (var nullBody = new StringContent("null", Encoding.UTF8, "application/json"))
        {
            var resp = await ownerClient.PutAsync($"/api/trips/{trip.Id}/journal-note", nullBody);
            Assert.Equal(HttpStatusCode.BadRequest, resp.StatusCode);
        }

        var afterNullBody = (await (await ownerClient.GetAsync("/api/atlas/journal")).Content.ReadFromJsonAsync<JournalResponseDto>(JsonOptions))!;
        Assert.Equal("Keep this memory", Assert.Single(afterNullBody.Trips).Note);

        // Embedded NUL character -> 400 BadRequest and preserves existing note.
        var nulResp = await ownerClient.PutAsJsonAsync(
            $"/api/trips/{trip.Id}/journal-note",
            new SaveJournalNoteRequest("hello\0world"));
        Assert.Equal(HttpStatusCode.BadRequest, nulResp.StatusCode);

        var afterNul = (await (await ownerClient.GetAsync("/api/atlas/journal")).Content.ReadFromJsonAsync<JournalResponseDto>(JsonOptions))!;
        Assert.Equal("Keep this memory", Assert.Single(afterNul.Trips).Note);

        // Explicit { "text": null } -> 204 NoContent and clears the note row.
        using (var clearBody = new StringContent("{\"text\":null}", Encoding.UTF8, "application/json"))
        {
            var resp = await ownerClient.PutAsync($"/api/trips/{trip.Id}/journal-note", clearBody);
            Assert.Equal(HttpStatusCode.NoContent, resp.StatusCode);
        }

        var afterClear = (await (await ownerClient.GetAsync("/api/atlas/journal")).Content.ReadFromJsonAsync<JournalResponseDto>(JsonOptions))!;
        Assert.Equal(string.Empty, Assert.Single(afterClear.Trips).Note);

        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
        Assert.False(await db.JournalNotes.AsNoTracking().AnyAsync(n => n.TripId == trip.Id && n.UserId == owner.Id));
    }

    [Fact]
    public async Task GetJournal_EnforcesDayAfterBoundary_SingleSidedDates_AndFirstVisitTieBreaking()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        // Server today: 2026-06-15
        using var app = CreateApp(baseFactory, new DateTimeOffset(2026, 6, 15, 12, 0, 0, TimeSpan.Zero)).App;
        var client = CreateCookieClient(app);

        await RegisterAndAttachCsrfAsync(client, "owner@journal-boundaries.test", "Owner");

        // Advent-calendar unlock boundary: trips starting on or before today (2026-06-15) are included; tomorrow (2026-06-16) is excluded.
        var endedYesterday = await CreateTripWithDayAsync(client, "Ended Yesterday", new DateOnly(2026, 6, 12), new DateOnly(2026, 6, 14));
        await CreateStopAsync(client, endedYesterday.Id, endedYesterday.Days[0].Id, "Vienna", 48.2082, 16.3738); // AT

        var endsToday = await CreateTripWithDayAsync(client, "Ends Today", new DateOnly(2026, 6, 12), new DateOnly(2026, 6, 15));
        await CreateStopAsync(client, endsToday.Id, endsToday.Days[0].Id, "Paris", 48.8566, 2.3522); // FR

        // StartDate-only trips: past and today included.
        var startOnlyPast = await CreateTripWithDayAsync(client, "Start Only Past", new DateOnly(2026, 5, 1), null);
        await CreateStopAsync(client, startOnlyPast.Id, startOnlyPast.Days[0].Id, "Rome", 41.9028, 12.4964); // IT

        var startOnlyToday = await CreateTripWithDayAsync(client, "Start Only Today", new DateOnly(2026, 6, 15), null);
        await CreateStopAsync(client, startOnlyToday.Id, startOnlyToday.Days[0].Id, "Madrid", 40.4168, -3.7038); // ES

        // EndDate-only trips: past and today included.
        var endOnlyPast = await CreateTripWithDayAsync(client, "End Only Past", null, new DateOnly(2026, 5, 10));
        await CreateStopAsync(client, endOnlyPast.Id, endOnlyPast.Days[0].Id, "Zurich", 47.3769, 8.5417); // CH

        var endOnlyToday = await CreateTripWithDayAsync(client, "End Only Today", null, new DateOnly(2026, 6, 15));
        await CreateStopAsync(client, endOnlyToday.Id, endOnlyToday.Days[0].Id, "Amsterdam", 52.3676, 4.9041); // NL

        // Starts tomorrow -> excluded.
        var startsTomorrow = await CreateTripWithDayAsync(client, "Starts Tomorrow", new DateOnly(2026, 6, 16), new DateOnly(2026, 6, 18));
        await CreateStopAsync(client, startsTomorrow.Id, startsTomorrow.Days[0].Id, "Lisbon", 38.7223, -9.1393); // PT

        // Identical-date tie-breaking for IsFirstVisit on DE.
        var tieTripA = await CreateTripWithDayAsync(client, "Tie Trip A", new DateOnly(2026, 4, 1), new DateOnly(2026, 4, 3));
        await CreateStopAsync(client, tieTripA.Id, tieTripA.Days[0].Id, "Berlin", 52.52, 13.405); // DE

        var tieTripB = await CreateTripWithDayAsync(client, "Tie Trip B", new DateOnly(2026, 4, 1), new DateOnly(2026, 4, 3));
        await CreateStopAsync(client, tieTripB.Id, tieTripB.Days[0].Id, "Munich", 48.1351, 11.582); // DE

        var orderedTieIds = new[] { tieTripA.Id, tieTripB.Id }.OrderBy(id => id).ToArray();
        var orderedTodaySingleSided = new[] { startOnlyToday.Id, endOnlyToday.Id }.OrderBy(id => id).ToArray();

        var journal = (await (await client.GetAsync("/api/atlas/journal")).Content.ReadFromJsonAsync<JournalResponseDto>(JsonOptions))!;

        var expectedOrder = new[]
        {
            orderedTieIds[0],
            orderedTieIds[1],
            startOnlyPast.Id,
            endOnlyPast.Id,
            endedYesterday.Id,
            endsToday.Id,
            orderedTodaySingleSided[0],
            orderedTodaySingleSided[1],
            startsTomorrow.Id
        };
        Assert.Equal(expectedOrder, journal.Trips.Select(t => t.TripId).ToArray());
        Assert.Equal(0, journal.ScratchedCount);
        Assert.Equal(7, journal.UnderFoilCount);

        // Identical-date tie-breaking: smaller TripId wins IsFirstVisit == true, larger TripId gets false.
        var firstTieDe = Assert.Single(journal.Trips[0].Countries);
        var secondTieDe = Assert.Single(journal.Trips[1].Countries);
        Assert.Equal("DE", firstTieDe.Code);
        Assert.True(firstTieDe.IsFirstVisit);
        Assert.Equal("DE", secondTieDe.Code);
        Assert.False(secondTieDe.IsFirstVisit);

        // Single-sided and Advent-calendar boundary trips each carry their expected country and IsActive/IsUpcoming flags.
        Assert.Equal("IT", Assert.Single(journal.Trips[2].Countries).Code);
        Assert.Equal("CH", Assert.Single(journal.Trips[3].Countries).Code);
        Assert.Equal("AT", Assert.Single(journal.Trips[4].Countries).Code);
        Assert.False(journal.Trips[4].IsActive);
        Assert.Equal("FR", Assert.Single(journal.Trips[5].Countries).Code);
        Assert.True(journal.Trips[5].IsActive);
        Assert.True(journal.Trips[6].IsActive);
        Assert.True(journal.Trips[7].IsActive);
        Assert.True(journal.Trips[8].IsUpcoming);
        Assert.False(journal.Trips[8].IsActive);
        Assert.Equal(AtlasCountryState.Planned, Assert.Single(journal.Trips[8].Countries).State);
    }

    [Fact]
    public async Task JournalEndpoints_EnforceAuthenticationAndCsrf()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        using var app = CreateApp(baseFactory).App;
        var ownerClient = CreateCookieClient(app);
        var anonClient = CreateCookieClient(app);

        await RegisterAndAttachCsrfAsync(ownerClient, "owner@journal-auth.test", "Owner");
        var trip = await CreateTripWithDayAsync(ownerClient, "Auth Check Trip", new DateOnly(2026, 4, 1), new DateOnly(2026, 4, 2));
        await CreateStopAsync(ownerClient, trip.Id, trip.Days[0].Id, "Vienna", 48.2082, 16.3738);

        // Unauthenticated requests return 401.
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonClient.GetAsync("/api/atlas/journal")).StatusCode);
        Assert.Equal(
            HttpStatusCode.Unauthorized,
            (await anonClient.PutAsJsonAsync($"/api/trips/{trip.Id}/journal-note", new SaveJournalNoteRequest("Anon"))).StatusCode);

        // Authenticated PUT without CSRF token returns 403 and does not persist the note.
        ownerClient.DefaultRequestHeaders.Remove("X-CSRF-Token");
        var noCsrfResp = await ownerClient.PutAsJsonAsync(
            $"/api/trips/{trip.Id}/journal-note",
            new SaveJournalNoteRequest("No CSRF"));
        Assert.Equal(HttpStatusCode.Forbidden, noCsrfResp.StatusCode);

        var journal = (await (await ownerClient.GetAsync("/api/atlas/journal")).Content.ReadFromJsonAsync<JournalResponseDto>(JsonOptions))!;
        Assert.Equal(string.Empty, Assert.Single(journal.Trips).Note);
    }
}
