namespace Wegmarkerl.Businesslogic.Rules;

/// <summary>What the itinerary says about one day, with outbound and return facts folded in.</summary>
internal sealed record JournalDayView(
    JournalAutoFillDayFact Fact,
    bool Upcoming,
    IReadOnlyList<Guid> PhotoIds,
    JournalAutoFillTicketFact? Ticket)
{
    public string DayKey => Fact.DayId.ToString();
    public bool HasTicket => Ticket is not null;

    /// <summary>Photos are date-bound: an upcoming day shows none.</summary>
    public IReadOnlyList<Guid> VisiblePhotoIds => Upcoming ? [] : PhotoIds;
    public bool HasWeather => !Upcoming && Fact.HasWeather;
}

/// <summary>Puts elements into layout slots. Elements placed here carry the slot id and the slot rectangle.</summary>
internal static class JournalPagePlacement
{
    public const string PhotoFrame = "clean";

    private const int MaxTicketLabelLength = 60;
    private const int MaxTicketLineLength = 32;
    private const int MaxTicketTimeLength = 24;

    /// <summary>Generated content of a day in reading order: photos, map, stops, ticket, weather, then the starter note.</summary>
    public static IReadOnlyList<JournalElementDoc> DayContent(JournalDayView day, bool includeStarterNote)
    {
        var content = new List<JournalElementDoc>();
        content.AddRange(day.VisiblePhotoIds.Select(id => new JournalElementDoc
        {
            Id = NewId(),
            Type = "photo",
            AttachmentId = id.ToString(),
            Frame = PhotoFrame
        }));

        if (day.Fact.HasStops)
        {
            content.Add(new JournalElementDoc { Id = NewId(), Type = "map", DayId = day.DayKey });
            content.Add(Scoped("stops", day));
        }

        if (day.Ticket is { } ticket)
        {
            content.Add(TicketElement(ticket, day.Fact.ResolvedDate));
        }

        if (day.Fact.Weather is { } weather && day.HasWeather)
        {
            content.Add(WeatherElement(weather));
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

    public static JournalElementDoc LegacyNote(string text)
    {
        var note = Note(text);
        JournalLegacyNoteMarker.Mark(note);
        return note;
    }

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

    /// <summary>Adds generated content the page does not show yet (a photo by attachment, anything else by type), without moving anything.</summary>
    public static void AddMissingContent(JournalPageDoc page, JournalLayout layout, JournalDayView day)
    {
        var missing = DayContent(day, includeStarterNote: false)
            .Where(candidate => !page.Elements.Any(e => e.Type == candidate.Type
                && (candidate.Type != "photo" || e.AttachmentId == candidate.AttachmentId)))
            .ToList();
        FillFreeSlots(page, layout, missing);
    }

    /// <summary>Brings the weather the autopilot placed up to the day's latest snapshot, keeping its slot and geometry.</summary>
    public static void RefreshWeather(JournalPageDoc page, JournalDayView day)
    {
        if (day.Fact.Weather is not { } weather || !day.HasWeather)
        {
            return;
        }

        foreach (var element in page.Elements.Where(e => e.Type == "weather"))
        {
            CopyWeather(element, weather);
        }
    }

    /// <summary>Content the autopilot derives from the trip. It is rebuilt on a re-layout and never counts as the user's own.</summary>
    public static bool IsGenerated(JournalElementDoc element) =>
        element.Type is "gallery" or "stops" or "weather" or "photo" or "ticket"
        || (element.Type == "map" && element.DayId is not null)
        || (element.Type == "note" && string.IsNullOrWhiteSpace(element.Text));

    public static bool HasUserContent(JournalPageDoc page) => page.Elements.Any(e => !IsGenerated(e));

    private static JournalElementDoc WeatherElement(JournalAutoFillWeatherFact weather)
    {
        var element = new JournalElementDoc { Id = NewId(), Type = "weather", Unit = "C" };
        CopyWeather(element, weather);
        return element;
    }

    private static void CopyWeather(JournalElementDoc element, JournalAutoFillWeatherFact weather)
    {
        element.Condition = weather.Condition;
        element.TempHighC = weather.TempMaxC;
        element.TempLowC = weather.TempMinC;
        element.LocationLabel = weather.LocationLabel;
        element.DateLabel = weather.DateLabel;
    }

    private static JournalElementDoc TicketElement(JournalAutoFillTicketFact ticket, DateOnly? date) => new()
    {
        Id = NewId(),
        Type = "ticket",
        Mode = ticket.Mode,
        OriginLabel = Clip(ticket.FromLabel, MaxTicketLabelLength),
        DestinationLabel = Clip(ticket.ToLabel, MaxTicketLabelLength),
        Carrier = Clip(ticket.Carrier, MaxTicketLabelLength),
        LineNumber = Clip(ticket.LineNumber, MaxTicketLineLength),
        TimeLabel = Clip(ticket.DepartureTime?.ToString("HH:mm"), MaxTicketTimeLength),
        DateLabel = date?.ToString("yyyy-MM-dd")
    };

    private static string? Clip(string? value, int max)
    {
        var text = value?.Replace("\0", string.Empty).Trim();
        if (string.IsNullOrEmpty(text))
        {
            return null;
        }

        return text.Length <= max ? text : text[..max];
    }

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
