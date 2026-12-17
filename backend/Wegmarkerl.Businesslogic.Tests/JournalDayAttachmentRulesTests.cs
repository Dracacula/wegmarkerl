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
        var legTicket = new JournalAttachmentRef(Guid.NewGuid(), AttachmentOwnerType.Leg, _leg, T0.AddHours(2));
        var dayTicket = new JournalAttachmentRef(Guid.NewGuid(), AttachmentOwnerType.Day, _day1, T0);
        var leg = new JournalLegSource(_leg, TravelMode.Train, "OeBB", "RJ 563", new TimeOnly(9, 5), _stop, _stop2);

        var tickets = JournalDayAttachmentRules.TicketsByDay(
            [dayTicket, legTicket],
            Days,
            StopDay,
            LegDay,
            new Dictionary<Guid, JournalLegSource> { [_leg] = leg },
            new Dictionary<Guid, string> { [_stop] = "Wien", [_stop2] = "Salzburg" });

        var ticket = Assert.Single(tickets).Value;
        Assert.Equal(new JournalAutoFillTicketFact("train", "Wien", "Salzburg", "OeBB", "RJ 563", new TimeOnly(9, 5)), ticket);
    }

    [Fact]
    public void TicketsByDay_DayLevelTicketIsAnEmptyFact_AndWalkingLegsHaveNoMode()
    {
        var dayTicket = new JournalAttachmentRef(Guid.NewGuid(), AttachmentOwnerType.Day, _day2, T0);
        var walkTicket = new JournalAttachmentRef(Guid.NewGuid(), AttachmentOwnerType.Leg, _leg, T0);
        var walk = new JournalLegSource(_leg, TravelMode.Walk, null, null, null, _stop, _stop2);

        var tickets = JournalDayAttachmentRules.TicketsByDay(
            [dayTicket, walkTicket],
            Days,
            StopDay,
            LegDay,
            new Dictionary<Guid, JournalLegSource> { [_leg] = walk },
            new Dictionary<Guid, string>());

        Assert.Equal(new JournalAutoFillTicketFact(), tickets[_day2]);
        Assert.Null(tickets[_day1].Mode);
    }

    [Fact]
    public void AutoTicket_NeverCarriesABookingRef_FromALegOrAStandaloneAttachment()
    {
        var legTicket = new JournalAttachmentRef(Guid.NewGuid(), AttachmentOwnerType.Leg, _leg, T0);
        var dayTicket = new JournalAttachmentRef(Guid.NewGuid(), AttachmentOwnerType.Day, _day2, T0);
        var leg = new JournalLegSource(_leg, TravelMode.Train, "OeBB", "RJ 563", new TimeOnly(9, 5), _stop, _stop2);
        var tickets = JournalDayAttachmentRules.TicketsByDay(
            [legTicket, dayTicket],
            Days,
            StopDay,
            LegDay,
            new Dictionary<Guid, JournalLegSource> { [_leg] = leg },
            new Dictionary<Guid, string> { [_stop] = "Wien", [_stop2] = "Salzburg" });

        var date = new DateOnly(2026, 6, 1);
        JournalAutoFillDayFact Fact(Guid id, int order) =>
            new(id, TripDayKind.Day, date.AddDays(order), order, order, false, [], tickets[id], false);
        var ctx = new JournalAutoFillContext(
            Guid.NewGuid(), date, date.AddDays(2), date.AddDays(10), [Fact(_day1, 1), Fact(_day2, 2)], []);

        var doc = JournalAutoFillRules.EnsureAutoFilled(null, ctx).Document;

        var ticketElements = doc.Pages.SelectMany(p => p.Elements).Where(e => e.Type == "ticket").ToList();
        Assert.Equal(2, ticketElements.Count);
        Assert.All(ticketElements, e => Assert.Null(e.BookingRef));
        Assert.Contains("RJ 563", JournalDocumentJson.Serialize(doc));
    }

    [Theory]
    [InlineData(typeof(JournalAutoFillTicketFact))]
    [InlineData(typeof(JournalLegSource))]
    [InlineData(typeof(JournalAttachmentRef))]
    public void AutoFillInputs_CarryNoBookingData(Type inputType)
    {
        Assert.DoesNotContain(
            inputType.GetProperties(),
            p => p.Name.Contains("Booking", StringComparison.OrdinalIgnoreCase));
    }
}
