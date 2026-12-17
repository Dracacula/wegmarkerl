namespace Wegmarkerl.Businesslogic.Rules;

public sealed record JournalStopFact(string? CountryCode, DateOnly? ResolvedDate);

public static class JournalStampRules
{
    public static IReadOnlySet<string> UnlockedCountryCodes(
        DateOnly? tripStart,
        DateOnly? tripEnd,
        IEnumerable<JournalStopFact> stops,
        DateOnly today)
    {
        var codes = new HashSet<string>(StringComparer.Ordinal);
        foreach (var stop in stops)
        {
            var code = stop.CountryCode?.Trim();
            if (code is { Length: 2 } &&
                char.IsAsciiLetter(code[0]) && char.IsAsciiLetter(code[1]) &&
                AtlasRules.IsStopUnlocked(tripStart, tripEnd, stop.ResolvedDate, today))
            {
                codes.Add(code.ToUpperInvariant());
            }
        }

        return codes;
    }

    /// <summary>Stamp element id to its stored upper-case countryCode (null for the legacy no-country stamp).</summary>
    public static IReadOnlyDictionary<string, string?> ExistingStamps(JournalDocument? document)
    {
        var stamps = new Dictionary<string, string?>(StringComparer.Ordinal);
        if (document?.Pages is null)
        {
            return stamps;
        }

        foreach (var element in document.Pages.Where(p => p?.Elements is not null).SelectMany(p => p.Elements))
        {
            if (element?.Type == "stamp")
            {
                stamps[element.Id] = element.CountryCode?.Trim().ToUpperInvariant();
            }
        }

        return stamps;
    }
}
