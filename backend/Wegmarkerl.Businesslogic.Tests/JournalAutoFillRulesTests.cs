using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.Entities.Enums;
using Xunit;

namespace Wegmarkerl.Businesslogic.Tests;

public sealed class JournalAutoFillRulesTests
{
    private static readonly DateOnly Today = new(2026, 6, 15);

    [Fact]
    public void EnsureAutoFilled_CreatesIntroSpreadForDay1AndAppendsSubsequentStartedDaysOnly()
    {
        var tripId = Guid.NewGuid();
        var outboundId = Guid.NewGuid();
        var day1Id = Guid.NewGuid();
        var day2Id = Guid.NewGuid();
        var day3FutureId = Guid.NewGuid();
        var returnId = Guid.NewGuid();

        var days = new List<JournalAutoFillDayFact>
        {
            new(outboundId, TripDayKind.Outbound, new DateOnly(2026, 6, 14), null, HasStops: true, HasPhotos: true),
            new(day1Id, TripDayKind.Day, new DateOnly(2026, 6, 14), 1, HasStops: true, HasPhotos: false),
            new(day2Id, TripDayKind.Day, Today, 2, HasStops: true, HasPhotos: false),
            new(day3FutureId, TripDayKind.Day, new DateOnly(2026, 6, 16), 3, HasStops: true, HasPhotos: false),
            new(returnId, TripDayKind.Return, new DateOnly(2026, 6, 16), null, HasStops: true, HasPhotos: false)
        };

        var ctx = new JournalAutoFillContext(
            tripId,
            new DateOnly(2026, 6, 14),
            new DateOnly(2026, 6, 16),
            Today,
            days,
            HasUnlockedCountry: true,
            HasAnyPhotos: true);

        var result = JournalAutoFillRules.EnsureAutoFilled(null, ctx);

        Assert.True(result.Changed);
        // Page 1 (Left Intro), Page 2 (Right Intro / Day 1), Page 3 (Day 2). Day 3 is future; Outbound/Return folded.
        Assert.Equal(3, result.Document.Pages.Count);
        Assert.Contains(JournalAutoFillRules.IntroKey, result.Document.GeneratedDayKeys);
        Assert.Contains(day1Id.ToString(), result.Document.GeneratedDayKeys);
        Assert.Contains(day2Id.ToString(), result.Document.GeneratedDayKeys);
        Assert.DoesNotContain(day3FutureId.ToString(), result.Document.GeneratedDayKeys);
        Assert.DoesNotContain(outboundId.ToString(), result.Document.GeneratedDayKeys);
        Assert.DoesNotContain(returnId.ToString(), result.Document.GeneratedDayKeys);

        // Page 1 has Map + Stamp + Journey Stats ledger.
        Assert.Contains(result.Document.Pages[0].Elements, e => e.Type == "map" && e.Style == "taped");
        Assert.Contains(result.Document.Pages[0].Elements, e => e.Type == "stamp");
        Assert.Contains(result.Document.Pages[0].Elements, e => e.Type == "stats" && e.Style == "ledger");

        // Page 2 has Day 1 Stops, Day 1 Gallery (triggered by Outbound photos folding into Day 1), Weather, Quote, and starter Note.
        Assert.Contains(result.Document.Pages[1].Elements, e => e.Type == "stops" && e.Scope == "day" && e.DayId == day1Id.ToString());
        Assert.Contains(result.Document.Pages[1].Elements, e => e.Type == "gallery" && e.Scope == "day" && e.DayId == day1Id.ToString());
        Assert.Contains(result.Document.Pages[1].Elements, e => e.Type == "weather" && e.Condition == "partly-cloudy");
        Assert.Contains(result.Document.Pages[1].Elements, e => e.Type == "quote" && e.Style == "serif");
        Assert.Contains(result.Document.Pages[1].Elements, e => e.Type == "note" && e.FontScale == 1.0);

        // Page 3 has Day 2 Stops + Gallery + Weather + Quote + Note.
        Assert.Equal(day2Id.ToString(), result.Document.Pages[2].DayId);
        Assert.Equal(2, result.Document.Pages[2].DayNumber);
        Assert.Contains(result.Document.Pages[2].Elements, e => e.Type == "stops" && e.DayId == day2Id.ToString());
        Assert.Contains(result.Document.Pages[2].Elements, e => e.Type == "gallery" && e.DayId == day2Id.ToString());
        Assert.Contains(result.Document.Pages[2].Elements, e => e.Type == "weather");
        Assert.Contains(result.Document.Pages[2].Elements, e => e.Type == "quote");

        // Document validates cleanly.
        var json = JournalDocumentJson.Serialize(result.Document);
        var validation = JournalDocumentValidator.Validate(json, new HashSet<Guid>(), new HashSet<string>(), JournalStampRules.StampElementIds(result.Document));
        Assert.True(validation.IsValid, validation.Error);
    }

    [Fact]
    public void EnsureAutoFilled_IsIdempotent_AndNeverReCreatesDeletedElements()
    {
        var day1Id = Guid.NewGuid();
        var day2Id = Guid.NewGuid();
        var ctx = new JournalAutoFillContext(
            Guid.NewGuid(),
            new DateOnly(2026, 6, 1),
            new DateOnly(2026, 6, 2),
            Today,
            [
                new(day1Id, TripDayKind.Day, new DateOnly(2026, 6, 1), 1, true, false),
                new(day2Id, TripDayKind.Day, new DateOnly(2026, 6, 2), 2, true, false)
            ],
            HasUnlockedCountry: true,
            HasAnyPhotos: false);

        var first = JournalAutoFillRules.EnsureAutoFilled(null, ctx);
        Assert.True(first.Changed);

        // Second run makes no changes.
        var second = JournalAutoFillRules.EnsureAutoFilled(first.Document, ctx);
        Assert.False(second.Changed);

        // User deletes every element on every page and moves nothing back.
        foreach (var page in first.Document.Pages)
        {
            page.Elements.Clear();
        }

        var afterDelete = JournalAutoFillRules.EnsureAutoFilled(first.Document, ctx);
        Assert.False(afterDelete.Changed);
        Assert.All(afterDelete.Document.Pages, p => Assert.Empty(p.Elements));
    }

    [Fact]
    public void EnsureAutoFilled_OmitsStampWhenNoUnlockedCountry_AndUsesAllScopeForSingleDayTrip()
    {
        var day1Id = Guid.NewGuid();
        var ctx = new JournalAutoFillContext(
            Guid.NewGuid(),
            Today,
            Today,
            Today,
            [new(day1Id, TripDayKind.Day, Today, 1, true, false)],
            HasUnlockedCountry: false,
            HasAnyPhotos: false);

        var result = JournalAutoFillRules.EnsureAutoFilled(null, ctx);

        Assert.Equal(2, result.Document.Pages.Count);
        Assert.DoesNotContain(result.Document.Pages[0].Elements, e => e.Type == "stamp");
        var stops = Assert.Single(result.Document.Pages[1].Elements, e => e.Type == "stops");
        Assert.Equal("all", stops.Scope);
        Assert.DoesNotContain(result.Document.Pages[1].Elements, e => e.Type == "gallery");
    }

    [Fact]
    public void EnsureAutoFilled_IncludesDistinctDateTransitDayOnlyWhenItHasContent()
    {
        var day1Id = Guid.NewGuid();
        var sameDateTransitId = Guid.NewGuid();
        var emptyTransitId = Guid.NewGuid();
        var distinctTransitId = Guid.NewGuid();

        var ctx = new JournalAutoFillContext(
            Guid.NewGuid(),
            new DateOnly(2026, 6, 1),
            new DateOnly(2026, 6, 3),
            Today,
            [
                new(day1Id, TripDayKind.Day, new DateOnly(2026, 6, 1), 1, true, false),
                new(sameDateTransitId, TripDayKind.Transit, new DateOnly(2026, 6, 1), null, true, true),
                new(emptyTransitId, TripDayKind.Transit, new DateOnly(2026, 6, 2), null, false, false),
                new(distinctTransitId, TripDayKind.Transit, new DateOnly(2026, 6, 3), null, true, false)
            ],
            HasUnlockedCountry: false,
            HasAnyPhotos: false);

        var result = JournalAutoFillRules.EnsureAutoFilled(null, ctx);

        Assert.Contains(distinctTransitId.ToString(), result.Document.GeneratedDayKeys);
        Assert.DoesNotContain(sameDateTransitId.ToString(), result.Document.GeneratedDayKeys);
        Assert.DoesNotContain(emptyTransitId.ToString(), result.Document.GeneratedDayKeys);
        Assert.Equal(3, result.Document.Pages.Count);
    }

    [Fact]
    public void EnsureAutoFilled_Migrates2000CharLegacyNoteWithMultiPageSpillWithoutClipping()
    {
        var day1Id = Guid.NewGuid();
        var paragraph = "Morning coffee in the sunlit piazza watching the tram roll past old stone facades. ";
        var legacyNote = string.Join("\n", Enumerable.Repeat(paragraph, 23));
        Assert.True(legacyNote.Length > 1900 && legacyNote.Length <= 2000);

        var ctx = new JournalAutoFillContext(
            Guid.NewGuid(),
            new DateOnly(2026, 5, 1),
            new DateOnly(2026, 5, 1),
            Today,
            [new(day1Id, TripDayKind.Day, new DateOnly(2026, 5, 1), 1, true, false)],
            HasUnlockedCountry: true,
            HasAnyPhotos: false,
            LegacyNoteText: legacyNote);

        var result = JournalAutoFillRules.EnsureAutoFilled(null, ctx);

        var noteElements = result.Document.Pages
            .SelectMany(p => p.Elements)
            .Where(e => e.Type == "note")
            .ToList();

        Assert.True(noteElements.Count >= 2, "2,000-char legacy note should spill onto continuation page(s).");
        Assert.All(noteElements, n => Assert.True(n.Y + n.H <= 94.01));

        // Verify all non-whitespace words from the legacy note are preserved across the spilled note elements.
        var combined = string.Join(" ", noteElements.Select(n => n.Text));
        var expectedWords = legacyNote.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries);
        var actualWords = combined.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries);
        Assert.Equal(expectedWords, actualWords);

        // Generated document passes validator cleanly.
        var json = JournalDocumentJson.Serialize(result.Document);
        var validation = JournalDocumentValidator.Validate(json, new HashSet<Guid>(), new HashSet<string>(), JournalStampRules.StampElementIds(result.Document));
        Assert.True(validation.IsValid, validation.Error);
    }

    [Fact]
    public void EnsureAutoFilled_RespectsMaxPagesCapOnVeryLongTrips()
    {
        var start = new DateOnly(2026, 1, 1);
        var days = Enumerable.Range(0, 130)
            .Select(i => new JournalAutoFillDayFact(Guid.NewGuid(), TripDayKind.Day, start.AddDays(i), i + 1, true, false))
            .ToList();

        var ctx = new JournalAutoFillContext(
            Guid.NewGuid(),
            start,
            start.AddDays(129),
            Today,
            days,
            HasUnlockedCountry: true,
            HasAnyPhotos: false);

        var result = JournalAutoFillRules.EnsureAutoFilled(null, ctx);

        Assert.Equal(JournalDocumentValidator.MaxPages, result.Document.Pages.Count);
        var validation = JournalDocumentValidator.Validate(JournalDocumentJson.Serialize(result.Document), new HashSet<Guid>(), new HashSet<string>(), JournalStampRules.StampElementIds(result.Document));
        Assert.True(validation.IsValid, validation.Error);
    }
}
