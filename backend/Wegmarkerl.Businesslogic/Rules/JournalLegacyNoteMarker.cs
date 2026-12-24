namespace Wegmarkerl.Businesslogic.Rules;

// The legacy note is private and README promises journal notes are never shared. Only the server removes the marker.
public static class JournalLegacyNoteMarker
{
    public static void Mark(JournalElementDoc note) =>
        note.LegacyNote = string.IsNullOrEmpty(note.Text) ? null : JournalLegacyNoteMarks.Private;

    /// <summary>The note a legacy save may write to: one it filled before, else the opener's still empty note. Never text written in the book.</summary>
    public static JournalElementDoc? FindSyncTarget(JournalDocument doc)
    {
        var notes = doc.Pages
            .SelectMany(p => (p.Elements ?? []).Select(e => (Page: p, Element: e)))
            .Where(n => n.Element.Type == JournalElementTypes.Note)
            .ToList();
        return notes.Find(n => n.Element.LegacyNote == JournalLegacyNoteMarks.Private).Element
            ?? notes.Find(n => n.Page.Kind == JournalPageKinds.Opener && string.IsNullOrEmpty(n.Element.Text)).Element;
    }

    /// <summary>Empties every old note, edited or not, and returns the texts taken out, so the caller can keep them.</summary>
    public static IReadOnlyList<string> LeaveOut(JournalDocument doc)
    {
        var removed = new List<string>();
        foreach (var element in doc.Pages.SelectMany(p => p.Elements ?? []).Where(e => e.LegacyNote is not null))
        {
            if (!string.IsNullOrWhiteSpace(element.Text))
            {
                removed.Add(element.Text);
            }

            element.Text = string.Empty;
            element.LegacyNote = null;
        }

        return removed;
    }

    /// <summary>The stored note, extended by what it does not already hold of each removed text. A long note is split over several elements, and an edited one repeats most of the stored lines.</summary>
    public static string KeepIn(string? stored, IReadOnlyList<string> removed)
    {
        var kept = stored ?? string.Empty;
        foreach (var text in removed)
        {
            var missing = MissingFrom(kept, text);
            if (missing.Length > 0)
            {
                kept = kept.Length == 0 ? missing : $"{kept}\n\n{missing}";
            }
        }

        return kept;
    }

    private static string MissingFrom(string kept, string text)
    {
        if (Lines(kept).Contains(Lines(text), StringComparison.Ordinal))
        {
            return string.Empty;
        }

        var held = Lines(kept).Split('\n').Where(l => !string.IsNullOrWhiteSpace(l)).Select(l => l.Trim()).ToHashSet(StringComparer.Ordinal);
        var lines = Lines(text).Split('\n');
        return Array.Exists(lines, l => held.Contains(l.Trim()))
            ? string.Join('\n', lines.Where(l => !held.Contains(l.Trim()))).Trim()
            : text;
    }

    private static string Lines(string text) => text.Replace("\r\n", "\n", StringComparison.Ordinal);

    public static void Reconcile(JournalDocument incoming, JournalDocument? stored)
    {
        var storedMarked = (stored?.Pages ?? [])
            .SelectMany(p => p.Elements)
            .Where(e => e.LegacyNote is not null)
            .GroupBy(e => e.Id, StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => g.First(), StringComparer.Ordinal);

        foreach (var element in incoming.Pages.SelectMany(p => p.Elements))
        {
            if (storedMarked.TryGetValue(element.Id, out var storedNote))
            {
                element.LegacyNote = storedNote.LegacyNote == JournalLegacyNoteMarks.Private
                    ? MarkAfterSave(element, storedNote)
                    : element.LegacyNote ?? JournalLegacyNoteMarks.Edited;
            }

            if (element.LegacyNote == JournalLegacyNoteMarks.Edited && string.IsNullOrWhiteSpace(element.Text))
            {
                element.LegacyNote = null;
            }
        }
    }

    private static string MarkAfterSave(JournalElementDoc incoming, JournalElementDoc storedPrivate) =>
        string.Equals(incoming.Text ?? string.Empty, storedPrivate.Text ?? string.Empty, StringComparison.Ordinal)
            ? JournalLegacyNoteMarks.Private
            : JournalLegacyNoteMarks.Edited;
}
