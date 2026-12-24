using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.Entities.Enums;
using Xunit;

namespace Wegmarkerl.Businesslogic.Tests;

public sealed class JournalShareDocumentTests
{
    private static readonly DateOnly Today = new(2026, 7, 2);

    private static JournalAutoFillDayFact Day(
        Guid id,
        int sortOrder,
        DateOnly? date,
        TripDayKind kind = TripDayKind.Day,
        int? dayNumber = null) =>
        new(id, kind, date, dayNumber ?? (kind == TripDayKind.Day ? sortOrder : null), sortOrder, false, [], null, null);

    private static JournalPageDoc Opener() => new() { Id = "opener", Kind = JournalPageKinds.Opener };

    private static JournalPageDoc DayPage(Guid dayId, params JournalElementDoc[] elements) =>
        new() { Id = $"p-{dayId}", Kind = JournalPageKinds.Day, DayId = dayId.ToString(), Elements = [.. elements] };

    private static JournalPageDoc Custom(string id, params JournalElementDoc[] elements) =>
        new() { Id = id, Kind = JournalPageKinds.Custom, Elements = [.. elements] };

    private static JournalElementDoc Photo(Guid attachmentId) =>
        JournalBuilders.Photo($"ph-{attachmentId}", attachmentId);

    private static JournalElementDoc Strip(params Guid[] attachmentIds) =>
        new() { Id = $"st-{Guid.NewGuid()}", Type = "photo-strip", AttachmentIds = attachmentIds.Select(i => i.ToString()).ToList() };

    private static JournalElementDoc DayGallery(Guid dayId) =>
        new() { Id = $"g-{dayId}", Type = "gallery", Scope = "day", DayId = dayId.ToString() };

    private static JournalElementDoc AllGallery() => new() { Id = "g-all", Type = "gallery", Scope = "all" };

    private static JournalDocument Doc(params JournalPageDoc[] pages) => new() { Pages = [.. pages] };

    [Fact]
    public void Build_DropsGalleryFitsOfPhotosTheLinkDoesNotShow()
    {
        var past = Guid.NewGuid();
        var future = Guid.NewGuid();
        var shown = Guid.NewGuid();
        var hidden = Guid.NewGuid();
        var gallery = AllGallery();
        gallery.Fits = new()
        {
            [shown.ToString()] = new JournalPhotoFitDoc { X = 0.1, Y = 0.5, Zoom = 2 },
            [hidden.ToString()] = new JournalPhotoFitDoc { X = 0.9, Y = 0.5, Zoom = 2 },
        };

        var view = JournalShareDocument.Build(
            Doc(Opener(), DayPage(past, gallery)),
            [Day(past, 1, new DateOnly(2026, 7, 1)), Day(future, 2, new DateOnly(2026, 7, 5))],
            [(shown, past), (hidden, future)],
            Today);

        Assert.Equal([shown.ToString()], view.Document.Pages.SelectMany(p => p.Elements).Single().Fits!.Keys);
        Assert.DoesNotContain(hidden.ToString(), JournalDocumentJson.Serialize(view.Document));
    }

    [Fact]
    public void Build_NeverCarriesTheRetiredStamps()
    {
        var day = Guid.NewGuid();
        var doc = Doc(Opener(), DayPage(day));
        doc.RetiredStamps = [new JournalRetiredStamp { Id = "s-gone", CountryCode = "IT" }];

        var view = JournalShareDocument.Build(doc, [Day(day, 1, new DateOnly(2026, 7, 1))], [], Today);

        Assert.Null(view.Document.RetiredStamps);
        Assert.DoesNotContain("retiredStamps", JournalDocumentJson.Serialize(view.Document));
        Assert.NotNull(doc.RetiredStamps);
    }

    [Fact]
    public void Build_NeverCarriesTheRetiredPages()
    {
        var day = Guid.NewGuid();
        var doc = Doc(Opener(), DayPage(day));
        doc.RetiredPages = [new JournalRetiredPage { Id = "page-gone", Date = "2026-07-09" }];

        var view = JournalShareDocument.Build(doc, [Day(day, 1, new DateOnly(2026, 7, 1))], [], Today);

        var json = JournalDocumentJson.Serialize(view.Document);
        Assert.Null(view.Document.RetiredPages);
        Assert.DoesNotContain("retiredPages", json);
        Assert.DoesNotContain("page-gone", json);
        Assert.NotNull(doc.RetiredPages);
    }

    [Fact]
    public void Build_RemovesUpcomingDayPagesAndFollowingCustomPages()
    {
        var past = Guid.NewGuid();
        var today = Guid.NewGuid();
        var future1 = Guid.NewGuid();
        var future2 = Guid.NewGuid();
        var days = new[]
        {
            Day(past, 1, new DateOnly(2026, 7, 1)),
            Day(today, 2, Today),
            Day(future1, 3, new DateOnly(2026, 7, 3)),
            Day(future2, 4, new DateOnly(2026, 7, 4))
        };
        var doc = Doc(
            Opener(),
            Custom("c-before-days"),
            DayPage(past),
            Custom("c-after-past"),
            DayPage(today),
            DayPage(future1),
            Custom("c-after-future1"),
            Custom("c-after-future1-too"),
            DayPage(future2),
            Custom("c-after-future2"));

        var view = JournalShareDocument.Build(doc, days, [], Today);

        Assert.Equal(
            ["opener", "c-before-days", $"p-{past}", "c-after-past", $"p-{today}"],
            view.Document.Pages.Select(p => p.Id).ToArray());
        Assert.Null(view.BeginsOn);
    }

    [Fact]
    public void Build_AfterAHiddenStretch_ADayPageOfAPastDayIsKeptAgain()
    {
        var past = Guid.NewGuid();
        var future = Guid.NewGuid();
        var pastLater = Guid.NewGuid();
        var days = new[]
        {
            Day(past, 1, new DateOnly(2026, 7, 1)),
            Day(future, 2, new DateOnly(2026, 7, 9)),
            Day(pastLater, 3, new DateOnly(2026, 7, 2))
        };
        var doc = Doc(Opener(), DayPage(past), DayPage(future), Custom("hidden"), DayPage(pastLater), Custom("shown"));

        var view = JournalShareDocument.Build(doc, days, [], Today);

        Assert.Equal(
            ["opener", $"p-{past}", $"p-{pastLater}", "shown"],
            view.Document.Pages.Select(p => p.Id).ToArray());
    }

    [Fact]
    public void Build_UndatedDays_NeverShared()
    {
        var undated = Guid.NewGuid();
        var undatedPhoto = Guid.NewGuid();
        var tripPhoto = Guid.NewGuid();
        var days = new[] { Day(undated, 1, null) };
        var doc = Doc(Opener(), DayPage(undated, Photo(undatedPhoto), DayGallery(undated)), Custom("after"), Custom("opener-note", AllGallery()));

        var view = JournalShareDocument.Build(
            doc,
            days,
            [(undatedPhoto, undated), (tripPhoto, null)],
            Today);

        Assert.Equal(["opener"], view.Document.Pages.Select(p => p.Id).ToArray());
        Assert.Empty(view.AllowedImageIds);
        Assert.Null(view.BeginsOn);
        Assert.DoesNotContain(undated.ToString(), JournalDocumentJson.Serialize(view.Document), StringComparison.Ordinal);
    }

    [Fact]
    public void Build_AllowedIds_IncludePhotoStripAndGalleryOfPastDaysOnly()
    {
        var outbound = Guid.NewGuid();
        var day1 = Guid.NewGuid();
        var day2 = Guid.NewGuid();
        var day3 = Guid.NewGuid();
        var ret = Guid.NewGuid();
        var days = new[]
        {
            Day(outbound, 0, new DateOnly(2026, 7, 1), TripDayKind.Outbound),
            Day(day1, 1, new DateOnly(2026, 7, 1), dayNumber: 1),
            Day(day2, 2, Today, dayNumber: 2),
            Day(day3, 3, new DateOnly(2026, 7, 3), dayNumber: 3),
            Day(ret, 4, new DateOnly(2026, 7, 3), TripDayKind.Return)
        };

        var stripImage = Guid.NewGuid();
        var pinnedTripImage = Guid.NewGuid();
        var day1GalleryImage = Guid.NewGuid();
        var outboundImage = Guid.NewGuid();
        var day2Image = Guid.NewGuid();
        var allGalleryTripImage = Guid.NewGuid();
        var futureImage = Guid.NewGuid();
        var futureStripImage = Guid.NewGuid();
        var returnImage = Guid.NewGuid();
        var unreferencedDay1Image = Guid.NewGuid();
        var notATripImage = Guid.NewGuid();

        var doc = Doc(
            Opener(),
            DayPage(day1, Strip(stripImage), DayGallery(day1), Photo(pinnedTripImage)),
            DayPage(day2, Photo(notATripImage)),
            DayPage(day3, Strip(futureStripImage), DayGallery(day3)),
            Custom("after-future", AllGallery()));

        var view = JournalShareDocument.Build(
            doc,
            days,
            [
                (stripImage, day1),
                (pinnedTripImage, null),
                (day1GalleryImage, day1),
                (outboundImage, outbound),
                (day2Image, day2),
                (allGalleryTripImage, null),
                (futureImage, day3),
                (futureStripImage, day3),
                (returnImage, ret),
                (unreferencedDay1Image, day1)
            ],
            Today);

        Assert.Contains(stripImage, view.AllowedImageIds);
        Assert.Contains(pinnedTripImage, view.AllowedImageIds);
        Assert.Contains(day1GalleryImage, view.AllowedImageIds);
        Assert.Contains(outboundImage, view.AllowedImageIds);
        Assert.Contains(unreferencedDay1Image, view.AllowedImageIds);

        Assert.DoesNotContain(day2Image, view.AllowedImageIds);
        Assert.DoesNotContain(futureImage, view.AllowedImageIds);
        Assert.DoesNotContain(futureStripImage, view.AllowedImageIds);
        Assert.DoesNotContain(returnImage, view.AllowedImageIds);
        Assert.DoesNotContain(allGalleryTripImage, view.AllowedImageIds);
        Assert.DoesNotContain(notATripImage, view.AllowedImageIds);
    }

    [Fact]
    public void Build_AllGalleryOnAShownPage_AllowsTripLevelAndPastImagesButNeverUpcomingOnes()
    {
        var day1 = Guid.NewGuid();
        var day2 = Guid.NewGuid();
        var pastImage = Guid.NewGuid();
        var tripImage = Guid.NewGuid();
        var futureImage = Guid.NewGuid();
        var days = new[] { Day(day1, 1, new DateOnly(2026, 7, 1)), Day(day2, 2, new DateOnly(2026, 7, 5)) };
        var doc = Doc(Opener(), Custom("album", AllGallery()));

        var view = JournalShareDocument.Build(doc, days, [(pastImage, day1), (tripImage, null), (futureImage, day2)], Today);

        Assert.Contains(pastImage, view.AllowedImageIds);
        Assert.Contains(tripImage, view.AllowedImageIds);
        Assert.DoesNotContain(futureImage, view.AllowedImageIds);
    }

    [Fact]
    public void Build_DayGalleryMatchedByDayNumber_FoldsReturnDayIntoLastDay()
    {
        var day1 = Guid.NewGuid();
        var day2 = Guid.NewGuid();
        var ret = Guid.NewGuid();
        var returnImage = Guid.NewGuid();
        var days = new[]
        {
            Day(day1, 1, new DateOnly(2026, 6, 20), dayNumber: 1),
            Day(day2, 2, new DateOnly(2026, 6, 21), dayNumber: 2),
            Day(ret, 3, new DateOnly(2026, 6, 21), TripDayKind.Return)
        };
        var byNumber = new JournalElementDoc { Id = "g", Type = "gallery", Scope = "day", DayNumber = 2 };

        var view = JournalShareDocument.Build(Doc(Opener(), DayPage(day2, byNumber)), days, [(returnImage, ret)], Today);

        Assert.Contains(returnImage, view.AllowedImageIds);
    }

    [Fact]
    public void Build_HoldsATicketBack_UntilTheDayItBelongsToArrives()
    {
        var day1 = Guid.NewGuid();
        var ret = Guid.NewGuid();
        var undated = Guid.NewGuid();
        var deleted = Guid.NewGuid();
        var days = new[]
        {
            Day(undated, 0, null, TripDayKind.Outbound),
            Day(day1, 1, Today, dayNumber: 1),
            Day(ret, 2, Today.AddDays(1), TripDayKind.Return)
        };
        var doc = Doc(
            Opener(),
            DayPage(day1, Ticket("own", day1), Ticket("return", ret), Ticket("undated", undated), Ticket("deleted", deleted), Ticket("typed", null)));

        string[] ShownOn(DateOnly today) => JournalShareDocument.Build(doc, days, [], today, includeTickets: true)
            .Document.Pages.Single(p => p.DayId == day1.ToString()).Elements.Select(e => e.Id).ToArray();

        Assert.Equal(["own", "deleted", "typed"], ShownOn(Today));
        Assert.Equal(["own", "return", "deleted", "typed"], ShownOn(Today.AddDays(1)));
    }

    private static JournalElementDoc Ticket(string id, Guid? dayId) => new() { Id = id, Type = "ticket", LineNumber = "NH205", DayId = dayId?.ToString() };

    [Fact]
    public void Build_BeforeStart_OpenerOnlyWithBeginsOn()
    {
        var day1 = Guid.NewGuid();
        var day2 = Guid.NewGuid();
        var image = Guid.NewGuid();
        var days = new[] { Day(day1, 1, new DateOnly(2026, 9, 1)), Day(day2, 2, new DateOnly(2026, 9, 2)) };
        var doc = Doc(Opener(), DayPage(day1, Strip(image)), DayPage(day2), Custom("note"));

        var view = JournalShareDocument.Build(doc, days, [(image, day1)], Today);

        Assert.Equal(["opener"], view.Document.Pages.Select(p => p.Id).ToArray());
        Assert.Equal(new DateOnly(2026, 9, 1), view.BeginsOn);
        Assert.Empty(view.AllowedImageIds);
    }

    [Fact]
    public void Build_BeforeStart_DropsCustomPagesPlacedBeforeTheFirstDayPage()
    {
        var day1 = Guid.NewGuid();
        var image = Guid.NewGuid();
        var days = new[] { Day(day1, 1, new DateOnly(2026, 9, 1)) };
        var doc = Doc(Opener(), Custom("front-custom", Photo(image)), DayPage(day1), Custom("back-custom"));

        var view = JournalShareDocument.Build(doc, days, [(image, null)], Today);

        Assert.Equal(["opener"], view.Document.Pages.Select(p => p.Id).ToArray());
        Assert.Equal(new DateOnly(2026, 9, 1), view.BeginsOn);
        Assert.Empty(view.AllowedImageIds);
    }

    [Fact]
    public void Build_AfterStart_KeepsCustomPagesPlacedBeforeTheFirstDayPage()
    {
        var day1 = Guid.NewGuid();
        var doc = Doc(Opener(), Custom("front-custom"), DayPage(day1));

        var view = JournalShareDocument.Build(doc, [Day(day1, 1, new DateOnly(2026, 7, 1))], [], Today);

        Assert.Equal(["opener", "front-custom", $"p-{day1}"], view.Document.Pages.Select(p => p.Id).ToArray());
        Assert.Null(view.BeginsOn);
    }

    [Fact]
    public void Build_DoesNotMutateTheInputDocument()
    {
        var future = Guid.NewGuid();
        var doc = Doc(Opener(), DayPage(future));

        _ = JournalShareDocument.Build(doc, [Day(future, 1, new DateOnly(2026, 9, 1))], [], Today);

        Assert.Equal(2, doc.Pages.Count);
    }

    [Fact]
    public void Build_PrunesDayKeysOfHiddenDays()
    {
        var past = Guid.NewGuid();
        var future = Guid.NewGuid();
        var doc = Doc(Opener(), DayPage(past), DayPage(future));
        doc.GeneratedDayKeys = [JournalAutoFillRules.IntroKey, past.ToString(), future.ToString()];
        doc.RemovedDayKeys = [future.ToString()];

        var view = JournalShareDocument.Build(
            doc,
            [Day(past, 1, new DateOnly(2026, 7, 1)), Day(future, 2, new DateOnly(2026, 7, 9))],
            [],
            Today);

        Assert.Equal([JournalAutoFillRules.IntroKey, past.ToString()], view.Document.GeneratedDayKeys);
        Assert.Empty(view.Document.RemovedDayKeys);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void Build_BookingRefOfTicketElements_IsStrippedUnlessTicketsAreIncluded(bool includeTickets)
    {
        var past = Guid.NewGuid();
        var autoTicket = new JournalElementDoc { Id = "t1", Type = "ticket", BookingRef = "AUTO-123", Carrier = "ÖBB" };
        var userTicket = new JournalElementDoc { Id = "t2", Type = "ticket", BookingRef = "PNR9Z", Carrier = "Lufthansa" };
        var doc = Doc(Opener(), DayPage(past, autoTicket), Custom("c", userTicket));

        var view = JournalShareDocument.Build(
            doc,
            [Day(past, 1, new DateOnly(2026, 7, 1))],
            [],
            Today,
            includeTickets);

        var tickets = view.Document.Pages.SelectMany(p => p.Elements).Where(e => e.Type == "ticket").ToList();
        Assert.Equal(2, tickets.Count);
        Assert.All(tickets, t => Assert.NotNull(t.Carrier));
        if (includeTickets)
        {
            Assert.Equal(["AUTO-123", "PNR9Z"], tickets.Select(t => t.BookingRef!).ToArray());
        }
        else
        {
            Assert.All(tickets, t => Assert.Null(t.BookingRef));
            Assert.DoesNotContain("PNR9Z", JournalDocumentJson.Serialize(view.Document), StringComparison.Ordinal);
        }
    }

    private static JournalElementDoc Stamp(string? countryCode, string id) =>
        JournalBuilders.Stamp(id, countryCode);

    [Fact]
    public void Build_StampsOfCountriesOutsideShownDays_AreDroppedFromEveryKeptPage()
    {
        var past = Guid.NewGuid();
        var future = Guid.NewGuid();
        var doc = Doc(
            new JournalPageDoc
            {
                Id = "opener",
                Kind = JournalPageKinds.Opener,
                Elements = [Stamp("IT", "opener-it"), Stamp("AT", "opener-at"), Stamp(null, "opener-legacy")]
            },
            DayPage(past, Stamp("it", "day-it-lower"), Stamp("AT", "day-at")),
            Custom("scrap", Stamp("IT", "custom-it"), Stamp("AT", "custom-at")),
            DayPage(future));

        var view = JournalShareDocument.Build(
            doc,
            [Day(past, 1, new DateOnly(2026, 7, 1)), Day(future, 2, new DateOnly(2026, 7, 9))],
            [],
            Today,
            shownCountryCodes: new HashSet<string> { "AT" });

        var kept = view.Document.Pages.SelectMany(p => p.Elements).Where(e => e.Type == "stamp").Select(e => e.Id).ToArray();
        Assert.Equal(["opener-at", "opener-legacy", "day-at", "custom-at"], kept);
    }

    [Fact]
    public void Build_WithoutShownCountries_DropsEveryCountryStamp()
    {
        var past = Guid.NewGuid();
        var doc = Doc(Opener(), DayPage(past, Stamp("AT", "s")));
        doc.Pages[0].Elements.Add(Stamp("IT", "o"));

        var view = JournalShareDocument.Build(doc, [Day(past, 1, new DateOnly(2026, 7, 1))], [], Today);

        Assert.DoesNotContain(view.Document.Pages.SelectMany(p => p.Elements), e => e.Type == "stamp");
    }

    private static JournalBookDocument Book(Guid? photo, string front = "photo", string? title = "Our book", string? nameLine = "Alex") => new()
    {
        Cover = new JournalBookCoverDoc
        {
            Title = title,
            NameLine = nameLine,
            Linen = "forest",
            Foil = "silver",
            Emblem = "wave",
            Front = front,
            PhotoAttachmentId = photo
        }
    };

    [Fact]
    public void BuildCover_PhotoOfThisTrip_IsKept()
    {
        var photo = Guid.NewGuid();

        var cover = JournalShareDocument.BuildCover(Book(photo), new HashSet<Guid> { photo });

        Assert.Equal("photo", cover.Front);
        Assert.Equal(photo, cover.PhotoAttachmentId);
        Assert.Equal("Our book", cover.Title);
        Assert.Equal("forest", cover.Linen);
        Assert.Null(cover.PhotoFit);
    }

    [Fact]
    public void BuildCover_CropGoesOnlyWithAPhotoThatIsShown()
    {
        var photo = Guid.NewGuid();
        var fitted = Book(photo);
        fitted.Cover.PhotoFit = new JournalPhotoFitDoc { X = 0.1, Y = 0.9, Zoom = 2 };
        var plain = Book(photo, front: "plain");
        plain.Cover.PhotoFit = fitted.Cover.PhotoFit;

        Assert.Equal(new SharedPhotoFitDto(0.1, 0.9, 2), JournalShareDocument.BuildCover(fitted, new HashSet<Guid> { photo }).PhotoFit);
        Assert.Null(JournalShareDocument.BuildCover(fitted, new HashSet<Guid>()).PhotoFit);
        Assert.Null(JournalShareDocument.BuildCover(plain, new HashSet<Guid> { photo }).PhotoFit);
    }

    [Fact]
    public void BuildCover_PhotoFromAnotherTripOrHiddenDay_FallsBackToLabel()
    {
        var foreign = Guid.NewGuid();

        var cover = JournalShareDocument.BuildCover(Book(foreign), new HashSet<Guid>());

        Assert.Equal("label", cover.Front);
        Assert.Null(cover.PhotoAttachmentId);
    }

    [Fact]
    public void BuildCover_NonPhotoFront_NeverExposesAStoredPhotoId()
    {
        var photo = Guid.NewGuid();

        var cover = JournalShareDocument.BuildCover(Book(photo, front: "plain"), new HashSet<Guid> { photo });

        Assert.Equal("plain", cover.Front);
        Assert.Null(cover.PhotoAttachmentId);
    }

    [Fact]
    public void BuildCover_NoBook_UsesCatalogDefaultsWithNullTexts()
    {
        var cover = JournalShareDocument.BuildCover(null, new HashSet<Guid>());

        Assert.Null(cover.Title);
        Assert.Null(cover.NameLine);
        Assert.Equal(JournalCatalog.DefaultLinen, cover.Linen);
        Assert.Equal(JournalCatalog.DefaultFoil, cover.Foil);
        Assert.Equal(JournalCatalog.DefaultEmblem, cover.Emblem);
        Assert.Equal(JournalCatalog.DefaultFront, cover.Front);
        Assert.Null(cover.PhotoAttachmentId);
    }

    private static readonly Guid SharedTrip = Guid.NewGuid();

    private static JournalMarkerDoc StickyOn(Guid trip, string? pageId, string id = "m-sticky") => new()
    {
        Id = id, Kind = "sticky", Anchor = new JournalMarkerAnchorDoc { ChapterTripId = trip.ToString(), PageId = pageId },
        X = 10, Y = 10, W = 20, Rotation = 3, Tint = "rose", Text = "SECRET_STICKY"
    };

    private static JournalMarkerDoc TabOn(Guid trip, string? pageId, string id = "m-tab") => new()
    {
        Id = id, Kind = "tab", Anchor = new JournalMarkerAnchorDoc { ChapterTripId = trip.ToString(), PageId = pageId },
        Edge = "right", Offset = 30, Colour = "brass", Text = "Day"
    };

    private static JournalMarkerDoc FrontMatterRibbon() => new()
    {
        Id = "m-front", Kind = "ribbon", Anchor = new JournalMarkerAnchorDoc { FrontMatter = "contents" },
        Edge = "top", Offset = 10, Colour = "navy"
    };

    private static IReadOnlyList<string> SharedMarkerIds(JournalDocument doc, IReadOnlyList<JournalAutoFillDayFact> days, params JournalMarkerDoc[] markers) =>
        JournalShareDocument.Build(doc, days, [], Today, tripId: SharedTrip, bookMarkers: markers).Markers.Select(m => m.Id).ToList();

    [Fact]
    public void Markers_OnShownPages_AreKept_WithTheirFields()
    {
        var day = Guid.NewGuid();
        var doc = Doc(Opener(), DayPage(day));
        var days = new[] { Day(day, 1, new DateOnly(2026, 7, 1)) };

        var onDay = StickyOn(SharedTrip, $"p-{day}");
        onDay.Design = "torn";
        onDay.Header = true;
        onDay.Title = "Packing";

        var view = JournalShareDocument.Build(doc, days, [], Today, tripId: SharedTrip,
            bookMarkers: [onDay, StickyOn(SharedTrip, "opener", "on-opener")]);

        Assert.Equal(["m-sticky", "on-opener"], view.Markers.Select(m => m.Id));
        var sticky = view.Markers[0];
        Assert.Equal(("sticky", $"p-{day}", "SECRET_STICKY", "rose"), (sticky.Kind, sticky.PageId, sticky.Text, sticky.Tint));
        Assert.Equal((10.0, 10.0, 20.0, 3.0), (sticky.X, sticky.Y, sticky.W, sticky.Rotation));
        Assert.Equal(("torn", true, "Packing"), (sticky.Design, sticky.Header, sticky.Title));
    }

    [Fact]
    public void Markers_OnHiddenOrUpcomingPages_AreDropped_SoTheirTextNeverLeaves()
    {
        var past = Guid.NewGuid();
        var future = Guid.NewGuid();
        var doc = Doc(Opener(), DayPage(past), DayPage(future), Custom("after-future"));
        var days = new[] { Day(past, 1, new DateOnly(2026, 7, 1)), Day(future, 2, new DateOnly(2026, 9, 1)) };

        var ids = SharedMarkerIds(doc, days,
            StickyOn(SharedTrip, $"p-{future}", "future"),
            StickyOn(SharedTrip, "after-future", "after"),
            StickyOn(SharedTrip, "gone-page", "unknown"),
            StickyOn(SharedTrip, $"p-{past}", "past"),
            TabOn(SharedTrip, $"p-{future}", "tab-future"));

        Assert.Equal(["past"], ids);
    }

    [Fact]
    public void Markers_FrontMatterAndOtherTrips_AreDropped()
    {
        var day = Guid.NewGuid();
        var doc = Doc(Opener(), DayPage(day));
        var days = new[] { Day(day, 1, new DateOnly(2026, 7, 1)) };

        var ids = SharedMarkerIds(doc, days,
            FrontMatterRibbon(),
            StickyOn(Guid.NewGuid(), $"p-{day}", "other-trip"),
            StickyOn(SharedTrip, $"p-{day}", "mine"));

        Assert.Equal(["mine"], ids);
    }

    [Fact]
    public void Markers_ATabWithoutAPage_IsKept()
    {
        var doc = Doc(Opener());

        Assert.Equal(["m-tab"], SharedMarkerIds(doc, [], TabOn(SharedTrip, null)));
    }

    [Fact]
    public void Markers_NoBookMarkers_YieldsNone()
    {
        Assert.Empty(JournalShareDocument.Build(Doc(Opener()), [], [], Today).Markers);
    }
}
