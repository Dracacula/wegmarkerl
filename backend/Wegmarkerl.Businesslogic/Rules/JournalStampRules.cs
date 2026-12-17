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

    public static IReadOnlySet<string> StampElementIds(JournalDocument? document)
    {
        var ids = new HashSet<string>(StringComparer.Ordinal);
        if (document?.Pages is null)
        {
            return ids;
        }

        foreach (var element in document.Pages.Where(p => p?.Elements is not null).SelectMany(p => p.Elements))
        {
            if (element?.Type == "stamp")
            {
                ids.Add(element.Id);
            }
        }

        return ids;
    }
}
