using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Businesslogic.Rules;

public sealed record AtlasTripStopFact(
    Guid TripId,
    string TripTitle,
    DateOnly? StartDate,
    DateOnly? EndDate,
    string CountryCode,
    DateOnly? StopDate = null);

public sealed record AtlasScratchFact(
    string CountryCode,
    string? Strokes,
    DateTimeOffset? ScratchedAt);

public sealed record AtlasFirstVisit(
    Guid TripId,
    string TripTitle,
    DateOnly? StartDate,
    DateOnly? EndDate);

public sealed record AtlasCountryEvaluation(
    string Code,
    AtlasCountryState State,
    AtlasFirstVisit? FirstVisit,
    DateOnly? AvailableOn,
    string? Strokes);

public sealed record AtlasEvaluation(
    IReadOnlyList<AtlasCountryEvaluation> Countries,
    int ScratchedCount,
    int UnderFoilCount,
    int PlannedCount);

/// <summary>
/// Pure domain rules for classifying a traveller's countries into Scratched, UnderFoil, and Planned
/// from dated trip stops and personal scratch rows, using Advent-calendar per-country unlock dates.
/// </summary>
public static class AtlasRules
{
    public static DateOnly? EffectiveStart(DateOnly? startDate, DateOnly? endDate) =>
        startDate ?? endDate;

    public static DateOnly? UnlockDate(DateOnly? startDate, DateOnly? endDate, DateOnly? stopDate = null) =>
        stopDate ?? startDate ?? endDate;

    public static bool IsStopUnlocked(DateOnly? startDate, DateOnly? endDate, DateOnly? stopDate, DateOnly today)
    {
        if (startDate is null && endDate is null)
        {
            return false;
        }

        var unlockDate = UnlockDate(startDate, endDate, stopDate);
        return unlockDate.HasValue && today >= unlockDate.Value;
    }

    public static bool IsTripStarted(DateOnly? startDate, DateOnly? endDate, DateOnly today)
    {
        var effectiveStart = EffectiveStart(startDate, endDate);
        return effectiveStart.HasValue && today >= effectiveStart.Value;
    }

    public static bool IsTripOver(DateOnly? startDate, DateOnly? endDate, DateOnly today)
    {
        var effectiveEnd = endDate ?? startDate;
        return effectiveEnd.HasValue && today > effectiveEnd.Value;
    }

    public static DateOnly? AvailableOn(DateOnly? startDate, DateOnly? endDate, DateOnly? stopDate = null)
    {
        if (startDate is null && endDate is null)
        {
            return null;
        }

        return UnlockDate(startDate, endDate, stopDate);
    }

    /// <summary>
    /// Resolves the calendar date of a trip day from its explicit date or from trip bounds and day kind.
    /// </summary>
    public static DateOnly? ResolveDayDate(
        DateOnly? tripStart,
        DateOnly? tripEnd,
        TripDayKind dayKind,
        DateOnly? explicitDayDate,
        int? dayOrdinal)
    {
        if (explicitDayDate.HasValue)
        {
            return explicitDayDate.Value;
        }

        if (tripStart is null && tripEnd is null)
        {
            return null;
        }

        return dayKind switch
        {
            TripDayKind.Outbound => tripStart ?? tripEnd,
            TripDayKind.Return => tripEnd ?? tripStart,
            TripDayKind.Day or TripDayKind.Transit =>
                tripStart.HasValue && dayOrdinal is > 0
                    ? tripStart.Value.AddDays(dayOrdinal.Value - 1)
                    : tripStart ?? tripEnd,
            _ => tripStart ?? tripEnd
        };
    }

    public static AtlasEvaluation Evaluate(
        IReadOnlyList<AtlasTripStopFact> stops,
        IReadOnlyDictionary<string, AtlasScratchFact> scratches,
        DateOnly today)
    {
        var normalizedScratches = new Dictionary<string, AtlasScratchFact>(StringComparer.Ordinal);
        foreach (var (key, fact) in scratches)
        {
            var code = NormalizeCode(string.IsNullOrWhiteSpace(fact.CountryCode) ? key : fact.CountryCode);
            if (code is not null)
            {
                normalizedScratches[code] = fact;
            }
        }

        var stopsByCountry = new Dictionary<string, List<AtlasTripStopFact>>(StringComparer.Ordinal);
        foreach (var stop in stops)
        {
            if (stop.StartDate is null && stop.EndDate is null)
            {
                continue;
            }

            var code = NormalizeCode(stop.CountryCode);
            if (code is null)
            {
                continue;
            }

            if (!stopsByCountry.TryGetValue(code, out var list))
            {
                list = [];
                stopsByCountry[code] = list;
            }

            list.Add(stop);
        }

        if (stopsByCountry.Count == 0)
        {
            return new AtlasEvaluation([], 0, 0, 0);
        }

        var sortedCodes = stopsByCountry.Keys.ToList();
        sortedCodes.Sort(StringComparer.Ordinal);

        var countries = new List<AtlasCountryEvaluation>(sortedCodes.Count);
        var scratchedCount = 0;
        var underFoilCount = 0;
        var plannedCount = 0;

        foreach (var code in sortedCodes)
        {
            var countryStops = stopsByCountry[code];
            AtlasTripStopFact? earliestUnlocked = null;
            DateOnly? earliestAvailableOn = null;

            foreach (var stop in countryStops)
            {
                if (IsStopUnlocked(stop.StartDate, stop.EndDate, stop.StopDate, today))
                {
                    if (earliestUnlocked is null || CompareFirstVisit(stop, earliestUnlocked) < 0)
                    {
                        earliestUnlocked = stop;
                    }
                }
                else
                {
                    var availableOn = AvailableOn(stop.StartDate, stop.EndDate, stop.StopDate);
                    if (availableOn.HasValue && (!earliestAvailableOn.HasValue || availableOn.Value < earliestAvailableOn.Value))
                    {
                        earliestAvailableOn = availableOn.Value;
                    }
                }
            }

            if (earliestUnlocked is not null)
            {
                var firstVisit = new AtlasFirstVisit(
                    earliestUnlocked.TripId,
                    earliestUnlocked.TripTitle,
                    earliestUnlocked.StartDate,
                    earliestUnlocked.EndDate);

                normalizedScratches.TryGetValue(code, out var scratch);

                if (scratch?.ScratchedAt is not null)
                {
                    scratchedCount++;
                    countries.Add(new AtlasCountryEvaluation(
                        code,
                        AtlasCountryState.Scratched,
                        firstVisit,
                        AvailableOn: null,
                        Strokes: null));
                }
                else
                {
                    underFoilCount++;
                    var strokes = string.IsNullOrEmpty(scratch?.Strokes) ? null : scratch.Strokes;
                    countries.Add(new AtlasCountryEvaluation(
                        code,
                        AtlasCountryState.UnderFoil,
                        firstVisit,
                        AvailableOn: null,
                        Strokes: strokes));
                }
            }
            else
            {
                plannedCount++;
                countries.Add(new AtlasCountryEvaluation(
                    code,
                    AtlasCountryState.Planned,
                    FirstVisit: null,
                    AvailableOn: earliestAvailableOn,
                    Strokes: null));
            }
        }

        return new AtlasEvaluation(countries, scratchedCount, underFoilCount, plannedCount);
    }

    private static string? NormalizeCode(string? rawCode)
    {
        if (string.IsNullOrWhiteSpace(rawCode))
        {
            return null;
        }

        return rawCode.Trim().ToUpperInvariant();
    }

    private static int CompareFirstVisit(AtlasTripStopFact left, AtlasTripStopFact right)
    {
        var leftUnlock = UnlockDate(left.StartDate, left.EndDate, left.StopDate)!.Value;
        var rightUnlock = UnlockDate(right.StartDate, right.EndDate, right.StopDate)!.Value;
        var cmp = leftUnlock.CompareTo(rightUnlock);
        if (cmp != 0)
        {
            return cmp;
        }

        var leftStart = (left.StartDate ?? left.EndDate)!.Value;
        var rightStart = (right.StartDate ?? right.EndDate)!.Value;
        cmp = leftStart.CompareTo(rightStart);
        if (cmp != 0)
        {
            return cmp;
        }

        var leftEnd = (left.EndDate ?? left.StartDate)!.Value;
        var rightEnd = (right.EndDate ?? right.StartDate)!.Value;
        cmp = leftEnd.CompareTo(rightEnd);
        if (cmp != 0)
        {
            return cmp;
        }

        return left.TripId.CompareTo(right.TripId);
    }
}
