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
        var normalizedScratches = NormalizeScratches(scratches);
        var countries = GroupDatedStops(stops)
            .OrderBy(group => group.Key, StringComparer.Ordinal)
            .Select(group => EvaluateCountry(group.Key, group.Value, normalizedScratches.GetValueOrDefault(group.Key), today))
            .ToList();

        return new AtlasEvaluation(
            countries,
            countries.Count(c => c.State == AtlasCountryState.Scratched),
            countries.Count(c => c.State == AtlasCountryState.UnderFoil),
            countries.Count(c => c.State == AtlasCountryState.Planned));
    }

    private static Dictionary<string, AtlasScratchFact> NormalizeScratches(IReadOnlyDictionary<string, AtlasScratchFact> scratches)
    {
        var normalized = new Dictionary<string, AtlasScratchFact>(StringComparer.Ordinal);
        foreach (var (key, fact) in scratches)
        {
            var code = CountryCode.Normalize(string.IsNullOrWhiteSpace(fact.CountryCode) ? key : fact.CountryCode);
            if (code is not null)
            {
                normalized[code] = fact;
            }
        }

        return normalized;
    }

    private static Dictionary<string, List<AtlasTripStopFact>> GroupDatedStops(IReadOnlyList<AtlasTripStopFact> stops)
    {
        var byCountry = new Dictionary<string, List<AtlasTripStopFact>>(StringComparer.Ordinal);
        foreach (var stop in stops)
        {
            if (stop.StartDate is null && stop.EndDate is null)
            {
                continue;
            }

            var code = CountryCode.Normalize(stop.CountryCode);
            if (code is null)
            {
                continue;
            }

            if (!byCountry.TryGetValue(code, out var list))
            {
                byCountry[code] = list = [];
            }

            list.Add(stop);
        }

        return byCountry;
    }

    private static AtlasCountryEvaluation EvaluateCountry(
        string code,
        IReadOnlyList<AtlasTripStopFact> stops,
        AtlasScratchFact? scratch,
        DateOnly today)
    {
        var earliestUnlocked = stops
            .Where(s => IsStopUnlocked(s.StartDate, s.EndDate, s.StopDate, today))
            .Min(Comparer<AtlasTripStopFact>.Create(CompareFirstVisit));

        if (earliestUnlocked is null)
        {
            return new AtlasCountryEvaluation(
                code,
                AtlasCountryState.Planned,
                FirstVisit: null,
                AvailableOn: stops.Min(s => AvailableOn(s.StartDate, s.EndDate, s.StopDate)),
                Strokes: null);
        }

        var firstVisit = new AtlasFirstVisit(
            earliestUnlocked.TripId,
            earliestUnlocked.TripTitle,
            earliestUnlocked.StartDate,
            earliestUnlocked.EndDate);
        var scratched = scratch?.ScratchedAt is not null;

        return new AtlasCountryEvaluation(
            code,
            scratched ? AtlasCountryState.Scratched : AtlasCountryState.UnderFoil,
            firstVisit,
            AvailableOn: null,
            Strokes: scratched || string.IsNullOrEmpty(scratch?.Strokes) ? null : scratch.Strokes);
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
