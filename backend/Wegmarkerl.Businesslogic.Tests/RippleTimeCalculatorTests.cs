using Wegmarkerl.Entities;
using Wegmarkerl.Businesslogic.Rules;
using Xunit;

namespace Wegmarkerl.Businesslogic.Tests;

public sealed class RippleTimeCalculatorTests
{
    [Fact]
    public void ShiftFollowingStops_ShiftsOnlyStopsAfterAnchor_AndClampsBounds()
    {
        var s1 = new TripStop { Id = Guid.NewGuid(), SortOrder = 0, StartTime = new TimeOnly(8, 0), EndTime = new TimeOnly(9, 0) };
        var s2 = new TripStop { Id = Guid.NewGuid(), SortOrder = 1, StartTime = new TimeOnly(9, 30), EndTime = new TimeOnly(11, 0) };
        var s3 = new TripStop { Id = Guid.NewGuid(), SortOrder = 2, StartTime = new TimeOnly(12, 0), EndTime = null };
        var s4 = new TripStop { Id = Guid.NewGuid(), SortOrder = 3, StartTime = new TimeOnly(23, 30), EndTime = new TimeOnly(23, 50) };

        var modified = RippleTimeCalculator.ShiftFollowingStops([s1, s2, s3, s4], s2.Id, deltaMinutes: 45);

        Assert.Equal(new TimeOnly(8, 0), s1.StartTime);
        Assert.Equal(new TimeOnly(9, 30), s2.StartTime);

        Assert.Equal(2, modified.Count);
        Assert.Equal(new TimeOnly(12, 45), s3.StartTime);
        Assert.Null(s3.EndTime);

        Assert.Equal(new TimeOnly(23, 59), s4.StartTime);
        Assert.Equal(new TimeOnly(23, 59), s4.EndTime);
    }

    [Fact]
    public void ShiftFollowingStops_NegativeDelta_ClampsAtMidnight()
    {
        var anchor = new TripStop { Id = Guid.NewGuid(), SortOrder = 0, StartTime = new TimeOnly(0, 10) };
        var next = new TripStop { Id = Guid.NewGuid(), SortOrder = 1, StartTime = new TimeOnly(0, 20), EndTime = new TimeOnly(1, 0) };

        var modified = RippleTimeCalculator.ShiftFollowingStops([anchor, next], anchor.Id, deltaMinutes: -30);

        Assert.Single(modified);
        Assert.Equal(new TimeOnly(0, 0), next.StartTime);
        Assert.Equal(new TimeOnly(0, 30), next.EndTime);
    }
}
