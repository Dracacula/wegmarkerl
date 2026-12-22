using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Businesslogic.Rules;

public sealed record NumberedTripDay<T>(T Day, int? Number, DateOnly? Date);

public static class TripDayCalendar
{
    public static IEnumerable<NumberedTripDay<T>> Number<T>(
        IEnumerable<T> orderedDays,
        Func<T, TripDayKind> kind,
        Func<T, DateOnly?> explicitDate,
        DateOnly? tripStart,
        DateOnly? tripEnd)
    {
        var ordinal = 0;
        foreach (var day in orderedDays)
        {
            var dayKind = kind(day);
            int? number = dayKind == TripDayKind.Day ? ++ordinal : null;
            yield return new NumberedTripDay<T>(
                day, number, AtlasRules.ResolveDayDate(tripStart, tripEnd, dayKind, explicitDate(day), number));
        }
    }

    public static Guid Fold(TripDayKind kind, Guid dayId, IReadOnlyList<Guid> numberedDayIds) => kind switch
    {
        TripDayKind.Outbound when numberedDayIds.Count > 0 => numberedDayIds[0],
        TripDayKind.Return when numberedDayIds.Count > 0 => numberedDayIds[^1],
        _ => dayId
    };

    public static int? CurrentDayNumber(IEnumerable<(int? Number, DateOnly? Date)> numberedDays, DateOnly today)
    {
        var days = numberedDays.ToList();
        var exact = days.FindIndex(d => d.Date == today);
        return exact >= 0 ? days[exact].Number : days.LastOrDefault(d => d.Date <= today).Number;
    }
}
