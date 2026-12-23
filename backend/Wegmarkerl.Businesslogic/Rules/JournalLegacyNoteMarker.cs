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

    /// <summary>The note a legacy save may write to: one it filled before, else the opener's still empty note. Never text written in the book.</summary>
    public static JournalElementDoc? FindSyncTarget(JournalDocument doc)
    {
        var notes = doc.Pages
            .SelectMany(p => (p.Elements ?? []).Select(e => (Page: p, Element: e)))
            .Where(n => n.Element.Type == JournalElementTypes.Note)
            .ToList();
        return notes.Find(n => n.Element.LegacyNote == true).Element
            ?? notes.Find(n => n.Page.Kind == JournalPageKinds.Opener && string.IsNullOrEmpty(n.Element.Text)).Element;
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
