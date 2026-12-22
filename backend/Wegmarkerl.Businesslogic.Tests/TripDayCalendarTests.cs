using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.Entities.Enums;
using Xunit;

namespace Wegmarkerl.Businesslogic.Tests;

public sealed class TripDayCalendarTests
{
    private static readonly DateOnly Start = new(2026, 5, 1);

    [Fact]
    public void NumbersOnlyPlainDaysInTheGivenOrder()
    {
        TripDayKind[] kinds = [TripDayKind.Outbound, TripDayKind.Day, TripDayKind.Day, TripDayKind.Return];

        var numbered = TripDayCalendar.Number(kinds, k => k, _ => null, Start, Start.AddDays(1)).ToList();

        Assert.Equal([null, 1, 2, null], numbered.Select(d => d.Number));
        Assert.Equal(Start, numbered[1].Date);
    }

    [Fact]
    public void FoldsOutboundIntoFirstAndReturnIntoLast()
    {
        Guid first = Guid.NewGuid(), last = Guid.NewGuid(), own = Guid.NewGuid();

        Assert.Equal(first, TripDayCalendar.Fold(TripDayKind.Outbound, own, [first, last]));
        Assert.Equal(last, TripDayCalendar.Fold(TripDayKind.Return, own, [first, last]));
        Assert.Equal(own, TripDayCalendar.Fold(TripDayKind.Day, own, [first, last]));
        Assert.Equal(own, TripDayCalendar.Fold(TripDayKind.Outbound, own, []));
    }

    [Fact]
    public void CurrentDayIsTodaysDayElseTheLatestStartedOne()
    {
        (int?, DateOnly?)[] days = [(1, Start), (2, Start.AddDays(2)), (3, null)];

        Assert.Equal(2, TripDayCalendar.CurrentDayNumber(days, Start.AddDays(2)));
        Assert.Equal(1, TripDayCalendar.CurrentDayNumber(days, Start.AddDays(1)));
        Assert.Null(TripDayCalendar.CurrentDayNumber(days, Start.AddDays(-1)));
        Assert.Null(TripDayCalendar.CurrentDayNumber([], Start));
    }
}
