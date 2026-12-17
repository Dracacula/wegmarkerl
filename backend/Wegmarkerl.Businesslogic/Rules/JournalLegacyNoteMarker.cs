namespace Wegmarkerl.Businesslogic.Rules;

/// <summary>
/// The pre-journal legacy note is private and README promises journal notes are never shared. Notes seeded from it carry
/// <see cref="JournalElementDoc.LegacyNote"/> and stay off share links until the person edits that element's text.
/// The server alone decides when the marker goes: a client can add it (hides more) but never remove it.
/// </summary>
public static class JournalLegacyNoteMarker
{
    public static void Mark(JournalElementDoc note)
    {
        if (!string.IsNullOrEmpty(note.Text))
        {
            note.LegacyNote = true;
        }
    }

    /// <summary>
    /// Settles the marker of an incoming document against the stored one, by element id. A marked stored element keeps
    /// the marker while its text is unchanged and loses it once the text differs; an element the server did not mark
    /// keeps whatever the client sent.
    /// </summary>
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
