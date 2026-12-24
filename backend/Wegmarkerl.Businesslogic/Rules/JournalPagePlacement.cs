namespace Wegmarkerl.Businesslogic.Rules;

internal sealed record JournalDayView(
    JournalAutoFillDayFact Fact,
    bool Upcoming,
    IReadOnlyList<Guid> PhotoIds,
    JournalAutoFillDayFact? TicketDay)
{
    public string DayKey => Fact.DayId.ToString();
    public bool HasTicket => TicketDay is not null;

    public IReadOnlyList<Guid> VisiblePhotoIds => Upcoming ? [] : PhotoIds;
    public bool HasWeather => !Upcoming && Fact.HasWeather;
}

internal static class JournalPagePlacement
{
    public const string PhotoFrame = "clean";

    public static IReadOnlyList<JournalElementDoc> DayContent(JournalDayView day, bool includeStarterNote)
    {
        var content = new List<JournalElementDoc>();
        content.AddRange(day.VisiblePhotoIds.Select(id => new JournalElementDoc
        {
            Id = NewId(),
            Type = JournalElementTypes.Photo,
            AttachmentId = id.ToString(),
            Frame = PhotoFrame
        }));

        if (day.Fact.HasStops)
        {
            content.Add(new JournalElementDoc { Id = NewId(), Type = JournalElementTypes.Map, DayId = day.DayKey });
            content.Add(Scoped(JournalElementTypes.Stops, day));
        }

        if (day.TicketDay is { Ticket: { } ticket } ticketDay)
        {
            content.Add(TicketElement(ticket, ticketDay));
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
        Type = JournalElementTypes.Note,
        Text = text,
        FontScale = 1.0
    };

    public static JournalElementDoc LegacyNote(string text)
    {
        var note = Note(text);
        JournalLegacyNoteMarker.Mark(note);
        return note;
    }

    public static IReadOnlyList<JournalElementDoc> Stack(IReadOnlyList<JournalElementDoc> candidates)
    {
        for (var i = 0; i < candidates.Count; i++)
        {
            candidates[i].ZIndex = i + 1;
        }

        return candidates;
    }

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

    public static void AddMissingContent(JournalPageDoc page, JournalLayout layout, JournalDayView day)
    {
        var missing = DayContent(day, includeStarterNote: false)
            .Where(candidate => !page.Elements.Any(e => e.Type == candidate.Type
                && (candidate.Type != JournalElementTypes.Photo || e.AttachmentId == candidate.AttachmentId)))
            .ToList();
        FillFreeSlots(page, layout, missing);
    }

    public static void RefreshWeather(JournalPageDoc page, JournalDayView day)
    {
        if (day.Fact.Weather is not { } weather || !day.HasWeather)
        {
            return;
        }

        foreach (var element in page.Elements.Where(e => e.Type == JournalElementTypes.Weather))
        {
            CopyWeather(element, weather);
        }
    }

    public static bool IsGenerated(JournalElementDoc element) =>
        element.Type is JournalElementTypes.Gallery or JournalElementTypes.Stops or JournalElementTypes.Weather or JournalElementTypes.Photo or JournalElementTypes.Ticket
        || (element.Type == JournalElementTypes.Map && element.DayId is not null)
        || (element.Type == JournalElementTypes.Note && string.IsNullOrWhiteSpace(element.Text));

    public static bool HasUserContent(JournalPageDoc page) => page.Elements.Any(e => !IsGenerated(e));

    private static JournalElementDoc WeatherElement(JournalAutoFillWeatherFact weather)
    {
        var element = new JournalElementDoc { Id = NewId(), Type = JournalElementTypes.Weather, Unit = "C" };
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

    private static JournalElementDoc TicketElement(JournalAutoFillTicketFact ticket, JournalAutoFillDayFact day) => new()
    {
        Id = NewId(),
        Type = JournalElementTypes.Ticket,
        DayId = day.DayId.ToString(),
        Mode = ticket.Mode,
        OriginLabel = JournalText.Clip(ticket.FromLabel, JournalFieldLimits.LabelLength),
        DestinationLabel = JournalText.Clip(ticket.ToLabel, JournalFieldLimits.LabelLength),
        Carrier = JournalText.Clip(ticket.Carrier, JournalFieldLimits.LabelLength),
        LineNumber = JournalText.Clip(ticket.LineNumber, JournalFieldLimits.LineLength),
        TimeLabel = JournalText.Clip(ticket.DepartureTime?.ToString("HH:mm"), JournalFieldLimits.TimeLength),
        DateLabel = day.ResolvedDate is { } value ? JournalDates.Format(value) : null
    };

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
