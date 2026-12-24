namespace Wegmarkerl.Businesslogic.Rules;

internal static class JournalItineraryReconcile
{
    private const double TitleNoteX = 10;
    private const double TitleNoteY = 4;
    private const double TitleNoteW = 80;
    private const double TitleNoteH = 8;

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

            var date = OldDayDate(page, ctx.StartDate);
            var title = OldDayTitle(page, date);
            JournalRetiredDays.Mark(page, date);
            page.Kind = JournalPageKinds.Custom;
            page.DayId = null;
            page.DayNumber = null;
            if (page.Elements.Count < JournalDocumentValidator.MaxElementsPerPage)
            {
                page.Elements.Add(new JournalElementDoc
                {
                    Id = JournalPagePlacement.NewId(),
                    Type = JournalElementTypes.Note,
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

    private static DateOnly? OldDayDate(JournalPageDoc page, DateOnly? tripStart)
    {
        foreach (var element in page.Elements)
        {
            if (JournalDates.TryParse(element.DateLabel, out var labelled))
            {
                return labelled;
            }
        }

        return tripStart is { } start && page.DayNumber is > 0 and var number ? DateOfDay(start, number) : null;
    }

    private static DateOnly? DateOfDay(DateOnly tripStart, int number) =>
        number - 1 <= DateOnly.MaxValue.DayNumber - tripStart.DayNumber ? tripStart.AddDays(number - 1) : null;

    private static string OldDayTitle(JournalPageDoc page, DateOnly? date)
    {
        var day = page.DayNumber is > 0 ? $"Day {page.DayNumber}" : "Day";
        return date is null ? day : $"{day} · {JournalDates.Format(date.Value)}";
    }
}
