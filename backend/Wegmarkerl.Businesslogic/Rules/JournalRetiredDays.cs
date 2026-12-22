
namespace Wegmarkerl.Businesslogic.Rules;

// Share links hide retired pages by this date, so a save must not add, change or drop it: the server alone sets it.
public static class JournalRetiredDays
{
    public static void Mark(JournalPageDoc page, DateOnly? date) =>
        page.RetiredDay = new JournalRetiredDayDoc { Date = date is { } value ? JournalDates.Format(value) : null };

    public static bool TryParseDate(string? value, out DateOnly date) =>
        JournalDates.TryParse(value, out date);

    public static bool HidesFromLinks(JournalPageDoc page, DateOnly today) =>
        page.RetiredDay is { } retired
        && JournalAutoFillRules.IsUpcoming(TryParseDate(retired.Date, out var date) ? date : null, today);

    public static void Carry(JournalDocument? stored, JournalDocument incoming)
    {
        var storedRetired = (stored?.Pages ?? [])
            .Where(p => p.RetiredDay is not null)
            .GroupBy(p => p.Id, StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => g.First().RetiredDay!, StringComparer.Ordinal);

        foreach (var page in incoming.Pages)
        {
            page.RetiredDay = storedRetired.TryGetValue(page.Id, out var retired)
                ? new JournalRetiredDayDoc { Date = retired.Date }
                : null;
        }
    }
}
