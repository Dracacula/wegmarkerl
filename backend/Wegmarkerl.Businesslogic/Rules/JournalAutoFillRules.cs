using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Businesslogic.Rules;

/// <summary>
/// Ticket details of a day taken from its persisted leg. Every field is optional. There is deliberately no booking
/// reference: booking data is share-redacted elsewhere and must not reach the chapter document through auto-fill.
/// </summary>
public sealed record JournalAutoFillTicketFact(
    string? Mode = null,
    string? FromLabel = null,
    string? ToLabel = null,
    string? Carrier = null,
    string? LineNumber = null,
    TimeOnly? DepartureTime = null);

/// <summary>A day's stored weather as a journal weather element shows it: element condition, °C, date as yyyy-MM-dd.</summary>
public sealed record JournalAutoFillWeatherFact(
    string Condition,
    double TempMinC,
    double TempMaxC,
    string? LocationLabel,
    string DateLabel);

/// <param name="SortOrder">Position of the day in the itinerary.</param>
/// <param name="PhotoAttachmentIds">Image attachments owned by the day, its stops and its legs, oldest first.</param>
/// <param name="Ticket">Null when the day has no ticket.</param>
/// <param name="Weather">Null until a snapshot of the day's own date is stored.</param>
public sealed record JournalAutoFillDayFact(
    Guid DayId,
    TripDayKind Kind,
    DateOnly? ResolvedDate,
    int? DayNumber,
    int SortOrder,
    bool HasStops,
    IReadOnlyList<Guid> PhotoAttachmentIds,
    JournalAutoFillTicketFact? Ticket,
    JournalAutoFillWeatherFact? Weather)
{
    public bool HasWeather => Weather is not null;
    public int PhotoCount => PhotoAttachmentIds.Count;
    public bool HasPhotos => PhotoCount > 0;
    public bool HasTicket => Ticket is not null;
}

/// <param name="UnlockedCountryCodes">Unlocked country codes in itinerary order (day order, then stop order).</param>
/// <param name="MaxPages">Page limit of the chapter; defaults to <see cref="JournalDocumentValidator.MaxPages"/>.</param>
public sealed record JournalAutoFillContext(
    Guid TripId,
    DateOnly? StartDate,
    DateOnly? EndDate,
    DateOnly Today,
    IReadOnlyList<JournalAutoFillDayFact> Days,
    IReadOnlyList<string> UnlockedCountryCodes,
    string? LegacyNoteText = null,
    int? MaxPages = null)
{
    public int PageLimit => Math.Min(MaxPages ?? JournalDocumentValidator.MaxPages, JournalDocumentValidator.MaxPages);
}

public sealed record JournalAutoFillResult(
    JournalDocument Document,
    bool Changed);

/// <summary>
/// Pure, idempotent auto-fill and itinerary reconcile for a journal chapter: one opener page and one draft page per
/// trip day, filled by the chapter's fill mode, never touching a page the user arranged.
/// </summary>
public static class JournalAutoFillRules
{
    public const string IntroKey = "intro";

    private const string OpenerLayoutId = "opener.v1";
    private const string AssistLayoutId = "day-mix.v1";
    private const string SpillLayoutId = "diary.v1";

    public static bool IsUpcoming(DateOnly? dayDate, DateOnly today) => dayDate is null || dayDate > today;

    public static JournalAutoFillResult EnsureAutoFilled(
        JournalDocument? existingDocument,
        JournalAutoFillContext context)
    {
        var doc = existingDocument is null ? new JournalDocument() : JournalDocumentJson.Clone(existingDocument);
        doc.Version = JournalDocumentValidator.CurrentSchemaVersion;
        if (!JournalFillModes.All.Contains(doc.FillMode))
        {
            doc.FillMode = JournalFillModes.Autopilot;
        }

        var before = existingDocument is null ? null : JournalDocumentJson.Serialize(doc);

        JournalItineraryReconcile.RetireVanishedDays(doc, context);
        EnsureOpener(doc, context);
        FillDayPages(doc, BuildDayViews(context), context.PageLimit);
        JournalItineraryReconcile.ReorderDayPages(doc, context.Days
            .GroupBy(d => d.DayId.ToString())
            .ToDictionary(g => g.Key, g => g.First().SortOrder));
        JournalStampRules.CarryRetiredStamps(existingDocument, doc);

        return new JournalAutoFillResult(doc, before is null || before != JournalDocumentJson.Serialize(doc));
    }

    public static string ExtractPrimaryNoteText(JournalDocument? doc)
    {
        if (doc?.Pages is null)
        {
            return string.Empty;
        }

        foreach (var page in doc.Pages)
        {
            if (page.Elements is null)
            {
                continue;
            }

            foreach (var element in page.Elements)
            {
                if (element.Type == JournalElementTypes.Note && element.Text is not null)
                {
                    return element.Text;
                }
            }
        }

        return string.Empty;
    }

    private static void EnsureOpener(JournalDocument doc, JournalAutoFillContext context)
    {
        var opener = doc.Pages.FirstOrDefault(p => p.Kind == JournalPageKinds.Opener);

        if (!doc.GeneratedDayKeys.Contains(IntroKey))
        {
            if (context.PageLimit < 1)
            {
                return;
            }

            doc.GeneratedDayKeys.Add(IntroKey);
            if (opener is null)
            {
                CreateOpener(doc, context);
            }

            return;
        }

        if (opener is not null && doc.FillMode != JournalFillModes.Manual && opener.ArrangedBy == JournalArrangedBy.Auto)
        {
            AddStampWhenUnlocked(doc, opener, context);
        }
    }

    private static void CreateOpener(JournalDocument doc, JournalAutoFillContext context)
    {
        var layout = JournalCatalog.FindLayout(OpenerLayoutId)!;
        var (charsPerLine, maxLines) = JournalLegacyNoteSpill.CapacityOf(NoteSlotOf(layout));
        var (noteText, remainder) = JournalLegacyNoteSpill.SplitChunk(context.LegacyNoteText ?? string.Empty, charsPerLine, maxLines);

        var candidates = new List<JournalElementDoc>
        {
            new() { Id = JournalPagePlacement.NewId(), Type = JournalElementTypes.Map, Style = "taped" }
        };
        if (FirstUnlockedCountry(context) is { } code)
        {
            candidates.Add(Stamp(code));
        }

        candidates.Add(new JournalElementDoc
        {
            Id = JournalPagePlacement.NewId(),
            Type = JournalElementTypes.Stats,
            Style = "ledger",
            DistanceUnit = "km"
        });
        candidates.Add(JournalPagePlacement.LegacyNote(noteText));

        var opener = new JournalPageDoc
        {
            Id = JournalPagePlacement.NewId(),
            Kind = JournalPageKinds.Opener,
            LayoutId = layout.Id,
            ArrangedBy = JournalArrangedBy.Auto
        };
        JournalPagePlacement.FillFreeSlots(opener, layout, JournalPagePlacement.Stack(candidates));
        doc.Pages.Insert(0, opener);

        SpillRemainingNote(doc, remainder, context.PageLimit);
    }

    private static void SpillRemainingNote(JournalDocument doc, string remainder, int pageLimit)
    {
        var layout = JournalCatalog.FindLayout(SpillLayoutId)!;
        var (charsPerLine, maxLines) = JournalLegacyNoteSpill.CapacityOf(NoteSlotOf(layout));
        var insertAt = 1;

        while (!string.IsNullOrEmpty(remainder) && doc.Pages.Count < pageLimit)
        {
            var (chunk, next) = JournalLegacyNoteSpill.SplitChunk(remainder, charsPerLine, maxLines);
            var page = new JournalPageDoc
            {
                Id = JournalPagePlacement.NewId(),
                Kind = JournalPageKinds.Custom,
                LayoutId = layout.Id,
                ArrangedBy = JournalArrangedBy.User
            };
            JournalPagePlacement.FillFreeSlots(page, layout, [JournalPagePlacement.LegacyNote(chunk)]);
            doc.Pages.Insert(insertAt++, page);
            remainder = next;
        }
    }

    private static void AddStampWhenUnlocked(JournalDocument doc, JournalPageDoc opener, JournalAutoFillContext context)
    {
        var layout = JournalCatalog.FindLayout(opener.LayoutId);
        if (layout is null || FirstUnlockedCountry(context) is not { } code)
        {
            return;
        }

        var alreadyStamped = opener.Elements.Any(e => e.Type == JournalElementTypes.Stamp)
            || doc.Pages.SelectMany(p => p.Elements).Any(e =>
                e.Type == JournalElementTypes.Stamp && string.Equals(e.CountryCode, code, StringComparison.OrdinalIgnoreCase));
        if (alreadyStamped)
        {
            return;
        }

        JournalPagePlacement.FillFreeSlots(opener, layout, [Stamp(code)]);
    }

    private static void FillDayPages(JournalDocument doc, IReadOnlyList<JournalDayView> days, int pageLimit)
    {
        var generated = new HashSet<string>(doc.GeneratedDayKeys, StringComparer.Ordinal);
        var removed = new HashSet<string>(doc.RemovedDayKeys, StringComparer.Ordinal);

        foreach (var day in days)
        {
            var key = day.DayKey;
            if (removed.Contains(key))
            {
                continue;
            }

            var page = doc.Pages.FirstOrDefault(p => p.Kind == JournalPageKinds.Day && p.DayId == key);
            if (page is not null)
            {
                if (generated.Add(key))
                {
                    doc.GeneratedDayKeys.Add(key);
                }

                UpdateExistingPage(doc.FillMode, page, day);
                continue;
            }

            if (generated.Contains(key) || doc.Pages.Count >= pageLimit)
            {
                continue;
            }

            doc.Pages.Add(NewDayPage(doc.FillMode, day));
            doc.GeneratedDayKeys.Add(key);
            generated.Add(key);
        }
    }

    private static JournalPageDoc NewDayPage(string mode, JournalDayView day)
    {
        var page = new JournalPageDoc
        {
            Id = JournalPagePlacement.NewId(),
            DayId = day.DayKey,
            DayNumber = day.Fact.DayNumber,
            Kind = JournalPageKinds.Day,
            ArrangedBy = mode == JournalFillModes.Manual ? JournalArrangedBy.User : JournalArrangedBy.Auto
        };

        if (mode != JournalFillModes.Manual)
        {
            FillDraft(page, mode, day);
        }

        return page;
    }

    private static void FillDraft(JournalPageDoc page, string mode, JournalDayView day)
    {
        var layoutId = mode == JournalFillModes.Autopilot ? ChooseLayout(day) : AssistLayoutId;
        var layout = JournalCatalog.FindLayout(layoutId)!;
        page.LayoutId = layout.Id;
        JournalPagePlacement.FillFreeSlots(page, layout, JournalPagePlacement.DayContent(day, includeStarterNote: true));
    }

    private static void UpdateExistingPage(string mode, JournalPageDoc page, JournalDayView day)
    {
        if (mode == JournalFillModes.Manual || page.ArrangedBy != JournalArrangedBy.Auto)
        {
            return;
        }

        // An empty, layout-less page that is still auto-arranged is a restored page: fill it where it stands.
        if (page.LayoutId is null && page.Elements.Count == 0)
        {
            FillDraft(page, mode, day);
            return;
        }

        if (mode == JournalFillModes.Autopilot && page.LayoutId is not null)
        {
            var target = ChooseLayout(day);
            if (target != page.LayoutId)
            {
                page.Elements.RemoveAll(e => e.Type == JournalElementTypes.Photo);
                JournalPagePlacement.ApplyLayout(page, JournalCatalog.FindLayout(target)!);
            }
        }

        var layout = JournalCatalog.FindLayout(page.LayoutId);
        if (layout is not null)
        {
            JournalPagePlacement.AddMissingContent(page, layout, day);
        }

        JournalPagePlacement.RefreshWeather(page, day);
    }

    private static string ChooseLayout(JournalDayView day) =>
        JournalCatalog.ChooseAutopilotLayout(day.VisiblePhotoIds.Count, day.Fact.HasStops, day.HasTicket);

    /// <summary>Day-kind days and distinct-date transit days with content get a page; outbound and return fold into the first and last day.</summary>
    private static List<JournalDayView> BuildDayViews(JournalAutoFillContext context)
    {
        var ordered = context.Days.OrderBy(d => d.SortOrder).ToList();
        var dayKindDays = ordered.Where(d => d.Kind == TripDayKind.Day).ToList();
        var dayKindDates = dayKindDays.Where(d => d.ResolvedDate.HasValue).Select(d => d.ResolvedDate!.Value).ToHashSet();
        var firstId = dayKindDays.FirstOrDefault()?.DayId;
        var lastId = dayKindDays.LastOrDefault()?.DayId;
        var outbound = ordered.Where(d => d.Kind == TripDayKind.Outbound).ToList();
        var returns = ordered.Where(d => d.Kind == TripDayKind.Return).ToList();

        IEnumerable<JournalAutoFillDayFact> outboundFor(JournalAutoFillDayFact d) => d.DayId == firstId ? outbound : [];
        IEnumerable<JournalAutoFillDayFact> returnsFor(JournalAutoFillDayFact d) => d.DayId == lastId ? returns : [];

        var views = new List<JournalDayView>();
        foreach (var day in ordered)
        {
            var eligible = day.Kind == TripDayKind.Day
                || (day.Kind == TripDayKind.Transit
                    && (day.HasStops || day.HasPhotos)
                    && day.ResolvedDate.HasValue
                    && !dayKindDates.Contains(day.ResolvedDate.Value));
            if (!eligible)
            {
                continue;
            }

            var folded = new[] { day }.Concat(outboundFor(day)).Concat(returnsFor(day)).ToList();

            var photoOrder = outboundFor(day).Concat([day]).Concat(returnsFor(day));
            views.Add(new JournalDayView(
                day,
                IsUpcoming(day.ResolvedDate, context.Today),
                photoOrder.SelectMany(f => f.PhotoAttachmentIds).ToList(),
                folded.Select(f => f.Ticket).FirstOrDefault(t => t is not null)));
        }

        return views;
    }

    private static string? FirstUnlockedCountry(JournalAutoFillContext context) =>
        context.UnlockedCountryCodes
            .Select(c => CountryCode.TryParse(c, out var code) ? code : null)
            .FirstOrDefault(c => c is not null);

    private static JournalElementDoc Stamp(string countryCode) => new()
    {
        Id = JournalPagePlacement.NewId(),
        Type = JournalElementTypes.Stamp,
        CountryCode = countryCode
    };

    private static JournalLayoutSlot NoteSlotOf(JournalLayout layout) =>
        layout.Slots.First(s => s.Accepts.Contains(JournalElementTypes.Note));
}
