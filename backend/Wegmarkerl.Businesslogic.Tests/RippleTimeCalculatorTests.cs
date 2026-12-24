using Wegmarkerl.Entities;
using Wegmarkerl.Businesslogic.Rules;
using Xunit;

namespace Wegmarkerl.Businesslogic.Tests;

public sealed class RippleTimeCalculatorTests
{
    [Fact]
    public void ShiftFollowingStops_ShiftsOnlyStopsAfterAnchor_AndSkipsPastMidnightWithoutCollapsingDuration()
    {
        var s1 = new TripStop { Id = Guid.NewGuid(), SortOrder = 0, StartTime = new TimeOnly(8, 0), EndTime = new TimeOnly(9, 0) };
        var s2 = new TripStop { Id = Guid.NewGuid(), SortOrder = 1, StartTime = new TimeOnly(9, 30), EndTime = new TimeOnly(11, 0) };
        var s3 = new TripStop { Id = Guid.NewGuid(), SortOrder = 2, StartTime = new TimeOnly(12, 0), EndTime = null };
        var s4 = new TripStop { Id = Guid.NewGuid(), SortOrder = 3, StartTime = new TimeOnly(23, 30), EndTime = new TimeOnly(23, 50), RowVersion = 2 };

        var modified = RippleTimeCalculator.ShiftFollowingStops([s1, s2, s3, s4], s2.Id, deltaMinutes: 45);

        Assert.Equal(new TimeOnly(8, 0), s1.StartTime);
        Assert.Equal(new TimeOnly(9, 30), s2.StartTime);

        // s4 would start at 00:15 next day (>= 1440), so it must be skipped rather than collapsed to 23:59-23:59.
        Assert.Single(modified);
        Assert.Equal(s3.Id, modified[0].Id);
        Assert.Equal(new TimeOnly(12, 45), s3.StartTime);
        Assert.Null(s3.EndTime);

        Assert.Equal(new TimeOnly(23, 30), s4.StartTime);
        Assert.Equal(new TimeOnly(23, 50), s4.EndTime);
        Assert.Equal(2, s4.RowVersion);
    }

    [Fact]
    public void ShiftFollowingStops_WrapsEndTimeModulo1440_WhenStartStaysInDayAndEndCrossesMidnight()
    {
        var anchor = new TripStop { Id = Guid.NewGuid(), SortOrder = 0, StartTime = new TimeOnly(22, 0) };
        var lateDinner = new TripStop { Id = Guid.NewGuid(), SortOrder = 1, StartTime = new TimeOnly(23, 20), EndTime = new TimeOnly(23, 50), RowVersion = 1 };

        var modified = RippleTimeCalculator.ShiftFollowingStops([anchor, lateDinner], anchor.Id, deltaMinutes: 30);

        Assert.Single(modified);
        Assert.Equal(new TimeOnly(23, 50), lateDinner.StartTime);
        Assert.Equal(new TimeOnly(0, 20), lateDinner.EndTime);
        Assert.Equal(2, lateDinner.RowVersion);
    }

    [Fact]
    public void ShiftFollowingStops_NegativeDelta_SkipsStopThatWouldDropBelowMidnight()
    {
        var anchor = new TripStop { Id = Guid.NewGuid(), SortOrder = 0, StartTime = new TimeOnly(0, 10), RowVersion = 7 };
        var tooEarly = new TripStop { Id = Guid.NewGuid(), SortOrder = 1, StartTime = new TimeOnly(0, 20), EndTime = new TimeOnly(1, 0), RowVersion = 3 };
        var later = new TripStop { Id = Guid.NewGuid(), SortOrder = 2, StartTime = new TimeOnly(1, 0), EndTime = new TimeOnly(2, 0), RowVersion = 4 };

        var modified = RippleTimeCalculator.ShiftFollowingStops([anchor, tooEarly, later], anchor.Id, deltaMinutes: -30);

        Assert.Single(modified);
        Assert.Equal(later.Id, modified[0].Id);
        Assert.Equal(7, anchor.RowVersion);

        Assert.Equal(new TimeOnly(0, 20), tooEarly.StartTime);
        Assert.Equal(new TimeOnly(1, 0), tooEarly.EndTime);
        Assert.Equal(3, tooEarly.RowVersion);

        Assert.Equal(new TimeOnly(0, 30), later.StartTime);
        Assert.Equal(new TimeOnly(1, 30), later.EndTime);
        Assert.Equal(5, later.RowVersion);
    }

    [Fact]
    public void ShiftFollowingStops_SkipsFixedTimeStops_WhileShiftingFlexibleStopsAroundThem()
    {
        var anchor = new TripStop { Id = Guid.NewGuid(), SortOrder = 0, StartTime = new TimeOnly(9, 0), EndTime = new TimeOnly(10, 0) };
        var flexible1 = new TripStop { Id = Guid.NewGuid(), SortOrder = 1, StartTime = new TimeOnly(10, 30), EndTime = new TimeOnly(11, 30), RowVersion = 1 };
        var fixedStop = new TripStop { Id = Guid.NewGuid(), SortOrder = 2, StartTime = new TimeOnly(12, 0), EndTime = new TimeOnly(13, 0), IsTimeFixed = true, RowVersion = 5 };
        var flexible2 = new TripStop { Id = Guid.NewGuid(), SortOrder = 3, StartTime = new TimeOnly(13, 30), EndTime = new TimeOnly(14, 30), RowVersion = 2 };

        var modified = RippleTimeCalculator.ShiftFollowingStops([anchor, flexible1, fixedStop, flexible2], anchor.Id, deltaMinutes: 30);

        Assert.Equal(2, modified.Count);
        Assert.DoesNotContain(modified, s => s.Id == fixedStop.Id);

        Assert.Equal(new TimeOnly(11, 0), flexible1.StartTime);
        Assert.Equal(new TimeOnly(12, 0), flexible1.EndTime);
        Assert.Equal(2, flexible1.RowVersion);

        Assert.Equal(new TimeOnly(12, 0), fixedStop.StartTime);
        Assert.Equal(new TimeOnly(13, 0), fixedStop.EndTime);
        Assert.Equal(5, fixedStop.RowVersion);

        Assert.Equal(new TimeOnly(14, 0), flexible2.StartTime);
        Assert.Equal(new TimeOnly(15, 0), flexible2.EndTime);
        Assert.Equal(3, flexible2.RowVersion);
    }

    [Fact]
    public void ShiftFollowingStops_PreservesOvernightStopDuration_WhenStartRemainsInDay()
    {
        var anchor = new TripStop { Id = Guid.NewGuid(), SortOrder = 0, StartTime = new TimeOnly(21, 0) };
        var overnight = new TripStop { Id = Guid.NewGuid(), SortOrder = 1, StartTime = new TimeOnly(23, 0), EndTime = new TimeOnly(1, 0), RowVersion = 1 };

        var modified = RippleTimeCalculator.ShiftFollowingStops([anchor, overnight], anchor.Id, deltaMinutes: 30);

        Assert.Single(modified);
        Assert.Equal(new TimeOnly(23, 30), overnight.StartTime);
        Assert.Equal(new TimeOnly(1, 30), overnight.EndTime);
        Assert.Equal(2, overnight.RowVersion);
    }
}
