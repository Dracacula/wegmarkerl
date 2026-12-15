using System.Text;
using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Businesslogic.Rules;

public static class PackingNames
{
    public const int MaxNameLength = 80;

    public static string Normalize(string name) =>
        CollapseWhitespace(name ?? string.Empty).ToUpperInvariant();

    public static string Clean(string? name)
    {
        if (name is null)
        {
            throw new ValidationException("Name is required.");
        }

        var cleaned = CollapseWhitespace(name);
        if (cleaned.Length == 0)
        {
            throw new ValidationException("Name is required.");
        }

        if (cleaned.Length > MaxNameLength)
        {
            throw new ValidationException($"Name must be at most {MaxNameLength} characters.");
        }

        return cleaned;
    }

    internal static string CollapseWhitespace(string value)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return string.Empty;
        }

        var sb = new StringBuilder(value.Length);
        var pendingSpace = false;

        foreach (var ch in value)
        {
            if (char.IsWhiteSpace(ch))
            {
                if (sb.Length > 0)
                {
                    pendingSpace = true;
                }
            }
            else
            {
                if (pendingSpace)
                {
                    sb.Append(' ');
                    pendingSpace = false;
                }

                sb.Append(ch);
            }
        }

        return sb.ToString();
    }
}

public sealed record PackingSourceCategory(string Name, IReadOnlyList<string> Items);

public sealed record PackingSource(IReadOnlyList<PackingSourceCategory> Categories);

public sealed record PackingCandidate(string Name, PackingCandidateState State, int SourceCount);

public sealed record PackingCandidateCategory(string Name, IReadOnlyList<PackingCandidate> Items);

public static class PackingMergeRules
{
    private sealed class CandidateAccumulator(string name, PackingCandidateState state)
    {
        public string Name { get; } = name;
        public PackingCandidateState State { get; } = state;
        public int SourceCount { get; set; } = 1;

        public PackingCandidate ToCandidate() => new(Name, State, SourceCount);
    }

    // Sources are in precedence order: trips newest first, then saved lists A to Z.
    public static IReadOnlyList<PackingCandidateCategory> Merge(
        IReadOnlyList<string> currentCategoryNames,
        IReadOnlyCollection<string> currentItemNames,
        IReadOnlyCollection<string> dismissedNormalizedNames,
        IReadOnlyList<PackingSource> sources)
    {
        if (sources.Count == 0)
        {
            return [];
        }

        var currentItems = new HashSet<string>(
            currentItemNames.Select(PackingNames.Normalize).Where(n => n.Length > 0),
            StringComparer.Ordinal);

        var dismissed = new HashSet<string>(
            dismissedNormalizedNames.Select(PackingNames.Normalize).Where(n => n.Length > 0),
            StringComparer.Ordinal);

        var currentCategoryOrder = new List<(string Norm, string Display)>();
        var currentCategoryByNorm = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var rawCat in currentCategoryNames)
        {
            var display = PackingNames.CollapseWhitespace(rawCat);
            var norm = display.ToUpperInvariant();
            if (norm.Length > 0 && currentCategoryByNorm.TryAdd(norm, display))
            {
                currentCategoryOrder.Add((norm, display));
            }
        }

        var categoryDisplayByNorm = new Dictionary<string, string>(currentCategoryByNorm, StringComparer.Ordinal);
        var newCategoryOrder = new List<string>();
        var newCategorySet = new HashSet<string>(StringComparer.Ordinal);
        var candidatesByItemNorm = new Dictionary<string, CandidateAccumulator>(StringComparer.Ordinal);
        var itemsByCategoryNorm = new Dictionary<string, List<CandidateAccumulator>>(StringComparer.Ordinal);

        foreach (var source in sources)
        {
            var seenInSource = new HashSet<string>(StringComparer.Ordinal);

            foreach (var category in source.Categories)
            {
                var catDisplay = PackingNames.CollapseWhitespace(category.Name);
                var catNorm = catDisplay.ToUpperInvariant();
                if (catNorm.Length == 0)
                {
                    continue;
                }

                foreach (var rawItem in category.Items)
                {
                    var itemDisplay = PackingNames.CollapseWhitespace(rawItem);
                    var itemNorm = itemDisplay.ToUpperInvariant();
                    if (itemNorm.Length == 0 || !seenInSource.Add(itemNorm))
                    {
                        continue;
                    }

                    if (candidatesByItemNorm.TryGetValue(itemNorm, out var existing))
                    {
                        existing.SourceCount++;
                        continue;
                    }

                    var state = currentItems.Contains(itemNorm)
                        ? PackingCandidateState.OnList
                        : dismissed.Contains(itemNorm)
                            ? PackingCandidateState.Dismissed
                            : PackingCandidateState.New;

                    var candidate = new CandidateAccumulator(itemDisplay, state);
                    candidatesByItemNorm[itemNorm] = candidate;

                    if (!categoryDisplayByNorm.ContainsKey(catNorm))
                    {
                        categoryDisplayByNorm[catNorm] = catDisplay;
                    }

                    if (!currentCategoryByNorm.ContainsKey(catNorm) && newCategorySet.Add(catNorm))
                    {
                        newCategoryOrder.Add(catNorm);
                    }

                    if (!itemsByCategoryNorm.TryGetValue(catNorm, out var bucket))
                    {
                        bucket = [];
                        itemsByCategoryNorm[catNorm] = bucket;
                    }

                    bucket.Add(candidate);
                }
            }
        }

        var result = new List<PackingCandidateCategory>();

        foreach (var (norm, display) in currentCategoryOrder)
        {
            if (itemsByCategoryNorm.TryGetValue(norm, out var bucket) && bucket.Count > 0)
            {
                result.Add(new PackingCandidateCategory(display, bucket.Select(c => c.ToCandidate()).ToList()));
            }
        }

        foreach (var norm in newCategoryOrder)
        {
            if (itemsByCategoryNorm.TryGetValue(norm, out var bucket) && bucket.Count > 0)
            {
                result.Add(new PackingCandidateCategory(
                    categoryDisplayByNorm[norm],
                    bucket.Select(c => c.ToCandidate()).ToList()));
            }
        }

        return result;
    }
}
