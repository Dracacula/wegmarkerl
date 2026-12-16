using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Entities.Helpers;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.Enums;
using Wegmarkerl.Businesslogic.Rules;
using Xunit;

namespace Wegmarkerl.Businesslogic.Tests;

public sealed class RouteGeometryAndRulesTests
{
    [Fact]
    public void IsFromProvider_ValidMatchWrongProviderAndCaseSensitivity()
    {
        var tagged = RouteGeometry.TagProvider("""{"type":"LineString","coordinates":[[16.37,48.20],[16.38,48.21]]}""", "google");

        Assert.True(RouteGeometry.IsFromProvider(tagged, "google"));
        Assert.False(RouteGeometry.IsFromProvider(tagged, "osrm"));
        Assert.False(RouteGeometry.IsFromProvider(tagged, "Google"));
        Assert.False(RouteGeometry.IsFromProvider(tagged, "GOOGLE"));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("[1,2,3]")]                                               // Kills G1: non-object JSON
    [InlineData("\"Feature\"")]                                           // Kills G1: JSON string
    [InlineData("123")]                                                   // Kills G1: JSON number
    [InlineData("{not valid json")]                                       // Kills G5: malformed JSON
    [InlineData("""{"type":"LineString","properties":{"provider":"google"}}""")] // Kills G2: type != "Feature"
    [InlineData("""{"type":"Feature","properties":null}""")]              // Kills G3: non-object properties
    [InlineData("""{"type":"Feature","properties":["google"]}""")]        // Kills G3: array properties
    [InlineData("""{"type":"Feature","properties":"google"}""")]          // Kills G3: string properties
    [InlineData("""{"type":123,"properties":{"provider":"google"}}""")]   // FUZ-01: non-string type
    [InlineData("""{"type":"Feature","properties":{"provider":42}}""")]   // FUZ-01: non-string provider
    [InlineData("""{"type":"Feature","properties":{"provider":null}}""")] // FUZ-01: null provider
    [InlineData("""{"type":"Feature","properties":{"provider":true}}""")] // FUZ-01: bool provider
    public void IsFromProvider_InvalidOrMalformedInputs_ReturnFalseWithoutThrowing(string? geoJson)
    {
        Assert.False(RouteGeometry.IsFromProvider(geoJson, "google"));
    }

    [Fact]
    public void ShiftFollowingStops_IncrementsRowVersionOnModifiedStopsOnly()
    {
        var anchor = new TripStop { Id = Guid.NewGuid(), SortOrder = 0, StartTime = new TimeOnly(9, 0), RowVersion = 3 };
        var next = new TripStop { Id = Guid.NewGuid(), SortOrder = 1, StartTime = new TimeOnly(10, 0), EndTime = new TimeOnly(11, 0), RowVersion = 5 };

        var modified = RippleTimeCalculator.ShiftFollowingStops([anchor, next], anchor.Id, deltaMinutes: 30);

        Assert.Single(modified);
        Assert.Equal(3, anchor.RowVersion);
        Assert.Equal(6, next.RowVersion);
    }

    [Fact]
    public void ShiftFollowingStops_AlreadyClampedStop_NotMarkedModifiedAndRowVersionUnchanged()
    {
        var anchor = new TripStop { Id = Guid.NewGuid(), SortOrder = 0, StartTime = new TimeOnly(22, 0), RowVersion = 1 };
        var clampedEnd = new TripStop { Id = Guid.NewGuid(), SortOrder = 1, StartTime = new TimeOnly(23, 59), EndTime = new TimeOnly(23, 59), RowVersion = 7 };

        var modifiedPos = RippleTimeCalculator.ShiftFollowingStops([anchor, clampedEnd], anchor.Id, deltaMinutes: 10);

        Assert.Empty(modifiedPos);
        Assert.Equal(new TimeOnly(23, 59), clampedEnd.StartTime);
        Assert.Equal(new TimeOnly(23, 59), clampedEnd.EndTime);
        Assert.Equal(7, clampedEnd.RowVersion);

        var clampedStart = new TripStop { Id = Guid.NewGuid(), SortOrder = 1, StartTime = new TimeOnly(0, 0), EndTime = null, RowVersion = 4 };
        var modifiedNeg = RippleTimeCalculator.ShiftFollowingStops([anchor, clampedStart], anchor.Id, deltaMinutes: -10);

        Assert.Empty(modifiedNeg);
        Assert.Equal(new TimeOnly(0, 0), clampedStart.StartTime);
        Assert.Equal(4, clampedStart.RowVersion);
    }

    [Fact]
    public void ShiftFollowingStops_ExtremeDeltas_SkipWithoutOverflowOrDurationCollapse()
    {
        var anchor = new TripStop { Id = Guid.NewGuid(), SortOrder = 0, StartTime = new TimeOnly(12, 0) };
        var sMax = new TripStop { Id = Guid.NewGuid(), SortOrder = 1, StartTime = new TimeOnly(12, 0), EndTime = new TimeOnly(13, 0), RowVersion = 2 };
        var sMin = new TripStop { Id = Guid.NewGuid(), SortOrder = 1, StartTime = new TimeOnly(12, 0), EndTime = new TimeOnly(13, 0), RowVersion = 3 };

        var modMax = RippleTimeCalculator.ShiftFollowingStops([anchor, sMax], anchor.Id, int.MaxValue);
        Assert.Empty(modMax);
        Assert.Equal(new TimeOnly(12, 0), sMax.StartTime);
        Assert.Equal(new TimeOnly(13, 0), sMax.EndTime);
        Assert.Equal(2, sMax.RowVersion);

        var modMin = RippleTimeCalculator.ShiftFollowingStops([anchor, sMin], anchor.Id, int.MinValue);
        Assert.Empty(modMin);
        Assert.Equal(new TimeOnly(12, 0), sMin.StartTime);
        Assert.Equal(new TimeOnly(13, 0), sMin.EndTime);
        Assert.Equal(3, sMin.RowVersion);
    }

    [Fact]
    public void ComputeLegDiff_DuplicateExistingLegsForSamePair_RetainsOneAndRemovesDuplicateWithoutThrowing()
    {
        var dayId = Guid.NewGuid();
        var s1 = new TripStop { Id = Guid.NewGuid(), TripDayId = dayId, SortOrder = 0, Title = "A" };
        var s2 = new TripStop { Id = Guid.NewGuid(), TripDayId = dayId, SortOrder = 1, Title = "B" };

        var legA = new TravelLeg { Id = Guid.NewGuid(), TripDayId = dayId, FromStopId = s1.Id, ToStopId = s2.Id, Mode = TravelMode.Walk };
        var legB = new TravelLeg { Id = Guid.NewGuid(), TripDayId = dayId, FromStopId = s1.Id, ToStopId = s2.Id, Mode = TravelMode.Walk };

        var diff = StopOrderingRules.ComputeLegDiff([s1, s2], [legA, legB]);

        Assert.Single(diff.RetainedLegs, l => l.Id == legA.Id);
        Assert.Single(diff.LegsToRemove, l => l.Id == legB.Id);
        Assert.Empty(diff.PairsToCreate);
    }
}
