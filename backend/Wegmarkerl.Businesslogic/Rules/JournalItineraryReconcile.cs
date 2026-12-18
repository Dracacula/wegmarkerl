namespace Wegmarkerl.Businesslogic.Rules;

/// <summary>Keeps the day pages of a chapter in step with the trip's days: pages of vanished days and page order.</summary>
internal static class JournalItineraryReconcile
{
    private const double TitleNoteX = 10;
    private const double TitleNoteY = 4;
    private const double TitleNoteW = 80;
    private const double TitleNoteH = 8;

    /// <summary>
    /// A page whose day is gone becomes a custom page when it is arranged by the user (even empty) or holds user content, with its
    /// old day and date kept as a note. Any other page is dropped.
    /// </summary>
    public static void RetireVanishedDays(JournalDocument doc, JournalAutoFillContext ctx)
    {
        var knownDays = ctx.Days.Select(d => d.DayId.ToString()).ToHashSet(StringComparer.Ordinal);

        foreach (var page in doc.Pages.ToList())
        {
            if (page.Kind != JournalPageKinds.Day || page.DayId is null || knownDays.Contains(page.DayId))
            {
                continue;
            }

            doc.GeneratedDayKeys.Remove(page.DayId);
            if (page.ArrangedBy != JournalArrangedBy.User && !JournalPagePlacement.HasUserContent(page))
            {
                doc.Pages.Remove(page);
                continue;
            }

            var title = OldDayTitle(page, ctx.StartDate);
            page.Kind = JournalPageKinds.Custom;
            page.DayId = null;
            page.DayNumber = null;
            if (page.Elements.Count < JournalDocumentValidator.MaxElementsPerPage)
            {
                page.Elements.Add(new JournalElementDoc
                {
                    Id = JournalPagePlacement.NewId(),
                    Type = "note",
                    Text = title,
                    FontScale = 1.0,
                    X = TitleNoteX,
                    Y = TitleNoteY,
                    W = TitleNoteW,
                    H = TitleNoteH,
                    ZIndex = page.Elements.Select(e => e.ZIndex).DefaultIfEmpty(0).Max() + 1
                });
            }
        }
    }

    /// <summary>
    /// Day pages follow the trip's day order. A custom page, or a manually positioned day page, stays right
    /// behind the page that precedes it and moves with it. Pages before the first movable day page stay in front.
    /// The opener always comes first, so a document that lost that order is repaired on its next read.
    /// </summary>
    public static void ReorderDayPages(JournalDocument doc, IReadOnlyDictionary<string, int> sortOrderByDayKey)
    {
        var front = new List<JournalPageDoc>();
        var groups = new List<(int SortOrder, List<JournalPageDoc> Pages)>();

        foreach (var page in doc.Pages.Where(p => p.Kind != JournalPageKinds.Opener))
        {
            var movable = page.Kind == JournalPageKinds.Day
                && page.ManuallyPositioned != true
                && page.DayId is not null
                && sortOrderByDayKey.ContainsKey(page.DayId);

            if (movable)
            {
                groups.Add((sortOrderByDayKey[page.DayId!], [page]));
            }
            else if (groups.Count > 0)
            {
                groups[^1].Pages.Add(page);
            }
            else
            {
                front.Add(page);
            }
        }

        var openers = doc.Pages.Where(p => p.Kind == JournalPageKinds.Opener);
        doc.Pages = [.. openers, .. front, .. groups.OrderBy(g => g.SortOrder).SelectMany(g => g.Pages)];
    }

    private static string OldDayTitle(JournalPageDoc page, DateOnly? tripStart)
    {
        var date = page.Elements
            .Select(e => e.DateLabel)
            .FirstOrDefault(label => DateOnly.TryParseExact(label, "yyyy-MM-dd", out _));
        if (date is null && tripStart is not null && page.DayNumber is > 0)
        {
            date = tripStart.Value.AddDays(page.DayNumber.Value - 1).ToString("yyyy-MM-dd");
        }

        var day = page.DayNumber is > 0 ? $"Day {page.DayNumber}" : "Day";
        return date is null ? day : $"{day} · {date}";
    }
}
