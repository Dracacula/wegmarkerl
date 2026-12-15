using Wegmarkerl.Entities;

namespace Wegmarkerl.Businesslogic.Rules;

public static class RippleTimeCalculator
{
    private const int MinMinutesOfDay = 0;
    private const int MaxMinutesOfDay = 23 * 60 + 59;

    /// <summary>
    /// Shifts StartTime and EndTime on all stops strictly following the anchor stop within the same day.
    /// Times are clamped to [00:00, 23:59] to remain valid within the day.
    /// Returns the list of stops that were actually modified.
    /// </summary>
    public static IReadOnlyList<TripStop> ShiftFollowingStops(
        IReadOnlyList<TripStop> orderedDayStops,
        Guid anchorStopId,
        int deltaMinutes)
    {
        if (deltaMinutes == 0)
        {
            return [];
        }

        var anchorIndex = -1;
        for (var i = 0; i < orderedDayStops.Count; i++)
        {
            if (orderedDayStops[i].Id == anchorStopId)
            {
                anchorIndex = i;
                break;
            }
        }

        if (anchorIndex < 0 || anchorIndex >= orderedDayStops.Count - 1)
        {
            return [];
        }

        var modified = new List<TripStop>();
        for (var i = anchorIndex + 1; i < orderedDayStops.Count; i++)
        {
            var stop = orderedDayStops[i];
            var changed = false;

            if (stop.StartTime.HasValue)
            {
                var shifted = ShiftClamped(stop.StartTime.Value, deltaMinutes);
                if (shifted != stop.StartTime.Value)
                {
                    stop.StartTime = shifted;
                    changed = true;
                }
            }

            if (stop.EndTime.HasValue)
            {
                var shifted = ShiftClamped(stop.EndTime.Value, deltaMinutes);
                if (shifted != stop.EndTime.Value)
                {
                    stop.EndTime = shifted;
                    changed = true;
                }
            }

            if (changed)
            {
                stop.RowVersion++;
                modified.Add(stop);
            }
        }

        return modified;
    }

    public static TimeOnly ShiftClamped(TimeOnly time, int deltaMinutes)
    {
        var totalMinutes = (long)time.Hour * 60 + time.Minute + deltaMinutes;
        var clamped = (int)Math.Clamp(totalMinutes, MinMinutesOfDay, MaxMinutesOfDay);
        return new TimeOnly(clamped / 60, clamped % 60);
    }
}
