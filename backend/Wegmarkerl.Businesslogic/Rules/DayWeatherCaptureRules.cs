using Wegmarkerl.Entities;
using Wegmarkerl.Entities.DTOs;

namespace Wegmarkerl.Businesslogic.Rules;

public static class DayWeatherCaptureRules
{
    public static bool ShouldStore(DateOnly? dayDate, DateOnly today, TripDayWeather? existing)
    {
        if (dayDate is not { } date || date > today)
        {
            return false;
        }

        return date == today || !Covers(existing, date);
    }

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
