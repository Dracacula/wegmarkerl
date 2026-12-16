using Wegmarkerl.Entities;

namespace Wegmarkerl.Businesslogic.Rules;

public static class RippleTimeCalculator
{
    private const int MinMinutesOfDay = 0;
    private const int MinutesPerDay = 24 * 60;
    private const int MaxMinutesOfDay = MinutesPerDay - 1;

    /// <summary>
    /// Shifts StartTime and EndTime on all non-fixed stops strictly following the anchor stop within the same day.
    /// Stops with <see cref="TripStop.IsTimeFixed"/> set to <c>true</c> are skipped.
    /// Never collapses a stop's duration by clamping StartTime and EndTime independently:
    /// if a stop's shifted StartTime falls outside [00:00, 23:59], shifting that stop is skipped;
    /// if StartTime stays in [00:00, 23:59] and EndTime wraps past midnight, EndTime wraps modulo 1440 to preserve duration.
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
            if (stop.IsTimeFixed)
            {
                continue;
            }

            if (stop.StartTime.HasValue)
            {
                var startMinutes = (long)stop.StartTime.Value.Hour * 60 + stop.StartTime.Value.Minute;
                var newStartMinutes = startMinutes + deltaMinutes;
                if (newStartMinutes < MinMinutesOfDay || newStartMinutes >= MinutesPerDay)
                {
                    continue;
                }

                var newStart = new TimeOnly((int)(newStartMinutes / 60), (int)(newStartMinutes % 60));
                TimeOnly? newEnd = stop.EndTime;

                if (stop.EndTime.HasValue)
                {
                    var endMinutes = (long)stop.EndTime.Value.Hour * 60 + stop.EndTime.Value.Minute;
                    var duration = endMinutes >= startMinutes
                        ? endMinutes - startMinutes
                        : (MinutesPerDay - startMinutes) + endMinutes;
                    var newEndTotal = newStartMinutes + duration;
                    if (newEndTotal < MinMinutesOfDay)
                    {
                        continue;
                    }

                    var wrappedEnd = (int)(newEndTotal % MinutesPerDay);
                    newEnd = new TimeOnly(wrappedEnd / 60, wrappedEnd % 60);
                }

                if (newStart != stop.StartTime.Value || newEnd != stop.EndTime)
                {
                    stop.StartTime = newStart;
                    stop.EndTime = newEnd;
                    stop.RowVersion++;
                    modified.Add(stop);
                }
            }
            else if (stop.EndTime.HasValue)
            {
                var endMinutes = (long)stop.EndTime.Value.Hour * 60 + stop.EndTime.Value.Minute;
                var newEndMinutes = endMinutes + deltaMinutes;
                if (newEndMinutes < MinMinutesOfDay || newEndMinutes >= MinutesPerDay)
                {
                    continue;
                }

                var newEnd = new TimeOnly((int)(newEndMinutes / 60), (int)(newEndMinutes % 60));
                if (newEnd != stop.EndTime.Value)
                {
                    stop.EndTime = newEnd;
                    stop.RowVersion++;
                    modified.Add(stop);
                }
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
