using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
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

public sealed class JournalShareContentTests
{
    private static Task<HttpResponseMessage> GetSharedAttachmentAsync(HttpClient anon, string token, Guid attachmentId) =>
        anon.GetAsync($"/api/shares/{token}/attachments/{attachmentId}");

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
    public async Task FullTripShare_IncludeJournalFlag_AndLegacyIsolation()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, _) = CreateApp(baseFactory, new DateTimeOffset(2026, 8, 20, 12, 0, 0, TimeSpan.Zero));
        using var _app = app;

        var ownerClient = CreateCookieClient(app);
        var anonClient = CreateCookieClient(app);
        await RegisterAsync(ownerClient, "owner@fullshare.test", "Owner", TestSetup.Token);

        var trip = await CreateTripAsync(ownerClient, "Kyoto Autumn", new DateOnly(2026, 8, 1), new DateOnly(2026, 8, 3));
        var stop = (await CreateStopAsync(ownerClient, trip.Id, trip.Days[0].Id, "Fushimi Inari", 34.9671, 135.7727)).Stop;

        var journal = (await (await ownerClient.GetAsync("/api/atlas/journal")).Content.ReadFromJsonAsync<JournalResponseDto>(JsonOptions))!;
        var ch = journal.Trips[0].ActiveChapter!;
        var doc = JournalDocumentJson.TryDeserialize(ch.DocumentJson)!;
        doc.Pages.SelectMany(p => p.Elements).First(e => e.Type == "note").Text = "RED_TORII_GATES_JOURNAL_TEXT";
        Assert.Equal(HttpStatusCode.OK, (await ownerClient.PutAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/chapter",
            new SaveJournalChapterRequest(ch.Id, ch.Revision, JournalDocumentJson.Serialize(doc)))).StatusCode);

        Assert.Equal(HttpStatusCode.BadRequest, (await ownerClient.PostAsJsonAsync(
            $"/api/trips/{trip.Id}/shares",
            new CreateShareLinkRequest("Bad Days", ShareScopeType.Days, [trip.Days[0].Id], null, IncludeJournal: true))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await ownerClient.PostAsJsonAsync(
            $"/api/trips/{trip.Id}/shares",
            new CreateShareLinkRequest("Bad Stops", ShareScopeType.Stops, null, [stop.Id], IncludeJournal: true))).StatusCode);

        var legacyShare = (await (await ownerClient.PostAsJsonAsync(
            $"/api/trips/{trip.Id}/shares",
            new CreateShareLinkRequest("Legacy Link", ShareScopeType.FullTrip))).Content.ReadFromJsonAsync<ShareLinkDto>(JsonOptions))!;
        Assert.False(legacyShare.IncludeJournal);

        var legacyRaw = await (await anonClient.GetAsync($"/api/shares/{legacyShare.Token}")).Content.ReadAsStringAsync();
        Assert.DoesNotContain("RED_TORII_GATES_JOURNAL_TEXT", legacyRaw, StringComparison.Ordinal);
        var legacyDto = JsonSerializer.Deserialize<SharedTripDto>(legacyRaw, JsonOptions)!;
        Assert.Null(legacyDto.Journal);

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
    public async Task SharedJournal_PayloadHasNoUpcomingStopsOrCountries()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, clock) = CreateApp(baseFactory, new DateTimeOffset(2026, 9, 1, 12, 0, 0, TimeSpan.Zero));
        using var _app = app;
        var client = CreateCookieClient(app);
        var anon = CreateCookieClient(app);
        await RegisterAsync(client, "payload@share.test", "Sharer", TestSetup.Token);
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
        await RegisterAsync(client, "undated@share.test", "Sharer", TestSetup.Token);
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
        await RegisterAsync(client, "upcoming@share.test", "Sharer", TestSetup.Token);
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
        await RegisterAsync(client, "strip@share.test", "Sharer", TestSetup.Token);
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
        await RegisterAsync(client, "cover@share.test", "Sharer", TestSetup.Token);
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
        await RegisterAsync(client, "nobook@share.test", "Sharer", TestSetup.Token);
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
        await RegisterAsync(client, "before@share.test", "Sharer", TestSetup.Token);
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
        await RegisterAsync(ownerClient, "owner@private.share.test", "Owner", TestSetup.Token);
        var member = await RegisterAsync(memberClient, "member@private.share.test", "Member");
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
        await RegisterAsync(client, "stamp@share.test", "Sharer", TestSetup.Token);

        var earlier = await CreateTripAsync(client, "Venice 2024", new DateOnly(2024, 5, 1), new DateOnly(2024, 5, 2));
        await CreateStopAsync(client, earlier.Id, earlier.Days[0].Id, "Venice", 45.4408, 12.3155);

        var upcoming = undated
            ? await CreateTripAsync(client, "Someday Italy", null, null)
            : await CreateTripAsync(client, "Italy Next Month", new DateOnly(2026, 10, 1), new DateOnly(2026, 10, 3));
        await CreateStopAsync(client, upcoming.Id, upcoming.Days[0].Id, "Rome", 41.9028, 12.4964);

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
        await RegisterAsync(client, "stamp2@share.test", "Sharer", TestSetup.Token);
        var trip = await CreateTripAsync(client, "Tallinn Start", new DateOnly(2026, 9, 1), new DateOnly(2026, 9, 3));
        await CreateStopAsync(client, trip.Id, trip.Days[0].Id, "Tallinn", 59.4370, 24.7536);
        await CreateStopAsync(client, trip.Id, trip.Days[2].Id, "Vilnius", 54.6872, 25.2797);
        _ = await GetJournalAsync(client);
        var share = await CreateJournalShareAsync(client, trip.Id);

        var shared = await GetSharedJournalAsync(anon, share.Token);

        var stamps = ReadDocument(shared).Pages.SelectMany(p => p.Elements).Where(e => e.Type == "stamp").ToList();
        Assert.Equal(["EE"], stamps.Select(e => e.CountryCode!).ToArray());
    }

    [Fact]
    public async Task ARemovedFutureDaysPage_StaysOffTheLinkUntilItsDate_EvenAfterTheBrowserSavesWithoutTheField()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, clock) = CreateApp(baseFactory, new DateTimeOffset(2026, 7, 2, 10, 0, 0, TimeSpan.Zero));
        using var _app = app;
        var client = CreateCookieClient(app);
        var anon = app.CreateClient();
        await RegisterAsync(client, "retired@scrapbook.test", "Retired");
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
    public async Task SharedJournal_StoredV1Chapter_IsUpgradedAndStillFiltersUpcomingDays()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, _) = CreateApp(baseFactory, new DateTimeOffset(2026, 9, 2, 12, 0, 0, TimeSpan.Zero));
        using var _app = app;
        var client = CreateCookieClient(app);
        var anon = CreateCookieClient(app);
        var me = await RegisterAsync(client, "v1share@share.test", "Legacy", TestSetup.Token);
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
        await RegisterAsync(client, "pnr@share.test", "Sharer", TestSetup.Token);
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
}
