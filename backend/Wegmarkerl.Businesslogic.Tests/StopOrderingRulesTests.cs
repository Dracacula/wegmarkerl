using Wegmarkerl.Entities;
using Wegmarkerl.Entities.Enums;
using Wegmarkerl.Businesslogic.Rules;
using Xunit;

namespace Wegmarkerl.Businesslogic.Tests;

public sealed class StopOrderingRulesTests
{
    [Fact]
    public void ReorderWithinDay_InvalidatesOnlyBrokenLegs_AndPreservesUntouchedManualLeg()
    {
        var dayId = Guid.NewGuid();
        var s1 = new TripStop { Id = Guid.NewGuid(), TripDayId = dayId, SortOrder = 0, Title = "A" };
        var s2 = new TripStop { Id = Guid.NewGuid(), TripDayId = dayId, SortOrder = 1, Title = "B" };
        var s3 = new TripStop { Id = Guid.NewGuid(), TripDayId = dayId, SortOrder = 2, Title = "C" };
        var s4 = new TripStop { Id = Guid.NewGuid(), TripDayId = dayId, SortOrder = 3, Title = "D" };

        var leg12 = new TravelLeg { Id = Guid.NewGuid(), TripDayId = dayId, FromStopId = s1.Id, ToStopId = s2.Id, Mode = TravelMode.Walk };
        var leg23 = new TravelLeg { Id = Guid.NewGuid(), TripDayId = dayId, FromStopId = s2.Id, ToStopId = s3.Id, Mode = TravelMode.Train, IsManualOverride = true, DurationMinutes = 42 };
        var leg34 = new TravelLeg { Id = Guid.NewGuid(), TripDayId = dayId, FromStopId = s3.Id, ToStopId = s4.Id, Mode = TravelMode.Walk };

        var stops = new List<TripStop> { s1, s2, s3, s4 };

        // [A, B, C, D] -> [B, C, D, A]: B->C (manual) and C->D stay; A->B removed, D->A created.
        StopOrderingRules.MoveStop(s1, stops, stops, dayId, targetIndex: 3);

        Assert.Equal([s2.Id, s3.Id, s4.Id, s1.Id], stops.Select(s => s.Id).ToArray());
        Assert.Equal([0, 1, 2, 3], stops.Select(s => s.SortOrder).ToArray());

        var diff = StopOrderingRules.ComputeLegDiff(stops, [leg12, leg23, leg34]);

        Assert.Single(diff.LegsToRemove, l => l.Id == leg12.Id);
        Assert.Equal(2, diff.RetainedLegs.Count);
        Assert.Contains(diff.RetainedLegs, l => l.Id == leg23.Id && l.IsManualOverride && l.DurationMinutes == 42);
        Assert.Contains(diff.RetainedLegs, l => l.Id == leg34.Id);
        Assert.Single(diff.PairsToCreate, p => p.FromStopId == s4.Id && p.ToStopId == s1.Id);
    }

    [Fact]
    public void MoveStopAcrossDays_RebalancesBothDaysAndComputesLegDiffs()
    {
        var day1 = Guid.NewGuid();
        var day2 = Guid.NewGuid();
        var s1 = new TripStop { Id = Guid.NewGuid(), TripDayId = day1, SortOrder = 0, Title = "D1-A" };
        var s2 = new TripStop { Id = Guid.NewGuid(), TripDayId = day1, SortOrder = 1, Title = "D1-B" };
        var s3 = new TripStop { Id = Guid.NewGuid(), TripDayId = day2, SortOrder = 0, Title = "D2-A" };

        var day1Stops = new List<TripStop> { s1, s2 };
        var day2Stops = new List<TripStop> { s3 };
        var leg12 = new TravelLeg { Id = Guid.NewGuid(), TripDayId = day1, FromStopId = s1.Id, ToStopId = s2.Id };

        StopOrderingRules.MoveStop(s2, day1Stops, day2Stops, day2, targetIndex: 0);

        Assert.Single(day1Stops);
        Assert.Equal(0, day1Stops[0].SortOrder);
        Assert.Equal([s2.Id, s3.Id], day2Stops.Select(s => s.Id).ToArray());
        Assert.Equal(day2, s2.TripDayId);
        Assert.Equal([0, 1], day2Stops.Select(s => s.SortOrder).ToArray());

        var diff1 = StopOrderingRules.ComputeLegDiff(day1Stops, [leg12]);
        Assert.Single(diff1.LegsToRemove, l => l.Id == leg12.Id);
        Assert.Empty(diff1.PairsToCreate);

        var diff2 = StopOrderingRules.ComputeLegDiff(day2Stops, []);
        Assert.Single(diff2.PairsToCreate, p => p.FromStopId == s2.Id && p.ToStopId == s3.Id);
    }
}
