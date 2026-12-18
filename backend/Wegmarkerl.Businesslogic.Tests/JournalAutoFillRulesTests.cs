using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.Entities.Enums;
using Xunit;

namespace Wegmarkerl.Businesslogic.Tests;

public sealed class JournalAutoFillRulesTests
{
    private static readonly DateOnly Today = new(2026, 6, 15);
    private static readonly DateOnly FarFuture = new(2026, 9, 1);

    private static JournalAutoFillDayFact Day(
        int sortOrder,
        DateOnly? date,
        int photos = 0,
        bool stops = false,
        bool ticket = false,
        JournalAutoFillTicketFact? ticketData = null,
        bool weather = false,
        TripDayKind kind = TripDayKind.Day,
        Guid? id = null) =>
        new(
            id ?? Guid.NewGuid(),
            kind,
            date,
            kind == TripDayKind.Day ? sortOrder : null,
            sortOrder,
            stops,
            Ids(photos),
            ticketData ?? (ticket ? new JournalAutoFillTicketFact() : null),
            weather ? Wx(date) : null);

    private static JournalAutoFillWeatherFact Wx(DateOnly? date, double max = 21.5, string condition = "partly-cloudy") =>
        new(condition, 12.0, max, "Vienna", (date ?? Today).ToString("yyyy-MM-dd"));

    private static IReadOnlyList<Guid> Ids(int count) =>
        Enumerable.Range(0, count).Select(_ => Guid.NewGuid()).ToList();

    private static string[] PhotoIds(JournalPageDoc page) =>
        page.Elements.Where(e => e.Type == "photo").OrderBy(e => e.SlotId).Select(e => e.AttachmentId!).ToArray();

    private static JournalAutoFillContext Ctx(
        IReadOnlyList<JournalAutoFillDayFact> days,
        IReadOnlyList<string>? unlocked = null,
        int? maxPages = null,
        string? legacyNote = null) =>
        new(
            Guid.NewGuid(),
            days.Select(d => d.ResolvedDate).Min(),
            days.Select(d => d.ResolvedDate).Max(),
            Today,
            days,
            unlocked ?? [],
            legacyNote,
            maxPages);

    private static JournalDocument Fill(JournalDocument? existing, JournalAutoFillContext ctx)
    {
        var result = JournalAutoFillRules.EnsureAutoFilled(existing, ctx);
        AssertValid(result.Document);
        return result.Document;
    }

    private static void AssertValid(JournalDocument doc)
    {
        var photoIds = doc.Pages.SelectMany(p => p.Elements)
            .Where(e => e.Type == "photo")
            .Select(e => Guid.Parse(e.AttachmentId!))
            .ToHashSet();
        var validation = JournalDocumentValidator.Validate(
            JournalDocumentJson.Serialize(doc),
            photoIds,
            new HashSet<string>(),
            JournalStampRules.ExistingStamps(doc));
        Assert.True(validation.IsValid, validation.Error);
    }

    private static JournalPageDoc DayPage(JournalDocument doc, JournalAutoFillDayFact day) =>
        Assert.Single(doc.Pages, p => p.DayId == day.DayId.ToString());

    private static string[] LayoutIds(JournalDocument doc) =>
        doc.Pages.Select(p => p.LayoutId ?? "-").ToArray();

    private static JournalDocument Manual() => new() { FillMode = JournalFillModes.Manual };

    private static JournalDocument Assist() => new() { FillMode = JournalFillModes.Assist };

    [Fact]
    public void FutureTrip_CreatesOpenerAndOneDraftPagePerDay_NoGalleryOrWeather()
    {
        var days = new[]
        {
            Day(0, FarFuture, kind: TripDayKind.Outbound),
            Day(1, FarFuture.AddDays(1), photos: 3, stops: true, weather: true),
            Day(2, FarFuture.AddDays(2), photos: 2, stops: true, weather: true),
            Day(3, FarFuture.AddDays(3), photos: 1, stops: true, weather: true),
            Day(4, FarFuture.AddDays(4), kind: TripDayKind.Return)
        };

        var result = JournalAutoFillRules.EnsureAutoFilled(null, Ctx(days));
        var doc = result.Document;

        Assert.True(result.Changed);
        Assert.Equal(4, doc.Pages.Count);
        var opener = doc.Pages[0];
        Assert.Equal(JournalPageKinds.Opener, opener.Kind);
        Assert.Equal("opener.v1", opener.LayoutId);
        Assert.Contains(JournalAutoFillRules.IntroKey, doc.GeneratedDayKeys);
        Assert.Contains(opener.Elements, e => e.Type == "map" && e.SlotId == "map");
        Assert.Contains(opener.Elements, e => e.Type == "stats" && e.SlotId == "stats");

        foreach (var day in days.Where(d => d.Kind == TripDayKind.Day))
        {
            var page = DayPage(doc, day);
            Assert.Equal(JournalPageKinds.Day, page.Kind);
            Assert.Equal(JournalArrangedBy.Auto, page.ArrangedBy);
            Assert.Contains(page.Elements, e => e.Type == "stops");
            Assert.DoesNotContain(page.Elements, e => e.Type is "gallery" or "photo" or "weather");
            Assert.Equal("map", Assert.Single(page.Elements, e => e.Type == "map").Type);
            Assert.Equal("m1", Assert.Single(page.Elements, e => e.Type == "map").SlotId);
            Assert.Contains(day.DayId.ToString(), doc.GeneratedDayKeys);
        }

        Assert.DoesNotContain(days[0].DayId.ToString(), doc.GeneratedDayKeys);
        Assert.DoesNotContain(days[4].DayId.ToString(), doc.GeneratedDayKeys);
        AssertValid(doc);
    }

    [Fact]
    public void UpcomingDay_IsUpcoming_UntilItsDate_AndUndatedDayIsAlwaysUpcoming()
    {
        Assert.True(JournalAutoFillRules.IsUpcoming(null, Today));
        Assert.True(JournalAutoFillRules.IsUpcoming(Today.AddDays(1), Today));
        Assert.False(JournalAutoFillRules.IsUpcoming(Today, Today));
        Assert.False(JournalAutoFillRules.IsUpcoming(Today.AddDays(-1), Today));

        var tomorrow = Day(1, Today.AddDays(1), photos: 2, weather: true);
        var undated = Day(2, null, photos: 2, weather: true);
        var todayDay = Day(3, Today, photos: 2, weather: true);
        var ctx = new JournalAutoFillContext(
            Guid.NewGuid(), null, null, Today, [tomorrow, undated, todayDay], [], null, null);

        var doc = Fill(null, ctx);

        Assert.DoesNotContain(DayPage(doc, tomorrow).Elements, e => e.Type is "photo" or "weather");
        Assert.DoesNotContain(DayPage(doc, undated).Elements, e => e.Type is "photo" or "weather");
        Assert.Equal(2, DayPage(doc, todayDay).Elements.Count(e => e.Type == "photo"));
    }

    [Theory]
    [InlineData(0, false, "diary.v1")]
    [InlineData(0, true, "map-stops.v1")]
    [InlineData(1, false, "day-mix.v1")]
    [InlineData(1, true, "day-mix.v1")]
    [InlineData(3, false, "two-photos.v1")]
    [InlineData(3, true, "two-photos.v1")]
    [InlineData(5, false, "photo-grid.v1")]
    [InlineData(5, true, "photo-grid.v1")]
    public void Autopilot_PicksLayoutByPhotoCount(int photos, bool stops, string expectedLayout)
    {
        var day = Day(1, Today.AddDays(-1), photos: photos, stops: stops);

        var page = DayPage(Fill(null, Ctx([day])), day);

        Assert.Equal(expectedLayout, page.LayoutId);
        var layout = JournalCatalog.FindLayout(expectedLayout)!;
        Assert.All(page.Elements.Where(e => e.SlotId is not null), e =>
        {
            var slot = Assert.Single(layout.Slots, s => s.Id == e.SlotId);
            Assert.Equal((slot.X, slot.Y, slot.W, slot.H), (e.X, e.Y, e.W, e.H));
            Assert.Contains(e.Type, slot.Accepts);
        });
    }

    [Fact]
    public void Autopilot_DayMixFillsPhotoStopsNoteAndWeatherSlots()
    {
        var day = Day(1, Today.AddDays(-1), photos: 1, stops: true, weather: true);

        var page = DayPage(Fill(null, Ctx([day])), day);

        Assert.Equal("day-mix.v1", page.LayoutId);
        Assert.Equal("p1", Assert.Single(page.Elements, e => e.Type == "photo").SlotId);
        Assert.Equal("s1", Assert.Single(page.Elements, e => e.Type == "stops").SlotId);
        Assert.Equal("n1", Assert.Single(page.Elements, e => e.Type == "note").SlotId);
        var weather = Assert.Single(page.Elements, e => e.Type == "weather");
        Assert.Equal("w1", weather.SlotId);
        Assert.Equal(day.ResolvedDate!.Value.ToString("yyyy-MM-dd"), weather.DateLabel);
    }

    [Fact]
    public void Autopilot_DayWithTicketAndOnePhoto_GetsTicketNoteLayout()
    {
        var day = Day(1, Today.AddDays(-1), photos: 1, ticket: true);

        var page = DayPage(Fill(null, Ctx([day])), day);

        Assert.Equal("ticket-note.v1", page.LayoutId);
    }

    [Fact]
    public void Autopilot_RelayoutsAutoPage_WhenPhotosArrive_ButNeverUserPage()
    {
        var a = Guid.NewGuid();
        var b = Guid.NewGuid();
        var date = Today.AddDays(-2);
        var before = Ctx([Day(1, date, id: a), Day(2, date.AddDays(1), id: b)]);
        var doc = Fill(null, before);
        Assert.Equal(["opener.v1", "diary.v1", "diary.v1"], LayoutIds(doc));

        var pageA = doc.Pages.Single(p => p.DayId == a.ToString());
        pageA.Elements.Single(e => e.Type == "note").Text = "Typed by the user";
        var pageB = doc.Pages.Single(p => p.DayId == b.ToString());
        pageB.ArrangedBy = JournalArrangedBy.User;
        var pageBBefore = JournalDocumentJson.Serialize(new JournalDocument { Pages = [pageB] });

        var after = Ctx([Day(1, date, photos: 3, id: a), Day(2, date.AddDays(1), photos: 3, id: b)]);
        var relaid = Fill(doc, after);

        var relaidA = relaid.Pages.Single(p => p.DayId == a.ToString());
        Assert.Equal("two-photos.v1", relaidA.LayoutId);
        Assert.Equal(["p1", "p2"], relaidA.Elements.Where(e => e.Type == "photo").Select(e => e.SlotId).Order());
        Assert.DoesNotContain(relaidA.Elements, e => e.Type == "gallery");
        Assert.Contains(relaidA.Elements, e => e.Type == "note" && e.Text == "Typed by the user");

        var relaidB = relaid.Pages.Single(p => p.DayId == b.ToString());
        Assert.Equal(pageBBefore, JournalDocumentJson.Serialize(new JournalDocument { Pages = [relaidB] }));
    }

    [Fact]
    public void Assist_AddsToFreeSlots_NeverChangesLayoutOrGeometry()
    {
        var day = Day(1, Today.AddDays(-1), stops: true);
        var doc = Fill(Assist(), Ctx([day]));
        var page = DayPage(doc, day);
        Assert.Equal("day-mix.v1", page.LayoutId);
        Assert.DoesNotContain(page.Elements, e => e.Type == "photo");
        var geometryBefore = page.Elements.ToDictionary(e => e.Id, e => (e.X, e.Y, e.W, e.H, e.SlotId));

        var withContent = Ctx([Day(1, Today.AddDays(-1), photos: 4, stops: true, weather: true, id: day.DayId)]);
        var updated = Fill(doc, withContent);

        var updatedPage = updated.Pages.Single(p => p.DayId == day.DayId.ToString());
        Assert.Equal("day-mix.v1", updatedPage.LayoutId);
        foreach (var (id, geometry) in geometryBefore)
        {
            var element = Assert.Single(updatedPage.Elements, e => e.Id == id);
            Assert.Equal(geometry, (element.X, element.Y, element.W, element.H, element.SlotId));
        }

        Assert.Equal(["p1", "p2"], updatedPage.Elements.Where(e => e.Type == "photo").Select(e => e.SlotId).Order());
        Assert.Equal("w1", Assert.Single(updatedPage.Elements, e => e.Type == "weather").SlotId);
    }

    [Fact]
    public void Assist_DoesNotFillASlotThatAlreadyHoldsAnElement()
    {
        var day = Day(1, Today.AddDays(-1));
        var doc = Fill(Assist(), Ctx([day]));
        var page = DayPage(doc, day);
        page.Elements.Add(new JournalElementDoc { Id = "mine", Type = "note", Text = "mine", FontScale = 1.0, X = 10, Y = 15, W = 80, H = 35, SlotId = "p1", ZIndex = 9 });

        var withPhotos = Day(1, Today.AddDays(-1), photos: 2, id: day.DayId);
        var updated = Fill(doc, Ctx([withPhotos]));

        var updatedPage = updated.Pages.Single(p => p.DayId == day.DayId.ToString());
        Assert.Equal("mine", Assert.Single(updatedPage.Elements, e => e.SlotId == "p1").Id);
        var placed = Assert.Single(updatedPage.Elements, e => e.Type == "photo");
        Assert.Equal("p2", placed.SlotId);
        Assert.Equal(withPhotos.PhotoAttachmentIds[0].ToString(), placed.AttachmentId);
    }

    [Fact]
    public void Manual_CreatesEmptyPagesWithoutLayout()
    {
        var days = new[]
        {
            Day(1, Today.AddDays(-1), photos: 3, stops: true, weather: true),
            Day(2, Today.AddDays(1), stops: true)
        };

        var doc = Fill(Manual(), Ctx(days));

        Assert.Equal(JournalFillModes.Manual, doc.FillMode);
        foreach (var day in days)
        {
            var page = DayPage(doc, day);
            Assert.Null(page.LayoutId);
            Assert.Empty(page.Elements);
            Assert.Contains(day.DayId.ToString(), doc.GeneratedDayKeys);
        }

        var later = Fill(doc, Ctx([.. days.Select(d => d with { PhotoAttachmentIds = Ids(9), Weather = Wx(d.ResolvedDate) })]));
        Assert.All(later.Pages.Where(p => p.Kind == JournalPageKinds.Day), p => Assert.Empty(p.Elements));
    }

    [Fact]
    public void RemovedDayKeys_NeverRegenerated()
    {
        var kept = Day(1, Today.AddDays(-1));
        var removed = Day(2, Today);
        var doc = new JournalDocument { RemovedDayKeys = [removed.DayId.ToString()] };

        var filled = Fill(doc, Ctx([kept, removed]));

        Assert.Single(filled.Pages, p => p.DayId == kept.DayId.ToString());
        Assert.DoesNotContain(filled.Pages, p => p.DayId == removed.DayId.ToString());
        Assert.DoesNotContain(removed.DayId.ToString(), filled.GeneratedDayKeys);
        Assert.Contains(removed.DayId.ToString(), filled.RemovedDayKeys);
    }

    [Fact]
    public void DayAdded_InsertsDraftPageInOrder()
    {
        var first = Day(1, Today.AddDays(-3));
        var third = Day(3, Today.AddDays(-1));
        var doc = Fill(null, Ctx([first, third]));

        var second = Day(2, Today.AddDays(-2));
        var updated = Fill(doc, Ctx([first, second, third]));

        Assert.Equal(
            [JournalPageKinds.Opener, first.DayId.ToString(), second.DayId.ToString(), third.DayId.ToString()],
            updated.Pages.Select(p => p.DayId ?? p.Kind));
        Assert.Equal(JournalArrangedBy.Auto, DayPage(updated, second).ArrangedBy);
    }

    [Fact]
    public void DayRemoved_KeepsUserPageAsCustom_DropsUntouchedAutoPage()
    {
        var kept = Day(1, Today.AddDays(-3));
        var arranged = Day(2, new DateOnly(2026, 6, 13), stops: true);
        var typedOn = Day(3, Today.AddDays(-1));
        var untouched = Day(4, Today);
        var doc = Fill(null, Ctx([kept, arranged, typedOn, untouched]));

        DayPage(doc, arranged).ArrangedBy = JournalArrangedBy.User;
        DayPage(doc, typedOn).Elements.Single(e => e.Type == "note").Text = "Best ramen of my life";
        var elementsOfArranged = DayPage(doc, arranged).Elements.Count;

        var updated = Fill(doc, Ctx([kept]));

        Assert.Equal(4, updated.Pages.Count);
        Assert.DoesNotContain(updated.Pages, p => p.DayId is not null && p.DayId != kept.DayId.ToString());
        Assert.Single(updated.Pages, p => p.DayId == kept.DayId.ToString());

        var customs = updated.Pages.Where(p => p.Kind == JournalPageKinds.Custom).ToList();
        Assert.Equal(2, customs.Count);
        Assert.All(customs, p => Assert.Null(p.DayId));
        Assert.Contains(customs, p => p.Elements.Count >= elementsOfArranged
            && p.Elements.Any(e => e.Type == "note" && e.Text!.Contains("2026-06-13")));
        Assert.Contains(customs, p => p.Elements.Any(e => e.Text == "Best ramen of my life"));
        Assert.DoesNotContain(updated.GeneratedDayKeys, k => k == arranged.DayId.ToString() || k == untouched.DayId.ToString());
        AssertValid(updated);
    }

    [Fact]
    public void DayRemoved_KeepsAnEmptyUserArrangedPage_AsCustom()
    {
        var kept = Day(1, Today.AddDays(-2));
        var removed = Day(2, Today.AddDays(-1));
        var doc = Fill(Manual(), Ctx([kept, removed]));
        var page = DayPage(doc, removed);
        Assert.Empty(page.Elements);
        Assert.Equal(JournalArrangedBy.User, page.ArrangedBy);

        var updated = Fill(doc, Ctx([kept]));

        var custom = Assert.Single(updated.Pages, p => p.Id == page.Id);
        Assert.Equal(JournalPageKinds.Custom, custom.Kind);
        Assert.Null(custom.DayId);
        Assert.Contains(custom.Elements, e => e.Type == "note" && e.Text!.StartsWith("Day 2"));
    }

    [Fact]
    public void DayRemoved_DropsAnEmptyAutoPage()
    {
        var kept = Day(1, Today.AddDays(-2));
        var removed = Day(2, Today.AddDays(-1));
        var doc = Fill(null, Ctx([kept, removed]));
        var page = DayPage(doc, removed);
        page.Elements.Clear();

        var updated = Fill(doc, Ctx([kept]));

        Assert.DoesNotContain(updated.Pages, p => p.Id == page.Id);
    }

    [Fact]
    public void DaysReordered_PagesFollow_UnlessManuallyPositioned()
    {
        var a = Day(1, Today.AddDays(-5));
        var b = Day(2, Today.AddDays(-4));
        var c = Day(3, Today.AddDays(-3));
        var doc = Fill(null, Ctx([a, b, c]));
        DayPage(doc, b).ManuallyPositioned = true;
        var custom = new JournalPageDoc { Id = "custom-after-a", Kind = JournalPageKinds.Custom, ArrangedBy = JournalArrangedBy.User };
        doc.Pages.Insert(doc.Pages.IndexOf(DayPage(doc, a)) + 1, custom);

        var reordered = Fill(doc, Ctx([a with { SortOrder = 2 }, b with { SortOrder = 3 }, c with { SortOrder = 1 }]));

        Assert.Equal(
            [JournalPageKinds.Opener, c.DayId.ToString(), a.DayId.ToString(), "custom-after-a", b.DayId.ToString()],
            reordered.Pages.Select(p => p.Kind == JournalPageKinds.Custom ? p.Id : p.DayId ?? p.Kind));
    }

    [Fact]
    public void ReorderPutsAnOpenerThatIsNotFirstBackAtIndexZero()
    {
        var a = Day(1, Today.AddDays(-5));
        var b = Day(2, Today.AddDays(-4));
        var ctx = Ctx([a, b]);
        var doc = Fill(null, ctx);
        var opener = doc.Pages.Single(p => p.Kind == JournalPageKinds.Opener);
        var day1 = DayPage(doc, a);
        var twin = new JournalPageDoc { Id = "day1-twin", Kind = JournalPageKinds.Day, DayId = day1.DayId, DayNumber = day1.DayNumber, ArrangedBy = JournalArrangedBy.User };
        doc.Pages = [day1, twin, opener, DayPage(doc, b)];

        var reordered = Fill(doc, ctx);

        Assert.Equal([opener.Id, day1.Id, twin.Id, DayPage(doc, b).Id], reordered.Pages.Select(p => p.Id));
    }

    [Fact]
    public void OutboundAndReturnFoldIntoFirstAndLastDay()
    {
        var outbound = Day(0, Today.AddDays(-3), photos: 2, kind: TripDayKind.Outbound);
        var first = Day(1, Today.AddDays(-3));
        var last = Day(2, Today.AddDays(-2));
        var ret = Day(3, Today.AddDays(-2), photos: 1, ticket: true, kind: TripDayKind.Return);

        var doc = Fill(null, Ctx([outbound, first, last, ret]));

        Assert.Equal(3, doc.Pages.Count);
        Assert.DoesNotContain(doc.Pages, p => p.DayId == outbound.DayId.ToString() || p.DayId == ret.DayId.ToString());
        Assert.Equal("two-photos.v1", DayPage(doc, first).LayoutId);
        Assert.Equal("ticket-note.v1", DayPage(doc, last).LayoutId);
    }

    [Fact]
    public void StopsAtMaxPages_LaterDaysGetNoPage()
    {
        var days = Enumerable.Range(1, 10).Select(i => Day(i, Today.AddDays(-20 + i))).ToList();
        var ctx = Ctx(days, maxPages: 4);

        var first = JournalAutoFillRules.EnsureAutoFilled(null, ctx);

        Assert.True(first.Changed);
        Assert.Equal(4, first.Document.Pages.Count);
        Assert.Equal(days.Take(3).Select(d => d.DayId.ToString()), first.Document.Pages.Skip(1).Select(p => p.DayId));
        Assert.DoesNotContain(days[3].DayId.ToString(), first.Document.GeneratedDayKeys);
        Assert.False(JournalAutoFillRules.EnsureAutoFilled(first.Document, ctx).Changed);
    }

    [Fact]
    public void DefaultMaxPages_IsTheDocumentLimit()
    {
        var days = Enumerable.Range(1, 130).Select(i => Day(i, new DateOnly(2026, 1, 1).AddDays(i))).ToList();

        var doc = Fill(null, Ctx(days));

        Assert.Equal(JournalDocumentValidator.MaxPages, doc.Pages.Count);
    }

    [Fact]
    public void SecondRun_IsIdempotent_ChangedFalse()
    {
        var days = new[]
        {
            Day(1, Today.AddDays(-2), photos: 2, stops: true, weather: true),
            Day(2, Today.AddDays(-1), ticket: true),
            Day(3, Today.AddDays(3), stops: true)
        };
        var ctx = Ctx(days, unlocked: ["IT"], legacyNote: new string('x', 600));

        var first = JournalAutoFillRules.EnsureAutoFilled(null, ctx);
        var second = JournalAutoFillRules.EnsureAutoFilled(first.Document, ctx);

        Assert.True(first.Changed);
        Assert.False(second.Changed);
        Assert.Equal(JournalDocumentJson.Serialize(first.Document), JournalDocumentJson.Serialize(second.Document));
    }

    [Fact]
    public void ModeSwitch_DoesNotRearrangeExistingPages()
    {
        var a = Day(1, Today.AddDays(-2));
        var b = Day(2, Today.AddDays(-1));
        var manualDoc = Fill(Manual(), Ctx([a]));

        manualDoc.FillMode = JournalFillModes.Autopilot;
        var withNewDay = Fill(manualDoc, Ctx([a with { PhotoAttachmentIds = Ids(4) }, b with { PhotoAttachmentIds = Ids(4) }]));

        var pageA = DayPage(withNewDay, a);
        Assert.Null(pageA.LayoutId);
        Assert.Empty(pageA.Elements);
        Assert.Equal("photo-grid.v1", DayPage(withNewDay, b).LayoutId);

        withNewDay.FillMode = JournalFillModes.Manual;
        var c = Day(3, Today);
        var back = Fill(withNewDay, Ctx([a with { PhotoAttachmentIds = Ids(4) }, b with { PhotoAttachmentIds = Ids(4) }, c]));

        Assert.Equal("photo-grid.v1", DayPage(back, b).LayoutId);
        Assert.Null(DayPage(back, c).LayoutId);
        Assert.Empty(DayPage(back, c).Elements);
    }

    [Fact]
    public void Opener_NoUnlockedCountry_NoStamp_ThenOneStampOnceUnlocked()
    {
        var day = Day(1, Today);
        var doc = Fill(null, Ctx([day]));
        Assert.DoesNotContain(doc.Pages[0].Elements, e => e.Type == "stamp");

        var unlocked = Fill(doc, Ctx([day], unlocked: ["IT", "FR"]));

        var stamp = Assert.Single(unlocked.Pages[0].Elements, e => e.Type == "stamp");
        Assert.Equal("IT", stamp.CountryCode);
        Assert.Equal("stamp", stamp.SlotId);
        Assert.False(JournalAutoFillRules.EnsureAutoFilled(unlocked, Ctx([day], unlocked: ["IT", "FR"])).Changed);
    }

    [Fact]
    public void Opener_FirstRunWithUnlockedCountries_PlacesOnlyTheFirstOneWithItsCode()
    {
        var doc = Fill(null, Ctx([Day(1, Today)], unlocked: ["PT", "ES", "FR"]));

        var stamp = Assert.Single(doc.Pages.SelectMany(p => p.Elements), e => e.Type == "stamp");
        Assert.Equal("PT", stamp.CountryCode);
    }

    [Fact]
    public void Opener_StampIsNotAddedToAUserArrangedOpener()
    {
        var day = Day(1, Today);
        var doc = Fill(null, Ctx([day]));
        doc.Pages[0].ArrangedBy = JournalArrangedBy.User;

        var updated = Fill(doc, Ctx([day], unlocked: ["IT"]));

        Assert.DoesNotContain(updated.Pages[0].Elements, e => e.Type == "stamp");
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public void RestoredDayPage_FilledOnceInPlace_NoDuplicate(bool keyStillGenerated)
    {
        var first = Day(1, Today.AddDays(-2), stops: true);
        var restored = Day(2, Today.AddDays(-1), photos: 2, stops: true);
        var ctx = Ctx([first, restored]);
        var doc = Fill(null, ctx);

        var page = DayPage(doc, restored);
        var pageId = page.Id;
        page.Elements.Clear();
        page.LayoutId = null;
        if (!keyStillGenerated)
        {
            doc.GeneratedDayKeys.Remove(restored.DayId.ToString());
        }

        var filled = Fill(doc, ctx);

        var filledPage = DayPage(filled, restored);
        Assert.Equal(pageId, filledPage.Id);
        Assert.Equal("two-photos.v1", filledPage.LayoutId);
        Assert.Equal(2, filledPage.Elements.Count(e => e.Type == "photo"));
        Assert.Equal(doc.Pages.Count, filled.Pages.Count);
        Assert.Equal(1, filled.GeneratedDayKeys.Count(k => k == restored.DayId.ToString()));
        Assert.False(JournalAutoFillRules.EnsureAutoFilled(filled, ctx).Changed);
    }

    [Fact]
    public void UserArrangedPages_AreNeverRefilled_AfterTheUserClearedThem()
    {
        var days = new[] { Day(1, Today.AddDays(-2), stops: true), Day(2, Today.AddDays(-1), photos: 2) };
        var ctx = Ctx(days, unlocked: ["IT"]);
        var doc = Fill(null, ctx);
        foreach (var page in doc.Pages)
        {
            page.Elements.Clear();
            page.ArrangedBy = JournalArrangedBy.User;
        }

        var after = JournalAutoFillRules.EnsureAutoFilled(doc, ctx);

        Assert.False(after.Changed);
        Assert.All(after.Document.Pages, p => Assert.Empty(p.Elements));
    }

    [Fact]
    public void EmptyTrip_CreatesOnlyTheOpener()
    {
        var ctx = new JournalAutoFillContext(Guid.NewGuid(), null, null, Today, [], [], null, null);

        var doc = Fill(null, ctx);

        var opener = Assert.Single(doc.Pages);
        Assert.Equal(JournalPageKinds.Opener, opener.Kind);
        Assert.Null(opener.DayId);
    }

    [Fact]
    public void TransitDay_GetsPageOnlyWhenItHasContentOnADistinctDate()
    {
        var day = Day(1, Today.AddDays(-2));
        var sameDate = Day(2, Today.AddDays(-2), stops: true, kind: TripDayKind.Transit);
        var empty = Day(3, Today.AddDays(-1), kind: TripDayKind.Transit);
        var distinct = Day(4, Today, stops: true, kind: TripDayKind.Transit);

        var doc = Fill(null, Ctx([day, sameDate, empty, distinct]));

        Assert.Equal([day.DayId.ToString(), distinct.DayId.ToString()], doc.Pages.Skip(1).Select(p => p.DayId));
    }

    [Fact]
    public void Migrates2000CharLegacyNoteWithMultiPageSpillWithoutClipping()
    {
        var paragraph = "Morning coffee in the sunlit piazza watching the tram roll past old stone facades. ";
        var legacyNote = string.Join("\n", Enumerable.Repeat(paragraph, 23));
        Assert.True(legacyNote.Length > 1900 && legacyNote.Length <= 2000);

        var doc = Fill(null, Ctx([Day(1, new DateOnly(2026, 5, 1))], legacyNote: legacyNote));

        var spill = doc.Pages
            .Where(p => p.Kind != JournalPageKinds.Day)
            .SelectMany(p => p.Elements)
            .Where(e => e.Type == "note")
            .ToList();
        Assert.True(spill.Count >= 2, "2,000-char legacy note should spill onto continuation page(s).");
        Assert.All(spill, n => Assert.True(n.Y + n.H <= 100.01 && n.X + n.W <= 100.01));
        Assert.Equal("note", doc.Pages[0].Elements.Single(e => e.Type == "note").SlotId);

        var expectedWords = legacyNote.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries);
        var actualWords = string.Join(" ", spill.Select(n => n.Text)).Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries);
        Assert.Equal(expectedWords, actualWords);
        Assert.All(spill, n => Assert.True(n.Text!.Length <= JournalDocumentValidator.MaxNoteTextLength));
    }

    [Fact]
    public void LegacyNoteSeeds_OpenerAndSpillNotesAreMarked_AnEmptyStarterNoteIsNot()
    {
        var paragraph = "Morning coffee in the sunlit piazza watching the tram roll past old stone facades. ";
        var legacyNote = string.Join("\n", Enumerable.Repeat(paragraph, 23));

        var seeded = Fill(null, Ctx([Day(1, new DateOnly(2026, 5, 1))], legacyNote: legacyNote));
        var seededNotes = seeded.Pages.Where(p => p.Kind != JournalPageKinds.Day).SelectMany(p => p.Elements).Where(e => e.Type == "note").ToList();
        Assert.True(seededNotes.Count >= 2);
        Assert.All(seededNotes, n => Assert.True(n.LegacyNote));

        var blank = Fill(null, Ctx([Day(1, new DateOnly(2026, 5, 1))]));
        Assert.All(blank.Pages.SelectMany(p => p.Elements).Where(e => e.Type == "note"), n => Assert.Null(n.LegacyNote));
    }

    [Fact]
    public void ARunThatChangesTheDocument_KeepsEveryExistingElementField()
    {
        var day = Day(1, Today.AddDays(-1));
        var doc = Fill(null, Ctx([day]));
        doc.Pages[0].Elements.Add(new JournalElementDoc
        {
            Id = "rich",
            Type = "gallery",
            X = 5,
            Y = 5,
            W = 30,
            H = 20,
            ZIndex = 20,
            Scope = "all",
            Layout = "grid",
            AttachmentIds = ["a", "b"],
            InkColor = "red"
        });
        doc.Pages[0].ArrangedBy = JournalArrangedBy.User;

        var updated = Fill(doc, Ctx([day, Day(2, Today)]));

        var rich = updated.Pages[0].Elements.Single(e => e.Id == "rich");
        Assert.Equal("grid", rich.Layout);
        Assert.Equal(["a", "b"], rich.AttachmentIds);
        Assert.Equal("red", rich.InkColor);
    }

    [Theory]
    [InlineData(1, "day-mix.v1", 1)]
    [InlineData(2, "two-photos.v1", 2)]
    [InlineData(3, "two-photos.v1", 2)]
    [InlineData(4, "photo-grid.v1", 4)]
    [InlineData(7, "photo-grid.v1", 4)]
    public void Autopilot_PlacesOnePhotoElementPerPhotoSlot_InOrder_AndLeavesTheRestUnplaced(int photos, string layoutId, int placed)
    {
        var day = Day(1, Today.AddDays(-1), photos: photos);

        var page = DayPage(Fill(null, Ctx([day])), day);

        Assert.Equal(layoutId, page.LayoutId);
        Assert.DoesNotContain(page.Elements, e => e.Type == "gallery");
        var photoElements = page.Elements.Where(e => e.Type == "photo").OrderBy(e => e.SlotId).ToList();
        Assert.Equal(placed, photoElements.Count);
        Assert.Equal(
            day.PhotoAttachmentIds.Take(placed).Select(id => id.ToString()),
            photoElements.Select(e => e.AttachmentId));
        var slots = JournalCatalog.FindLayout(layoutId)!.Slots;
        Assert.All(photoElements, e =>
        {
            var slot = slots.Single(s => s.Id == e.SlotId);
            Assert.Equal((slot.X, slot.Y, slot.W, slot.H), (e.X, e.Y, e.W, e.H));
        });
    }

    [Fact]
    public void Autopilot_Relayout_RebuildsPhotoElementsForTheNewLayout()
    {
        var id = Guid.NewGuid();
        var ids = Ids(5);
        var date = Today.AddDays(-1);
        var doc = Fill(null, Ctx([Day(1, date, id: id) with { PhotoAttachmentIds = ids.Take(2).ToList() }]));
        Assert.Equal(["p1", "p2"], doc.Pages[1].Elements.Where(e => e.Type == "photo").Select(e => e.SlotId).Order());

        var relaid = Fill(doc, Ctx([Day(1, date, id: id) with { PhotoAttachmentIds = ids }]));

        var page = relaid.Pages[1];
        Assert.Equal("photo-grid.v1", page.LayoutId);
        Assert.Equal(
            ids.Take(4).Select(x => x.ToString()),
            page.Elements.Where(e => e.Type == "photo").OrderBy(e => e.SlotId).Select(e => e.AttachmentId));
    }

    [Fact]
    public void TicketDay_PlacesATicketElementInT1_FilledFromTheTicketData()
    {
        var day = Day(1, new DateOnly(2026, 6, 14), ticketData: new JournalAutoFillTicketFact(
            Mode: "train",
            FromLabel: "Wien Hbf",
            ToLabel: "Salzburg Hbf",
            Carrier: "OeBB",
            LineNumber: "RJ 563",
            DepartureTime: new TimeOnly(9, 5)));

        var page = DayPage(Fill(null, Ctx([day])), day);

        Assert.Equal("ticket-note.v1", page.LayoutId);
        var ticket = Assert.Single(page.Elements, e => e.Type == "ticket");
        Assert.Equal("t1", ticket.SlotId);
        Assert.Equal("train", ticket.Mode);
        Assert.Equal("Wien Hbf", ticket.OriginLabel);
        Assert.Equal("Salzburg Hbf", ticket.DestinationLabel);
        Assert.Equal("OeBB", ticket.Carrier);
        Assert.Equal("RJ 563", ticket.LineNumber);
        Assert.Null(ticket.BookingRef);
        Assert.Equal("09:05", ticket.TimeLabel);
        Assert.Equal("2026-06-14", ticket.DateLabel);
        Assert.Equal("n1", Assert.Single(page.Elements, e => e.Type == "note").SlotId);
    }

    [Fact]
    public void TicketDay_WithoutDetails_StillGetsATicketWithTheDate_EvenWhenUpcoming()
    {
        var day = Day(1, Today.AddDays(5), ticket: true);

        var page = DayPage(Fill(null, Ctx([day])), day);

        var ticket = Assert.Single(page.Elements, e => e.Type == "ticket");
        Assert.Equal("t1", ticket.SlotId);
        Assert.Equal(day.ResolvedDate!.Value.ToString("yyyy-MM-dd"), ticket.DateLabel);
    }

    [Fact]
    public void TicketDay_TruncatesOverlongTicketData_SoTheDocumentStaysValid()
    {
        var long80 = new string('x', 80);
        var day = Day(1, Today.AddDays(-1), ticketData: new JournalAutoFillTicketFact(
            Mode: "flight", FromLabel: long80, ToLabel: long80, Carrier: long80, LineNumber: long80));

        var page = DayPage(Fill(null, Ctx([day])), day);

        var ticket = Assert.Single(page.Elements, e => e.Type == "ticket");
        Assert.Equal(60, ticket.OriginLabel!.Length);
        Assert.Equal(60, ticket.Carrier!.Length);
        Assert.Equal(32, ticket.LineNumber!.Length);
    }

    [Fact]
    public void MapStopsDay_GetsADayScopedMapInM1_AlsoWhenUpcoming_AndTheOpenerMapHasNoDay()
    {
        var past = Day(1, Today.AddDays(-1), stops: true);
        var upcoming = Day(2, Today.AddDays(2), stops: true);
        var noStops = Day(3, Today.AddDays(3));

        var doc = Fill(null, Ctx([past, upcoming, noStops]));

        foreach (var day in new[] { past, upcoming })
        {
            var page = DayPage(doc, day);
            Assert.Equal("map-stops.v1", page.LayoutId);
            var map = Assert.Single(page.Elements, e => e.Type == "map");
            Assert.Equal("m1", map.SlotId);
            Assert.Equal(day.DayId.ToString(), map.DayId);
        }

        Assert.DoesNotContain(DayPage(doc, noStops).Elements, e => e.Type == "map");
        Assert.Null(Assert.Single(doc.Pages[0].Elements, e => e.Type == "map").DayId);
    }

    [Fact]
    public void Autopilot_PlacesStoredWeather_InDayMixWeatherSlot()
    {
        var day = Day(1, Today.AddDays(-1), photos: 1, stops: true, weather: true);

        var doc = Fill(null, Ctx([day]));

        var page = DayPage(doc, day);
        Assert.Equal("day-mix.v1", page.LayoutId);
        var weather = Assert.Single(page.Elements, e => e.Type == "weather");
        Assert.Equal("w1", weather.SlotId);
        Assert.Equal("partly-cloudy", weather.Condition);
        Assert.Equal(21.5, weather.TempHighC);
        Assert.Equal(12.0, weather.TempLowC);
        Assert.Equal("Vienna", weather.LocationLabel);
        Assert.Equal(Today.AddDays(-1).ToString("yyyy-MM-dd"), weather.DateLabel);
        Assert.Equal("C", weather.Unit);
    }

    [Fact]
    public void Assist_PlacesStoredWeather_InDayMixWeatherSlot()
    {
        var day = Day(1, Today, weather: true);

        var doc = Fill(Assist(), Ctx([day]));

        Assert.Equal("w1", Assert.Single(DayPage(doc, day).Elements, e => e.Type == "weather").SlotId);
    }

    [Fact]
    public void DayWithoutSnapshot_GetsNoWeatherElement()
    {
        var day = Day(1, Today.AddDays(-1), photos: 1, stops: true);

        Assert.DoesNotContain(DayPage(Fill(null, Ctx([day])), day).Elements, e => e.Type == "weather");
    }

    [Fact]
    public void UpcomingDay_GetsNoWeather()
    {
        var future = Day(1, Today.AddDays(1), photos: 1, stops: true, weather: true);
        var undated = Day(2, null, photos: 1, stops: true, weather: true);

        var doc = Fill(Assist(), Ctx([future, undated]));

        Assert.DoesNotContain(doc.Pages.SelectMany(p => p.Elements), e => e.Type == "weather");
    }

    [Fact]
    public void AutoPage_WeatherElementIsUpdatedInPlace_WhenANewerSnapshotArrives()
    {
        var day = Day(1, Today, photos: 1, stops: true, weather: true);
        var first = Fill(null, Ctx([day]));
        var placed = Assert.Single(DayPage(first, day).Elements, e => e.Type == "weather");

        var later = Fill(first, Ctx([day with { Weather = Wx(Today, max: 27.0, condition: "sunny") }]));

        var updated = Assert.Single(DayPage(later, day).Elements, e => e.Type == "weather");
        Assert.Equal(placed.Id, updated.Id);
        Assert.Equal(placed.SlotId, updated.SlotId);
        Assert.Equal(27.0, updated.TempHighC);
        Assert.Equal("sunny", updated.Condition);
    }

    [Fact]
    public void UserPage_WeatherNeverChanged()
    {
        var day = Day(1, Today, photos: 1, stops: true, weather: true);
        var doc = Fill(null, Ctx([day]));
        var page = DayPage(doc, day);
        page.ArrangedBy = JournalArrangedBy.User;
        page.Elements.RemoveAll(e => e.Type == "weather");
        var before = JournalDocumentJson.Serialize(doc);

        var removedStaysRemoved = Fill(doc, Ctx([day]));
        Assert.Equal(before, JournalDocumentJson.Serialize(removedStaysRemoved));

        page.Elements.Add(new JournalElementDoc
        {
            Id = "mine", Type = "weather", Condition = "snow", TempHighC = -3, TempLowC = -9, SlotId = "w1", X = 70, Y = 3, W = 22, H = 10
        });
        var edited = Fill(doc, Ctx([day with { Weather = Wx(Today, max: 30.0) }]));
        var kept = Assert.Single(DayPage(edited, day).Elements, e => e.Type == "weather");
        Assert.Equal("snow", kept.Condition);
        Assert.Equal(-3, kept.TempHighC);
    }

    [Fact]
    public void Manual_NeverGetsWeather()
    {
        var day = Day(1, Today, photos: 1, stops: true, weather: true);

        var doc = Fill(Manual(), Ctx([day]));

        Assert.Empty(DayPage(doc, day).Elements);
    }
}
