using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.Entities.Enums;
using Xunit;

namespace Wegmarkerl.Businesslogic.Tests;

public sealed class JournalRetiredDayTests
{
    private static readonly DateOnly Today = new(2026, 7, 2);

    private static JournalAutoFillDayFact Day(Guid id, int sortOrder, DateOnly? date) =>
        new(id, TripDayKind.Day, date, sortOrder, sortOrder, false, [], null, null);

    private static JournalAutoFillContext Context(DateOnly? start, params JournalAutoFillDayFact[] days) =>
        new(Guid.NewGuid(), start, start?.AddDays(days.Length - 1), Today, days, []);

    private static JournalElementDoc Note(string id, string text) => JournalBuilders.Note(id, text).Placed(10, 20, 50, 20);

    private static JournalPageDoc DayPage(string id, Guid dayId, int dayNumber, params JournalElementDoc[] elements) => new()
    {
        Id = id, Kind = JournalPageKinds.Day, DayId = dayId.ToString(), DayNumber = dayNumber,
        ArrangedBy = JournalArrangedBy.User, Elements = [.. elements]
    };

    private static JournalPageDoc Custom(string id, JournalRetiredDayDoc? retired = null, params JournalElementDoc[] elements) =>
        new() { Id = id, Kind = JournalPageKinds.Custom, RetiredDay = retired, Elements = [.. elements] };

    private static JournalPageDoc Opener() => new() { Id = "opener", Kind = JournalPageKinds.Opener };

    [Fact]
    public void AVanishedDayPage_KeepsTheDateItsDayHad()
    {
        var kept = Guid.NewGuid();
        var doc = new JournalDocument { Pages = [Opener(), DayPage("p1", kept, 1), DayPage("p3", Guid.NewGuid(), 3, Note("n", "boat tour"))] };

        var filled = JournalAutoFillRules.EnsureAutoFilled(doc, Context(new DateOnly(2026, 7, 1), Day(kept, 1, new DateOnly(2026, 7, 1)))).Document;

        var retired = filled.Pages.Single(p => p.Id == "p3");
        Assert.Equal(JournalPageKinds.Custom, retired.Kind);
        Assert.Equal("2026-07-03", retired.RetiredDay?.Date);
        Assert.Null(filled.Pages.Single(p => p.Id == "p1").RetiredDay);
    }

    [Fact]
    public void AVanishedDayPageWithoutAnyDate_IsMarkedUndated()
    {
        var doc = new JournalDocument { Pages = [Opener(), DayPage("p2", Guid.NewGuid(), 2, Note("n", "someday"))] };

        var filled = JournalAutoFillRules.EnsureAutoFilled(doc, Context(null)).Document;

        var retired = filled.Pages.Single(p => p.Id == "p2");
        Assert.NotNull(retired.RetiredDay);
        Assert.Null(retired.RetiredDay!.Date);
    }

    [Theory]
    [InlineData(int.MaxValue)]
    [InlineData(2_000_000_000)]
    public void AVanishedDayPageNumberedPastTheCalendar_IsMarkedUndated(int dayNumber)
    {
        var doc = new JournalDocument { Pages = [Opener(), DayPage("far", Guid.NewGuid(), dayNumber, Note("n", "someday"))] };

        var filled = JournalAutoFillRules.EnsureAutoFilled(doc, Context(new DateOnly(2026, 7, 1))).Document;

        var retired = filled.Pages.Single(p => p.Id == "far");
        Assert.Equal(JournalPageKinds.Custom, retired.Kind);
        Assert.NotNull(retired.RetiredDay);
        Assert.Null(retired.RetiredDay!.Date);
    }

    [Fact]
    public void AVanishedDayPageOnTheLastCalendarDay_KeepsItsDate()
    {
        var doc = new JournalDocument { Pages = [Opener(), DayPage("last", Guid.NewGuid(), 2, Note("n", "the end"))] };

        var filled = JournalAutoFillRules.EnsureAutoFilled(doc, Context(DateOnly.MaxValue.AddDays(-1))).Document;

        Assert.Equal("9999-12-31", filled.Pages.Single(p => p.Id == "last").RetiredDay?.Date);
    }

    [Theory]
    [InlineData("2026-07-05", false)]
    [InlineData("2026-07-02", true)]
    [InlineData("2026-06-30", true)]
    [InlineData(null, false)]
    public void ALink_ShowsARetiredPageAndTheCustomPagesBehindIt_OnlyOnceItsDateHasCome(string? date, bool shown)
    {
        var past = Guid.NewGuid();
        var later = Guid.NewGuid();
        var doc = new JournalDocument
        {
            Pages =
            [
                Opener(),
                DayPage("p-past", past, 1),
                Custom("retired", new JournalRetiredDayDoc { Date = date }, Note("n", "boat tour")),
                Custom("behind"),
                DayPage("p-later", later, 2)
            ]
        };
        var days = new[] { Day(past, 1, new DateOnly(2026, 7, 1)), Day(later, 2, new DateOnly(2026, 7, 2)) };

        var view = JournalShareDocument.Build(doc, days, [], Today);

        string[] expected = shown ? ["opener", "p-past", "retired", "behind", "p-later"] : ["opener", "p-past", "p-later"];
        Assert.Equal(expected, view.Document.Pages.Select(p => p.Id).ToArray());
        Assert.DoesNotContain("retiredDay", JournalDocumentJson.Serialize(view.Document));
    }

    [Fact]
    public void ARetiredPageInFrontOfAnUpcomingDay_StaysHiddenEvenWhenItsOwnDateHasCome()
    {
        var upcoming = Guid.NewGuid();
        var doc = new JournalDocument
        {
            Pages = [Opener(), DayPage("p-up", upcoming, 1), Custom("retired", new JournalRetiredDayDoc { Date = "2026-06-01" })]
        };

        var view = JournalShareDocument.Build(doc, [Day(upcoming, 1, new DateOnly(2026, 7, 9))], [], Today);

        Assert.Equal(["opener"], view.Document.Pages.Select(p => p.Id).ToArray());
    }

    [Fact]
    public void ASave_KeepsTheStoredRetiredDate_AndIgnoresWhatTheClientSent()
    {
        var stored = new JournalDocument { Pages = [Custom("a", new JournalRetiredDayDoc { Date = "2026-07-05" }), Custom("b")] };
        var incoming = new JournalDocument
        {
            Pages = [Custom("a"), Custom("b", new JournalRetiredDayDoc { Date = "2026-06-01" }), Custom("c", new JournalRetiredDayDoc())]
        };

        JournalRetiredDays.Carry(stored, incoming);

        Assert.Equal("2026-07-05", incoming.Pages[0].RetiredDay?.Date);
        Assert.Null(incoming.Pages[1].RetiredDay);
        Assert.Null(incoming.Pages[2].RetiredDay);
    }

    [Theory]
    [InlineData("2026-07-05", true)]
    [InlineData(null, true)]
    [InlineData("05.07.2026", false)]
    [InlineData("2026-13-01", false)]
    public void TheValidator_AcceptsOnlyAnIsoDateOrNone(string? date, bool valid)
    {
        var doc = new JournalDocument { Pages = [Custom("a", new JournalRetiredDayDoc { Date = date })] };

        var result = JournalDocumentValidator.Validate(
            JournalDocumentJson.Serialize(doc), new HashSet<Guid>(), new HashSet<string>(), new Dictionary<string, string?>());

        Assert.Equal(valid, result.IsValid);
    }

    private static JournalRetiredPage Kept(string id, string? date) => new() { Id = id, Date = date };

    private static (string, string?)[] KeptDates(JournalDocument doc) =>
        (doc.RetiredPages ?? []).Select(r => (r.Id, r.Date)).ToArray();

    [Theory]
    [InlineData("2026-07-05")]
    [InlineData(null)]
    public void ADeletedRetiredPage_GetsItsHideDateBackWhenItReturns(string? date)
    {
        var stored = new JournalDocument { Pages = [Opener(), Custom("a", new JournalRetiredDayDoc { Date = date })] };
        var deleted = new JournalDocument { Pages = [Opener()] };
        JournalRetiredDays.Carry(stored, deleted);
        Assert.Equal([("a", date)], KeptDates(deleted));

        var later = new JournalDocument { Pages = [Opener()] };
        JournalRetiredDays.Carry(deleted, later);
        Assert.Equal([("a", date)], KeptDates(later));

        var back = new JournalDocument { Pages = [Opener(), Custom("a")] };
        JournalRetiredDays.Carry(later, back);

        Assert.NotNull(back.Pages[1].RetiredDay);
        Assert.Equal(date, back.Pages[1].RetiredDay!.Date);
        Assert.Null(back.RetiredPages);
    }

    [Fact]
    public void AForgedListOfRetiredPages_IsIgnored()
    {
        var stored = new JournalDocument { RetiredPages = [Kept("a", "2026-07-05")] };
        var incoming = new JournalDocument { Pages = [Custom("forged")], RetiredPages = [Kept("forged", "2026-06-01")] };

        JournalRetiredDays.Carry(stored, incoming);

        Assert.Equal([("a", "2026-07-05")], KeptDates(incoming));
        Assert.Null(incoming.Pages[0].RetiredDay);

        var first = new JournalDocument { RetiredPages = [Kept("forged", "2026-06-01")] };
        JournalRetiredDays.Carry(null, first);
        Assert.Null(first.RetiredPages);
    }

    [Fact]
    public void TheListOfRetiredPagesIsCapped_OldestEntriesGoFirst()
    {
        var max = JournalDocumentValidator.MaxRetiredPages;
        var stored = new JournalDocument
        {
            Pages = Enumerable.Range(0, 3).Select(i => Custom($"new-{i}", new JournalRetiredDayDoc())).ToList(),
            RetiredPages = Enumerable.Range(0, max - 1).Select(i => Kept($"old-{i}", null)).ToList()
        };
        var next = new JournalDocument();

        JournalRetiredDays.Carry(stored, next);

        var ids = next.RetiredPages!.Select(r => r.Id).ToList();
        Assert.Equal(max, ids.Count);
        Assert.Equal(["new-0", "new-1", "new-2"], ids.TakeLast(3));
        Assert.DoesNotContain("old-1", ids);
        Assert.Contains("old-2", ids);
    }

    [Fact]
    public void Autofill_KeepsTheListOfRetiredPages()
    {
        var doc = new JournalDocument { Pages = [Opener()], RetiredPages = [Kept("a", "2026-07-05")] };

        var filled = JournalAutoFillRules.EnsureAutoFilled(doc, Context(new DateOnly(2026, 7, 1))).Document;

        Assert.Equal([("a", "2026-07-05")], KeptDates(filled));
    }
}
