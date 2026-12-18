namespace Wegmarkerl.Businesslogic.Rules;

public sealed record JournalStopFact(string? CountryCode, DateOnly? ResolvedDate);

public static class JournalStampRules
{
    public static IReadOnlySet<string> UnlockedCountryCodes(
        DateOnly? tripStart,
        DateOnly? tripEnd,
        IEnumerable<JournalStopFact> stops,
        DateOnly today) =>
        new HashSet<string>(UnlockedCountryCodesInOrder(tripStart, tripEnd, stops, today), StringComparer.Ordinal);

    /// <summary>Distinct unlocked country codes in the order the stops are given; pass stops in itinerary order (day order, then stop order).</summary>
    public static IReadOnlyList<string> UnlockedCountryCodesInOrder(
        DateOnly? tripStart,
        DateOnly? tripEnd,
        IEnumerable<JournalStopFact> stops,
        DateOnly today)
    {
        var codes = new List<string>();
        foreach (var stop in stops)
        {
            var code = stop.CountryCode?.Trim();
            if (code is { Length: 2 } &&
                char.IsAsciiLetter(code[0]) && char.IsAsciiLetter(code[1]) &&
                AtlasRules.IsStopUnlocked(tripStart, tripEnd, stop.ResolvedDate, today))
            {
                var normalized = code.ToUpperInvariant();
                if (!codes.Contains(normalized))
                {
                    codes.Add(normalized);
                }
            }
        }

        return codes;
    }

    /// <summary>
    /// Stamp element id to its upper-case countryCode (null for the legacy no-country stamp): the stamps on the pages and the
    /// retired ones. A stamp on a page wins over a retired entry of the same id.
    /// </summary>
    public static IReadOnlyDictionary<string, string?> ExistingStamps(JournalDocument? document)
    {
        var stamps = new Dictionary<string, string?>(StringComparer.Ordinal);
        foreach (var retired in document?.RetiredStamps ?? [])
        {
            stamps[retired.Id] = retired.CountryCode;
        }

        foreach (var (id, country) in PageStamps(document))
        {
            stamps[id] = country;
        }

        return stamps;
    }

    /// <summary>
    /// Sets the retired stamps of <paramref name="next"/> from <paramref name="stored"/> alone, so a client save can neither
    /// wipe nor forge them: stamps that left the document are added, ones that are back are dropped, and the oldest beyond
    /// <see cref="JournalDocumentValidator.MaxRetiredStamps"/> go first.
    /// </summary>
    public static void CarryRetiredStamps(JournalDocument? stored, JournalDocument next)
    {
        var live = PageStamps(next).Select(s => s.Id).ToHashSet(StringComparer.Ordinal);
        var retired = (stored?.RetiredStamps ?? []).Where(r => !live.Contains(r.Id)).ToList();

        foreach (var (id, country) in PageStamps(stored).Where(s => !live.Contains(s.Id)))
        {
            retired.RemoveAll(r => r.Id == id);
            retired.Add(new JournalRetiredStamp { Id = id, CountryCode = country });
        }

        next.RetiredStamps = retired.Count == 0 ? null : retired.TakeLast(JournalDocumentValidator.MaxRetiredStamps).ToList();
    }

    private static IEnumerable<(string Id, string? Country)> PageStamps(JournalDocument? document) =>
        (document?.Pages ?? [])
            .Where(p => p?.Elements is not null)
            .SelectMany(p => p.Elements)
            .Where(e => e?.Type == "stamp")
            .Select(e => (e.Id, e.CountryCode?.Trim().ToUpperInvariant()));
}
