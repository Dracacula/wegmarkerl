using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.Entities.Enums;
using Xunit;

namespace Wegmarkerl.Businesslogic.Tests;

public sealed class AtlasRulesTests
{
    private static readonly DateOnly Today = new(2026, 6, 15);
    private static readonly IReadOnlyDictionary<string, AtlasScratchFact> NoScratches =
        new Dictionary<string, AtlasScratchFact>();

    [Fact]
    public void IsTripOver_HandlesEndDateStartDateOnlyAndUndated()
    {
        // Over the day after EndDate.
        Assert.True(AtlasRules.IsTripOver(new DateOnly(2026, 6, 1), new DateOnly(2026, 6, 14), Today));
        // Ending today is NOT over yet.
        Assert.False(AtlasRules.IsTripOver(new DateOnly(2026, 6, 1), Today, Today));
        // StartDate-only trip is over the next day.
        Assert.True(AtlasRules.IsTripOver(new DateOnly(2026, 6, 14), null, Today));
        Assert.False(AtlasRules.IsTripOver(Today, null, Today));
        // EndDate-only trip is over the next day.
        Assert.True(AtlasRules.IsTripOver(null, new DateOnly(2026, 6, 14), Today));
        Assert.False(AtlasRules.IsTripOver(null, Today, Today));
        // Undated trip is never over.
        Assert.False(AtlasRules.IsTripOver(null, null, Today));
    }

    [Fact]
    public void EffectiveStart_UnlockDate_IsTripStarted_AndIsStopUnlocked_FollowAdventCalendarRules()
    {
        var start = new DateOnly(2026, 6, 15);
        var end = new DateOnly(2026, 6, 20);
        var day3 = new DateOnly(2026, 6, 17);

        Assert.Equal(start, AtlasRules.EffectiveStart(start, end));
        Assert.Equal(end, AtlasRules.EffectiveStart(null, end));
        Assert.Null(AtlasRules.EffectiveStart(null, null));

        // Trip starts on departure day (today >= effectiveStart).
        Assert.True(AtlasRules.IsTripStarted(start, end, Today));
        Assert.False(AtlasRules.IsTripStarted(new DateOnly(2026, 6, 16), end, Today));
        Assert.False(AtlasRules.IsTripStarted(null, null, Today));

        // Stop unlock prefers stopDate, then startDate, then endDate.
        Assert.Equal(day3, AtlasRules.UnlockDate(start, end, day3));
        Assert.Equal(start, AtlasRules.UnlockDate(start, end, null));
        Assert.Equal(end, AtlasRules.UnlockDate(null, end, null));
        Assert.Null(AtlasRules.UnlockDate(null, null, null));

        // Day 1 stop unlocks today; Day 3 stop stays locked until Day 3.
        Assert.True(AtlasRules.IsStopUnlocked(start, end, start, Today));
        Assert.False(AtlasRules.IsStopUnlocked(start, end, day3, Today));
        Assert.True(AtlasRules.IsStopUnlocked(start, end, day3, day3));
        // Undated trip never unlocks even if a stray stopDate exists.
        Assert.False(AtlasRules.IsStopUnlocked(null, null, Today, Today));
    }

    [Fact]
    public void AvailableOn_ReturnsUnlockDateOrNullForUndated()
    {
        var start = new DateOnly(2026, 6, 20);
        var end = new DateOnly(2026, 6, 25);
        var stopDate = new DateOnly(2026, 6, 22);

        Assert.Equal(stopDate, AtlasRules.AvailableOn(start, end, stopDate));
        Assert.Equal(start, AtlasRules.AvailableOn(start, end));
        Assert.Equal(end, AtlasRules.AvailableOn(null, end));
        Assert.Null(AtlasRules.AvailableOn(null, null, stopDate));
    }

    [Fact]
    public void ResolveDayDate_HandlesExplicitDateAndKindFallbacks()
    {
        var start = new DateOnly(2026, 6, 10);
        var end = new DateOnly(2026, 6, 15);
        var explicitDate = new DateOnly(2026, 6, 12);

        Assert.Equal(explicitDate, AtlasRules.ResolveDayDate(start, end, TripDayKind.Day, explicitDate, 1));
        Assert.Equal(start, AtlasRules.ResolveDayDate(start, end, TripDayKind.Outbound, null, null));
        Assert.Equal(end, AtlasRules.ResolveDayDate(start, end, TripDayKind.Return, null, null));
        Assert.Equal(new DateOnly(2026, 6, 10), AtlasRules.ResolveDayDate(start, end, TripDayKind.Day, null, 1));
        Assert.Equal(new DateOnly(2026, 6, 12), AtlasRules.ResolveDayDate(start, end, TripDayKind.Day, null, 3));
        Assert.Equal(start, AtlasRules.ResolveDayDate(start, end, TripDayKind.Transit, null, null));
        Assert.Null(AtlasRules.ResolveDayDate(null, null, TripDayKind.Day, null, 1));
    }

    [Fact]
    public void Evaluate_AdventCalendarUnlocksPerCountryOnStopDateDuringActiveTrip()
    {
        var tripId = Guid.NewGuid();
        var start = new DateOnly(2026, 6, 14);
        var end = new DateOnly(2026, 6, 20);

        var stops = new[]
        {
            // Day 1 (yesterday): Austria -> unlocked (UnderFoil)
            new AtlasTripStopFact(tripId, "Alps to Sea", start, end, "AT", new DateOnly(2026, 6, 14)),
            // Day 2 (today): Slovenia -> unlocks today (UnderFoil)
            new AtlasTripStopFact(tripId, "Alps to Sea", start, end, "SI", Today),
            // Day 5 (future): Italy -> still Planned with AvailableOn = Day 5
            new AtlasTripStopFact(tripId, "Alps to Sea", start, end, "IT", new DateOnly(2026, 6, 18))
        };

        var result = AtlasRules.Evaluate(stops, NoScratches, Today);

        Assert.Equal(0, result.ScratchedCount);
        Assert.Equal(2, result.UnderFoilCount);
        Assert.Equal(1, result.PlannedCount);

        var at = result.Countries.Single(c => c.Code == "AT");
        Assert.Equal(AtlasCountryState.UnderFoil, at.State);
        Assert.Equal(tripId, at.FirstVisit!.TripId);
        Assert.Null(at.AvailableOn);

        var si = result.Countries.Single(c => c.Code == "SI");
        Assert.Equal(AtlasCountryState.UnderFoil, si.State);
        Assert.Equal(tripId, si.FirstVisit!.TripId);
        Assert.Null(si.AvailableOn);

        var it = result.Countries.Single(c => c.Code == "IT");
        Assert.Equal(AtlasCountryState.Planned, it.State);
        Assert.Null(it.FirstVisit);
        Assert.Equal(new DateOnly(2026, 6, 18), it.AvailableOn);
    }

    [Fact]
    public void Evaluate_FutureTripIsPlannedWithAvailableOnStartOrStopDate()
    {
        var stops = new[]
        {
            new AtlasTripStopFact(Guid.NewGuid(), "Future Alpine", new DateOnly(2026, 6, 20), new DateOnly(2026, 6, 25), "AT", new DateOnly(2026, 6, 22))
        };

        var result = AtlasRules.Evaluate(stops, NoScratches, Today);

        Assert.Equal(0, result.ScratchedCount);
        Assert.Equal(0, result.UnderFoilCount);
        Assert.Equal(1, result.PlannedCount);

        var country = Assert.Single(result.Countries);
        Assert.Equal("AT", country.Code);
        Assert.Equal(AtlasCountryState.Planned, country.State);
        Assert.Null(country.FirstVisit);
        Assert.Equal(new DateOnly(2026, 6, 22), country.AvailableOn);
        Assert.Null(country.Strokes);
    }

    [Fact]
    public void Evaluate_IgnoresUndatedTripsAndBlankCodes()
    {
        var stops = new[]
        {
            new AtlasTripStopFact(Guid.NewGuid(), "Wishlist", null, null, "JP"),
            new AtlasTripStopFact(Guid.NewGuid(), "Blank", new DateOnly(2026, 1, 1), new DateOnly(2026, 1, 5), "   ")
        };

        var scratches = new Dictionary<string, AtlasScratchFact>
        {
            ["JP"] = new("JP", null, DateTimeOffset.UtcNow)
        };

        var result = AtlasRules.Evaluate(stops, scratches, Today);

        Assert.Empty(result.Countries);
        Assert.Equal(0, result.ScratchedCount);
        Assert.Equal(0, result.UnderFoilCount);
        Assert.Equal(0, result.PlannedCount);
    }

    [Fact]
    public void Evaluate_EarnedBeatsPlanned_AndNormalizesAndSortsAlphabetically()
    {
        var pastId = Guid.NewGuid();
        var futureId = Guid.NewGuid();

        var stops = new[]
        {
            new AtlasTripStopFact(futureId, "Future Italy", new DateOnly(2026, 8, 1), new DateOnly(2026, 8, 10), "it"),
            new AtlasTripStopFact(pastId, "Past Italy", new DateOnly(2026, 3, 1), new DateOnly(2026, 3, 5), " IT "),
            new AtlasTripStopFact(futureId, "Future Austria", new DateOnly(2026, 8, 1), new DateOnly(2026, 8, 10), "at")
        };

        var result = AtlasRules.Evaluate(stops, NoScratches, Today);

        Assert.Equal(2, result.Countries.Count);
        Assert.Equal("AT", result.Countries[0].Code);
        Assert.Equal(AtlasCountryState.Planned, result.Countries[0].State);
        Assert.Equal(new DateOnly(2026, 8, 1), result.Countries[0].AvailableOn);

        Assert.Equal("IT", result.Countries[1].Code);
        Assert.Equal(AtlasCountryState.UnderFoil, result.Countries[1].State);
        Assert.Equal(pastId, result.Countries[1].FirstVisit!.TripId);
        Assert.Null(result.Countries[1].AvailableOn);

        Assert.Equal(0, result.ScratchedCount);
        Assert.Equal(1, result.UnderFoilCount);
        Assert.Equal(1, result.PlannedCount);
    }

    [Fact]
    public void Evaluate_EarliestUnlockedVisitWinsFirstVisit_WithDeterministicTieBreakers()
    {
        var smallerId = new Guid("00000000-0000-0000-0000-000000000001");
        var largerId = new Guid("00000000-0000-0000-0000-000000000002");

        // Repeat visit keeps earlier first visit.
        var repeatStops = new[]
        {
            new AtlasTripStopFact(largerId, "Second Visit", new DateOnly(2026, 5, 1), new DateOnly(2026, 5, 5), "FR"),
            new AtlasTripStopFact(smallerId, "First Visit", new DateOnly(2025, 4, 1), new DateOnly(2025, 4, 10), "FR")
        };

        var repeatEval = AtlasRules.Evaluate(repeatStops, NoScratches, Today);
        Assert.Equal("First Visit", Assert.Single(repeatEval.Countries).FirstVisit!.TripTitle);

        // Same start date -> earlier end date wins.
        var endTieStops = new[]
        {
            new AtlasTripStopFact(smallerId, "Longer Trip", new DateOnly(2026, 4, 1), new DateOnly(2026, 4, 10), "DE"),
            new AtlasTripStopFact(largerId, "Shorter Trip", new DateOnly(2026, 4, 1), new DateOnly(2026, 4, 3), "DE")
        };

        var endTieEval = AtlasRules.Evaluate(endTieStops, NoScratches, Today);
        Assert.Equal("Shorter Trip", Assert.Single(endTieEval.Countries).FirstVisit!.TripTitle);

        // Same start and end dates -> smaller TripId wins.
        var idTieStops = new[]
        {
            new AtlasTripStopFact(largerId, "Trip B", new DateOnly(2026, 4, 1), new DateOnly(2026, 4, 3), "ES"),
            new AtlasTripStopFact(smallerId, "Trip A", new DateOnly(2026, 4, 1), new DateOnly(2026, 4, 3), "ES")
        };

        var idTieEval = AtlasRules.Evaluate(idTieStops, NoScratches, Today);
        Assert.Equal(smallerId, Assert.Single(idTieEval.Countries).FirstVisit!.TripId);
    }

    [Fact]
    public void Evaluate_CountryLostWhenTripRemoved_AndRestoredWithSavedScratchWhenRegained()
    {
        var trip1 = new AtlasTripStopFact(Guid.NewGuid(), "First", new DateOnly(2026, 1, 1), new DateOnly(2026, 1, 5), "NO");
        var trip2 = new AtlasTripStopFact(Guid.NewGuid(), "Return", new DateOnly(2026, 2, 1), new DateOnly(2026, 2, 5), "NO");
        var scratches = new Dictionary<string, AtlasScratchFact>
        {
            ["NO"] = new("NO", "[[10,20],[30,40]]", null)
        };

        var beforeLoss = AtlasRules.Evaluate([trip1], scratches, Today);
        var beforeCountry = Assert.Single(beforeLoss.Countries);
        Assert.Equal(AtlasCountryState.UnderFoil, beforeCountry.State);
        Assert.Equal("[[10,20],[30,40]]", beforeCountry.Strokes);

        var whileLost = AtlasRules.Evaluate([], scratches, Today);
        Assert.Empty(whileLost.Countries);

        var afterRegain = AtlasRules.Evaluate([trip2], scratches, Today);
        var regained = Assert.Single(afterRegain.Countries);
        Assert.Equal(AtlasCountryState.UnderFoil, regained.State);
        Assert.Equal("[[10,20],[30,40]]", regained.Strokes);
        Assert.Equal("Return", regained.FirstVisit!.TripTitle);
    }

    [Fact]
    public void Evaluate_OmitsStrokesWhenScratchedOrEmpty_AndPicksEarliestPlannedAvailableOn()
    {
        var stops = new[]
        {
            new AtlasTripStopFact(Guid.NewGuid(), "Done 1", new DateOnly(2026, 1, 1), new DateOnly(2026, 1, 2), "AT"),
            new AtlasTripStopFact(Guid.NewGuid(), "Done 2", new DateOnly(2026, 2, 1), null, "DE"),
            new AtlasTripStopFact(Guid.NewGuid(), "Later Plan", new DateOnly(2026, 9, 10), new DateOnly(2026, 9, 15), "JP", new DateOnly(2026, 9, 12)),
            new AtlasTripStopFact(Guid.NewGuid(), "Earlier Plan", new DateOnly(2026, 7, 1), new DateOnly(2026, 7, 5), "JP", new DateOnly(2026, 7, 3))
        };

        var scratches = new Dictionary<string, AtlasScratchFact>
        {
            ["AT"] = new("AT", "stale-strokes", DateTimeOffset.UtcNow),
            ["DE"] = new("DE", "", null)
        };

        var result = AtlasRules.Evaluate(stops, scratches, Today);

        Assert.Equal(1, result.ScratchedCount);
        Assert.Equal(1, result.UnderFoilCount);
        Assert.Equal(1, result.PlannedCount);

        var at = result.Countries.Single(c => c.Code == "AT");
        Assert.Equal(AtlasCountryState.Scratched, at.State);
        Assert.Null(at.Strokes);

        var de = result.Countries.Single(c => c.Code == "DE");
        Assert.Equal(AtlasCountryState.UnderFoil, de.State);
        Assert.Null(de.Strokes);

        var jp = result.Countries.Single(c => c.Code == "JP");
        Assert.Equal(AtlasCountryState.Planned, jp.State);
        Assert.Equal(new DateOnly(2026, 7, 3), jp.AvailableOn);
    }
}
