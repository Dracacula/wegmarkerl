using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Businesslogic.Rules;

public sealed record AtlasTripStopFact(
    Guid TripId,
    string TripTitle,
    DateOnly? StartDate,
    DateOnly? EndDate,
    string CountryCode);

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
/// from dated trip stops and personal scratch rows.
/// </summary>
public static class AtlasRules
{
    public static bool IsTripOver(DateOnly? startDate, DateOnly? endDate, DateOnly today)
    {
        var effectiveEnd = endDate ?? startDate;
        return effectiveEnd.HasValue && today > effectiveEnd.Value;
    }

    public static DateOnly? AvailableOn(DateOnly? startDate, DateOnly? endDate)
    {
        var effectiveEnd = endDate ?? startDate;
        return effectiveEnd?.AddDays(1);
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
            AtlasTripStopFact? earliestOver = null;
            DateOnly? earliestAvailableOn = null;

            foreach (var stop in countryStops)
            {
                if (IsTripOver(stop.StartDate, stop.EndDate, today))
                {
                    if (earliestOver is null || CompareFirstVisit(stop, earliestOver) < 0)
                    {
                        earliestOver = stop;
                    }
                }
                else
                {
                    var availableOn = AvailableOn(stop.StartDate, stop.EndDate);
                    if (availableOn.HasValue && (!earliestAvailableOn.HasValue || availableOn.Value < earliestAvailableOn.Value))
                    {
                        earliestAvailableOn = availableOn.Value;
                    }
                }
            }

            if (earliestOver is not null)
            {
                var firstVisit = new AtlasFirstVisit(
                    earliestOver.TripId,
                    earliestOver.TripTitle,
                    earliestOver.StartDate,
                    earliestOver.EndDate);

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
        var leftStart = (left.StartDate ?? left.EndDate)!.Value;
        var rightStart = (right.StartDate ?? right.EndDate)!.Value;
        var cmp = leftStart.CompareTo(rightStart);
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
