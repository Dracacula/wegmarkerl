
namespace Wegmarkerl.Businesslogic.Rules;

// Share links hide retired pages by this date, so a save must not add, change or drop it: the server alone sets it.
public static class JournalRetiredDays
{
    public static void Mark(JournalPageDoc page, DateOnly? date) =>
        page.RetiredDay = new JournalRetiredDayDoc { Date = date is { } value ? JournalDates.Format(value) : null };

    public static bool HidesFromLinks(JournalPageDoc page, DateOnly today) =>
        page.RetiredDay is { } retired
        && JournalAutoFillRules.IsUpcoming(JournalDates.TryParse(retired.Date, out var date) ? date : null, today);

    public static void Carry(JournalDocument? stored, JournalDocument incoming)
    {
        var storedRetired = (stored?.RetiredPages ?? [])
            .Select(r => (r.Id, Day: new JournalRetiredDayDoc { Date = r.Date }))
            .Concat((stored?.Pages ?? []).Where(p => p.RetiredDay is not null).Select(p => (p.Id, Day: p.RetiredDay!)))
            .GroupBy(r => r.Id, StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => g.Last().Day, StringComparer.Ordinal);

        foreach (var page in incoming.Pages)
        {
            page.RetiredDay = storedRetired.TryGetValue(page.Id, out var retired)
                ? new JournalRetiredDayDoc { Date = retired.Date }
                : null;
        }

        CarryRetiredPages(stored, incoming);
    }

    // Built from the stored document alone, so a client can neither wipe nor forge a hide date.
    public static void CarryRetiredPages(JournalDocument? stored, JournalDocument next)
    {
        var live = next.Pages.Select(p => p.Id).ToHashSet(StringComparer.Ordinal);
        var retired = (stored?.RetiredPages ?? []).Where(r => !live.Contains(r.Id)).ToList();

        foreach (var page in (stored?.Pages ?? []).Where(p => p.RetiredDay is not null && !live.Contains(p.Id)))
        {
            retired.RemoveAll(r => r.Id == page.Id);
            retired.Add(new JournalRetiredPage { Id = page.Id, Date = page.RetiredDay!.Date });
        }

        next.RetiredPages = retired.Count == 0 ? null : retired.TakeLast(JournalDocumentValidator.MaxRetiredPages).ToList();
    }
}
