using Wegmarkerl.Entities;
using Wegmarkerl.Entities.DTOs;

namespace Wegmarkerl.Businesslogic.Rules;

/// <summary>When a trip day's weather is worth keeping and how a fetched summary becomes the stored snapshot.</summary>
public static class DayWeatherCaptureRules
{
    /// <summary>
    /// Today's snapshot is overwritten by every capture; a past day keeps the first one it got. A forecast for a future
    /// day is never kept, and a day without a date has no weather to keep.
    /// </summary>
    public static bool ShouldStore(DateOnly? dayDate, DateOnly today, TripDayWeather? existing)
    {
        if (dayDate is not { } date || date > today)
        {
            return false;
        }

        return date == today || !Covers(existing, date);
    }

    /// <summary>A day dated today whose snapshot is missing, belongs to another date or is older than the interval.</summary>
    public static bool IsDueForCapture(TripDayWeather? existing, DateOnly today, DateTimeOffset now, TimeSpan interval) =>
        !Covers(existing, today) || now - existing!.CapturedAt >= interval;

    public static void Apply(TripDayWeather target, DateOnly date, DayWeatherSummaryDto summary, DateTimeOffset capturedAt)
    {
        target.Date = date;
        target.Condition = summary.Condition;
        target.TempMinC = summary.TempMinC;
        target.TempMaxC = summary.TempMaxC;
        target.PrecipitationProbability = summary.PrecipitationProbability;
        target.WindSpeedKmh = summary.WindSpeedKmh;
        target.LocationLabel = JournalText.Clip(summary.LocationLabel, JournalFieldLimits.LabelLength);
        target.CapturedAt = capturedAt;
    }

    private static bool Covers(TripDayWeather? snapshot, DateOnly date) => snapshot is not null && snapshot.Date == date;
}
