using System.Globalization;

namespace Wegmarkerl.Businesslogic.Rules;

/// <summary>
/// A day page whose day left the trip lives on as a custom page carrying that day's date, so a share link keeps hiding
/// it (and the custom pages behind it) until the date has come. The server alone sets the date: a save cannot add,
/// change or drop it.
/// </summary>
public static class JournalRetiredDays
{
    private const string DateFormat = "yyyy-MM-dd";

    public static void Mark(JournalPageDoc page, DateOnly? date) =>
        page.RetiredDay = new JournalRetiredDayDoc { Date = date?.ToString(DateFormat, CultureInfo.InvariantCulture) };

    public static bool TryParseDate(string? value, out DateOnly date) =>
        DateOnly.TryParseExact(value, DateFormat, CultureInfo.InvariantCulture, DateTimeStyles.None, out date);

    /// <summary>An undated retired day never comes, like an undated day.</summary>
    public static bool HidesFromLinks(JournalPageDoc page, DateOnly today) =>
        page.RetiredDay is { } retired
        && JournalAutoFillRules.IsUpcoming(TryParseDate(retired.Date, out var date) ? date : null, today);

    /// <summary>Takes the retired day of every page from the stored document by page id; whatever the client sent is ignored.</summary>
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
