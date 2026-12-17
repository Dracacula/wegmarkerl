namespace Wegmarkerl.Businesslogic.Rules;

/// <summary>What the itinerary says about one day, with outbound and return facts folded in and date-bound content already gated.</summary>
internal sealed record JournalDayView(
    JournalAutoFillDayFact Fact,
    bool Upcoming,
    int PhotoCount,
    bool HasTicket)
{
    public string DayKey => Fact.DayId.ToString();
    public int VisiblePhotoCount => Upcoming ? 0 : PhotoCount;
    public bool HasGallery => VisiblePhotoCount > 0;
    public bool HasWeather => !Upcoming && Fact.HasWeather;
}

/// <summary>Puts elements into layout slots. Elements placed here carry the slot id and the slot rectangle.</summary>
internal static class JournalPagePlacement
{
    public static IReadOnlyList<JournalElementDoc> DayContent(JournalDayView day, bool includeStarterNote)
    {
        var content = new List<JournalElementDoc>();
        if (day.HasGallery)
        {
            content.Add(Scoped("gallery", day));
        }

        if (day.Fact.HasStops)
        {
            content.Add(Scoped("stops", day));
        }

        if (day.HasWeather)
        {
            content.Add(new JournalElementDoc
            {
                Id = NewId(),
                Type = "weather",
                Unit = "C",
                DateLabel = day.Fact.ResolvedDate?.ToString("yyyy-MM-dd")
            });
        }

        if (includeStarterNote)
        {
            content.Add(Note(string.Empty));
        }

        return Stack(content);
    }

    public static JournalElementDoc Note(string text) => new()
    {
        Id = NewId(),
        Type = "note",
        Text = text,
        FontScale = 1.0
    };

    /// <summary>Candidates are stacked in the order given; the slot assignment reads them in that order.</summary>
    public static IReadOnlyList<JournalElementDoc> Stack(IReadOnlyList<JournalElementDoc> candidates)
    {
        for (var i = 0; i < candidates.Count; i++)
        {
            candidates[i].ZIndex = i + 1;
        }

        return candidates;
    }

    /// <summary>Adds each candidate to the first free slot that accepts it. Candidates without a free slot are not added.</summary>
    public static void FillFreeSlots(JournalPageDoc page, JournalLayout layout, IReadOnlyList<JournalElementDoc> candidates)
    {
        var usedSlots = page.Elements.Where(e => e.SlotId is not null).Select(e => e.SlotId!).ToHashSet(StringComparer.Ordinal);
        var freeSlots = layout.Slots.Where(s => !usedSlots.Contains(s.Id)).ToList();
        if (freeSlots.Count == 0 || candidates.Count == 0)
        {
            return;
        }

        var assignment = JournalCatalog.AssignElementsToSlots(
            new JournalLayout(layout.Id, layout.Name, layout.Internal, freeSlots),
            candidates);
        var nextZ = page.Elements.Select(e => e.ZIndex).DefaultIfEmpty(0).Max();

        foreach (var candidate in candidates)
        {
            if (!assignment.TryGetValue(candidate.Id, out var slotId) ||
                page.Elements.Count >= JournalDocumentValidator.MaxElementsPerPage)
            {
                continue;
            }

            Snap(candidate, freeSlots.Single(s => s.Id == slotId));
            candidate.ZIndex = ++nextZ;
            page.Elements.Add(candidate);
        }
    }

    /// <summary>
    /// Moves the page's existing elements into the layout's slots in reading order. Content the autopilot generated
    /// and that no slot takes any more is dropped; anything else keeps its geometry and loses its slot id.
    /// </summary>
    public static void ApplyLayout(JournalPageDoc page, JournalLayout layout)
    {
        var assignment = JournalCatalog.AssignElementsToSlots(layout, page.Elements);
        foreach (var element in page.Elements.ToList())
        {
            if (assignment.TryGetValue(element.Id, out var slotId))
            {
                Snap(element, layout.Slots.Single(s => s.Id == slotId));
            }
            else if (IsGenerated(element))
            {
                page.Elements.Remove(element);
            }
            else
            {
                element.SlotId = null;
            }
        }

        page.LayoutId = layout.Id;
    }

    /// <summary>Adds generated content types the page does not show yet, without moving anything.</summary>
    public static void AddMissingContent(JournalPageDoc page, JournalLayout layout, JournalDayView day)
    {
        var missing = DayContent(day, includeStarterNote: false)
            .Where(candidate => page.Elements.All(e => e.Type != candidate.Type))
            .ToList();
        FillFreeSlots(page, layout, missing);
    }

    public static bool IsGenerated(JournalElementDoc element) =>
        element.Type is "gallery" or "stops" or "weather"
        || (element.Type == "note" && string.IsNullOrWhiteSpace(element.Text));

    public static bool HasUserContent(JournalPageDoc page) => page.Elements.Any(e => !IsGenerated(e));

    private static void Snap(JournalElementDoc element, JournalLayoutSlot slot)
    {
        element.SlotId = slot.Id;
        element.X = slot.X;
        element.Y = slot.Y;
        element.W = slot.W;
        element.H = slot.H;
        element.Rotation = 0;
    }

    private static JournalElementDoc Scoped(string type, JournalDayView day) => new()
    {
        Id = NewId(),
        Type = type,
        Scope = "day",
        DayId = day.DayKey,
        DayNumber = day.Fact.DayNumber
    };

    public static string NewId() => Guid.NewGuid().ToString();
}
