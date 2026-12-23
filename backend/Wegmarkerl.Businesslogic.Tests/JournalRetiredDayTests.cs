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
}
