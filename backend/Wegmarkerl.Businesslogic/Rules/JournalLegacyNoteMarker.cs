namespace Wegmarkerl.Businesslogic.Rules;

// The legacy note is private and README promises journal notes are never shared. Only the server removes the marker.
public static class JournalLegacyNoteMarker
{
    public static void Mark(JournalElementDoc note)
    {
        if (!string.IsNullOrEmpty(note.Text))
        {
            note.LegacyNote = true;
        }
    }

    public static void Reconcile(JournalDocument incoming, JournalDocument? stored)
    {
        var storedMarked = (stored?.Pages ?? [])
            .SelectMany(p => p.Elements)
            .Where(e => e.LegacyNote == true)
            .GroupBy(e => e.Id, StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => g.First().Text ?? string.Empty, StringComparer.Ordinal);

        foreach (var element in incoming.Pages.SelectMany(p => p.Elements))
        {
            if (!storedMarked.TryGetValue(element.Id, out var storedText))
            {
                element.LegacyNote = element.LegacyNote == true ? true : null;
                continue;
            }

            element.LegacyNote = string.Equals(element.Text ?? string.Empty, storedText, StringComparison.Ordinal) ? true : null;
        }
    }
}
