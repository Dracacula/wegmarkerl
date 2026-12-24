using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Xunit;

namespace Wegmarkerl.Businesslogic.Tests;

public sealed class DayWeatherCaptureRulesTests
{
    private static readonly DateOnly Today = new(2026, 7, 2);
    private static readonly DateTimeOffset Now = new(2026, 7, 2, 12, 0, 0, TimeSpan.Zero);
    private static readonly TimeSpan Interval = TimeSpan.FromHours(3);

    private static TripDayWeather Stored(DateOnly date, DateTimeOffset? capturedAt = null) => new()
    {
        TripDayId = Guid.NewGuid(),
        Date = date,
        Condition = WeatherCondition.Clear,
        TempMinC = 8,
        TempMaxC = 18,
        CapturedAt = capturedAt ?? Now.AddHours(-1)
    };

    [Fact]
    public void ShouldStore_Today_AlwaysLatestWins()
    {
        Assert.True(DayWeatherCaptureRules.ShouldStore(Today, Today, null));
        Assert.True(DayWeatherCaptureRules.ShouldStore(Today, Today, Stored(Today)));
    }

    [Fact]
    public void ShouldStore_PastDay_OnlyWhenMissing()
    {
        var yesterday = Today.AddDays(-1);

        Assert.True(DayWeatherCaptureRules.ShouldStore(yesterday, Today, null));
        Assert.False(DayWeatherCaptureRules.ShouldStore(yesterday, Today, Stored(yesterday)));
    }

    [Fact]
    public void ShouldStore_PastDay_TreatsASnapshotOfAnotherDateAsMissing()
    {
        var yesterday = Today.AddDays(-1);

        Assert.True(DayWeatherCaptureRules.ShouldStore(yesterday, Today, Stored(yesterday.AddDays(-5))));
    }

    [Fact]
    public void ShouldStore_FutureOrUndated_Never()
    {
        Assert.False(DayWeatherCaptureRules.ShouldStore(Today.AddDays(1), Today, null));
        Assert.False(DayWeatherCaptureRules.ShouldStore(Today.AddDays(30), Today, Stored(Today.AddDays(30))));
        Assert.False(DayWeatherCaptureRules.ShouldStore(null, Today, null));
    }

    [Fact]
    public void IsDueForCapture_WhenMissingStaleOrOfAnotherDate_ButNotWhenFresh()
    {
        Assert.True(DayWeatherCaptureRules.IsDueForCapture(null, Today, Now, Interval));
        Assert.True(DayWeatherCaptureRules.IsDueForCapture(Stored(Today, Now - Interval), Today, Now, Interval));
        Assert.True(DayWeatherCaptureRules.IsDueForCapture(Stored(Today.AddDays(-1), Now.AddMinutes(-5)), Today, Now, Interval));
        Assert.False(DayWeatherCaptureRules.IsDueForCapture(Stored(Today, Now.AddMinutes(-179)), Today, Now, Interval));
    }

    [Fact]
    public void Apply_CopiesTheSummary_AndKeepsTheLocationLabelWithinTheLimit()
    {
        var summary = new DayWeatherSummaryDto(
            WeatherCondition.Rain, 9.5, 14.25, 80, 22.0, new string('x', 200) + "\0", []);
        var target = new TripDayWeather { TripDayId = Guid.NewGuid() };

        DayWeatherCaptureRules.Apply(target, Today, summary, Now);

        Assert.Equal(Today, target.Date);
        Assert.Equal(WeatherCondition.Rain, target.Condition);
        Assert.Equal(9.5, target.TempMinC);
        Assert.Equal(14.25, target.TempMaxC);
        Assert.Equal(80, target.PrecipitationProbability);
        Assert.Equal(22.0, target.WindSpeedKmh);
        Assert.Equal(60, target.LocationLabel!.Length);
        Assert.DoesNotContain('\0', target.LocationLabel);
        Assert.Equal(Now, target.CapturedAt);
    }

    [Fact]
    public void Apply_BlankLabelBecomesNull()
    {
        var summary = new DayWeatherSummaryDto(WeatherCondition.Clear, 1, 2, null, null, "  ", []);
        var target = new TripDayWeather();

        DayWeatherCaptureRules.Apply(target, Today, summary, Now);

        Assert.Null(target.LocationLabel);
    }
}
