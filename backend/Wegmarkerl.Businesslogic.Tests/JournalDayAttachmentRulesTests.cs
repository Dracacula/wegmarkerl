using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.Entities.Enums;
using Xunit;

namespace Wegmarkerl.Businesslogic.Tests;

public sealed class JournalDayAttachmentRulesTests
{
    private static readonly DateTimeOffset T0 = new(2026, 6, 1, 8, 0, 0, TimeSpan.Zero);

    private readonly Guid _day1 = Guid.NewGuid();
    private readonly Guid _day2 = Guid.NewGuid();
    private readonly Guid _stop = Guid.NewGuid();
    private readonly Guid _stop2 = Guid.NewGuid();
    private readonly Guid _leg = Guid.NewGuid();

    private IReadOnlySet<Guid> Days => new HashSet<Guid> { _day1, _day2 };
    private IReadOnlyDictionary<Guid, Guid> StopDay => new Dictionary<Guid, Guid> { [_stop] = _day1, [_stop2] = _day1 };
    private IReadOnlyDictionary<Guid, Guid> LegDay => new Dictionary<Guid, Guid> { [_leg] = _day1 };

    [Fact]
    public void PhotoIdsByDay_CollectsDayStopAndLegPhotosOldestFirst_AndIgnoresTripLevelOnes()
    {
        var late = new JournalAttachmentRef(Guid.NewGuid(), AttachmentOwnerType.Day, _day1, T0.AddHours(3));
        var early = new JournalAttachmentRef(Guid.NewGuid(), AttachmentOwnerType.Stop, _stop, T0);
        var onLeg = new JournalAttachmentRef(Guid.NewGuid(), AttachmentOwnerType.Leg, _leg, T0.AddHours(1));
        var tripLevel = new JournalAttachmentRef(Guid.NewGuid(), AttachmentOwnerType.Trip, Guid.NewGuid(), T0);
        var foreign = new JournalAttachmentRef(Guid.NewGuid(), AttachmentOwnerType.Day, Guid.NewGuid(), T0);

        var byDay = JournalDayAttachmentRules.PhotoIdsByDay([late, tripLevel, onLeg, foreign, early], Days, StopDay, LegDay);

        Assert.Equal([early.Id, onLeg.Id, late.Id], byDay[_day1]);
        Assert.Single(byDay);
    }

    [Fact]
    public void TicketsByDay_PrefersTheLegTicketAndCarriesItsDetails()
    {
        var legTicket = new JournalAttachmentRef(Guid.NewGuid(), AttachmentOwnerType.Leg, _leg, T0.AddHours(2), "LEG-CODE");
        var dayTicket = new JournalAttachmentRef(Guid.NewGuid(), AttachmentOwnerType.Day, _day1, T0, "DAY-CODE");
        var leg = new JournalLegSource(_leg, TravelMode.Train, "OeBB", "RJ 563", null, new TimeOnly(9, 5), _stop, _stop2);

        var tickets = JournalDayAttachmentRules.TicketsByDay(
            [dayTicket, legTicket],
            Days,
            StopDay,
            LegDay,
            new Dictionary<Guid, JournalLegSource> { [_leg] = leg },
            new Dictionary<Guid, string> { [_stop] = "Wien", [_stop2] = "Salzburg" });

        var ticket = Assert.Single(tickets).Value;
        Assert.Equal(new JournalAutoFillTicketFact("train", "Wien", "Salzburg", "OeBB", "RJ 563", "LEG-CODE", new TimeOnly(9, 5)), ticket);
    }

    [Fact]
    public void TicketsByDay_DayLevelTicketKeepsOnlyItsBookingCode_AndWalkingLegsHaveNoMode()
    {
        var dayTicket = new JournalAttachmentRef(Guid.NewGuid(), AttachmentOwnerType.Day, _day2, T0, "DAY-CODE");
        var walkTicket = new JournalAttachmentRef(Guid.NewGuid(), AttachmentOwnerType.Leg, _leg, T0);
        var walk = new JournalLegSource(_leg, TravelMode.Walk, null, null, "REF", null, _stop, _stop2);

        var tickets = JournalDayAttachmentRules.TicketsByDay(
            [dayTicket, walkTicket],
            Days,
            StopDay,
            LegDay,
            new Dictionary<Guid, JournalLegSource> { [_leg] = walk },
            new Dictionary<Guid, string>());

        Assert.Equal(new JournalAutoFillTicketFact(BookingRef: "DAY-CODE"), tickets[_day2]);
        Assert.Null(tickets[_day1].Mode);
        Assert.Equal("REF", tickets[_day1].BookingRef);
    }
}
