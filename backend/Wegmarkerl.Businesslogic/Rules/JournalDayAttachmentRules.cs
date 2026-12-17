using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Businesslogic.Rules;

public sealed record JournalAttachmentRef(
    Guid Id,
    AttachmentOwnerType OwnerType,
    Guid OwnerId,
    DateTimeOffset CreatedAt,
    string? BookingCode = null);

public sealed record JournalLegSource(
    Guid Id,
    TravelMode Mode,
    string? Carrier,
    string? LineOrFlightNumber,
    string? BookingRef,
    TimeOnly? DepartureTime,
    Guid FromStopId,
    Guid ToStopId);

/// <summary>Maps attachments to trip days (a day's own, those of its stops and legs) for the auto-fill facts.</summary>
public static class JournalDayAttachmentRules
{
    /// <summary>Image attachment ids per day, oldest first. Trip-level attachments belong to no day.</summary>
    public static IReadOnlyDictionary<Guid, IReadOnlyList<Guid>> PhotoIdsByDay(
        IEnumerable<JournalAttachmentRef> images,
        IReadOnlySet<Guid> dayIds,
        IReadOnlyDictionary<Guid, Guid> stopDayById,
        IReadOnlyDictionary<Guid, Guid> legDayById) =>
        GroupByDay(images, dayIds, stopDayById, legDayById)
            .ToDictionary(g => g.Key, g => (IReadOnlyList<Guid>)g.Value.Select(a => a.Id).ToList());

    /// <summary>One ticket fact per day that has a ticket attachment. A ticket on a leg carries the leg's details; the others only a booking code.</summary>
    public static IReadOnlyDictionary<Guid, JournalAutoFillTicketFact> TicketsByDay(
        IEnumerable<JournalAttachmentRef> tickets,
        IReadOnlySet<Guid> dayIds,
        IReadOnlyDictionary<Guid, Guid> stopDayById,
        IReadOnlyDictionary<Guid, Guid> legDayById,
        IReadOnlyDictionary<Guid, JournalLegSource> legsById,
        IReadOnlyDictionary<Guid, string> stopTitleById)
    {
        var result = new Dictionary<Guid, JournalAutoFillTicketFact>();
        foreach (var (dayId, attachments) in GroupByDay(tickets, dayIds, stopDayById, legDayById))
        {
            var onLeg = attachments.FirstOrDefault(a => a.OwnerType == AttachmentOwnerType.Leg && legsById.ContainsKey(a.OwnerId));
            result[dayId] = onLeg is not null
                ? FromLeg(legsById[onLeg.OwnerId], onLeg.BookingCode, stopTitleById)
                : new JournalAutoFillTicketFact(BookingRef: attachments.Select(a => a.BookingCode).FirstOrDefault(c => !string.IsNullOrWhiteSpace(c)));
        }

        return result;
    }

    private static JournalAutoFillTicketFact FromLeg(
        JournalLegSource leg,
        string? attachmentBookingCode,
        IReadOnlyDictionary<Guid, string> stopTitleById) =>
        new(
            Mode: leg.Mode switch
            {
                TravelMode.Train => "train",
                TravelMode.Flight => "flight",
                TravelMode.Car => "drive",
                TravelMode.Transit => "bus",
                _ => null
            },
            FromLabel: stopTitleById.GetValueOrDefault(leg.FromStopId),
            ToLabel: stopTitleById.GetValueOrDefault(leg.ToStopId),
            Carrier: leg.Carrier,
            LineNumber: leg.LineOrFlightNumber,
            BookingRef: string.IsNullOrWhiteSpace(leg.BookingRef) ? attachmentBookingCode : leg.BookingRef,
            DepartureTime: leg.DepartureTime);

    private static Dictionary<Guid, List<JournalAttachmentRef>> GroupByDay(
        IEnumerable<JournalAttachmentRef> attachments,
        IReadOnlySet<Guid> dayIds,
        IReadOnlyDictionary<Guid, Guid> stopDayById,
        IReadOnlyDictionary<Guid, Guid> legDayById)
    {
        var byDay = new Dictionary<Guid, List<JournalAttachmentRef>>();
        foreach (var attachment in attachments.OrderBy(a => a.CreatedAt).ThenBy(a => a.Id))
        {
            Guid? dayId = attachment.OwnerType switch
            {
                AttachmentOwnerType.Day => dayIds.Contains(attachment.OwnerId) ? attachment.OwnerId : null,
                AttachmentOwnerType.Stop => stopDayById.TryGetValue(attachment.OwnerId, out var stopDay) ? stopDay : null,
                AttachmentOwnerType.Leg => legDayById.TryGetValue(attachment.OwnerId, out var legDay) ? legDay : null,
                _ => null
            };

            if (dayId.HasValue)
            {
                if (!byDay.TryGetValue(dayId.Value, out var list))
                {
                    byDay[dayId.Value] = list = [];
                }

                list.Add(attachment);
            }
        }

        return byDay;
    }
}
