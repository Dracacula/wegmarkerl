using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Businesslogic.Rules;

public static class JournalDayAttachmentRules
{
    /// <summary>Attachments per trip day: a day's own, those of its stops and those of its legs. Trip-level attachments belong to no day.</summary>
    public static IReadOnlyDictionary<Guid, int> CountByDay(
        IEnumerable<(AttachmentOwnerType OwnerType, Guid OwnerId)> attachments,
        IReadOnlySet<Guid> dayIds,
        IReadOnlyDictionary<Guid, Guid> stopDayById,
        IReadOnlyDictionary<Guid, Guid> legDayById)
    {
        var counts = new Dictionary<Guid, int>();
        foreach (var (ownerType, ownerId) in attachments)
        {
            Guid? dayId = ownerType switch
            {
                AttachmentOwnerType.Day => dayIds.Contains(ownerId) ? ownerId : null,
                AttachmentOwnerType.Stop => stopDayById.TryGetValue(ownerId, out var stopDay) ? stopDay : null,
                AttachmentOwnerType.Leg => legDayById.TryGetValue(ownerId, out var legDay) ? legDay : null,
                _ => null
            };

            if (dayId.HasValue)
            {
                counts[dayId.Value] = counts.GetValueOrDefault(dayId.Value) + 1;
            }
        }

        return counts;
    }
}
