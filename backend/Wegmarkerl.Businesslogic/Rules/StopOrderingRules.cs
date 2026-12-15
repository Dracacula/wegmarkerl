using Wegmarkerl.Entities;

namespace Wegmarkerl.Businesslogic.Rules;

public readonly record struct StopPair(Guid FromStopId, Guid ToStopId);

public sealed record LegDiffResult(
    IReadOnlyList<TravelLeg> LegsToRemove,
    IReadOnlyList<StopPair> PairsToCreate,
    IReadOnlyList<TravelLeg> RetainedLegs);

public static class StopOrderingRules
{
    public static void RebalanceSortOrders(IList<TripStop> orderedStops)
    {
        for (var i = 0; i < orderedStops.Count; i++)
        {
            orderedStops[i].SortOrder = i;
        }
    }

    public static void MoveStop(
        TripStop stop,
        IList<TripStop> sourceDayStops,
        IList<TripStop> targetDayStops,
        Guid targetDayId,
        int targetIndex)
    {
        sourceDayStops.Remove(stop);
        stop.TripDayId = targetDayId;

        var clampedIndex = Math.Clamp(targetIndex, 0, targetDayStops.Count);
        targetDayStops.Insert(clampedIndex, stop);

        RebalanceSortOrders(sourceDayStops);
        if (!ReferenceEquals(sourceDayStops, targetDayStops))
        {
            RebalanceSortOrders(targetDayStops);
        }
    }

    /// <summary>Unchanged consecutive pairs keep their legs, preserving manual overrides.</summary>
    public static LegDiffResult ComputeLegDiff(
        IReadOnlyList<TripStop> orderedStops,
        IReadOnlyList<TravelLeg> existingLegs)
    {
        var desiredPairs = new List<StopPair>(Math.Max(0, orderedStops.Count - 1));
        for (var i = 0; i < orderedStops.Count - 1; i++)
        {
            desiredPairs.Add(new StopPair(orderedStops[i].Id, orderedStops[i + 1].Id));
        }

        var desiredSet = new HashSet<StopPair>(desiredPairs);
        var retainedByPair = new Dictionary<StopPair, TravelLeg>();
        var legsToRemove = new List<TravelLeg>();

        foreach (var leg in existingLegs)
        {
            var pair = new StopPair(leg.FromStopId, leg.ToStopId);
            if (desiredSet.Contains(pair) && !retainedByPair.ContainsKey(pair))
            {
                retainedByPair[pair] = leg;
            }
            else
            {
                legsToRemove.Add(leg);
            }
        }

        var pairsToCreate = new List<StopPair>();
        var retainedLegs = new List<TravelLeg>();

        foreach (var pair in desiredPairs)
        {
            if (retainedByPair.TryGetValue(pair, out var existing))
            {
                retainedLegs.Add(existing);
            }
            else
            {
                pairsToCreate.Add(pair);
            }
        }

        return new LegDiffResult(legsToRemove, pairsToCreate, retainedLegs);
    }
}
