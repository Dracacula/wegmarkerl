using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Businesslogic.Rules;

public sealed record JournalShareView(
    JournalDocument Document,
    IReadOnlySet<Guid> AllowedImageIds,
    DateOnly? BeginsOn,
    IReadOnlyList<SharedJournalMarkerDto> Markers);

// The only filter on the share path.
public static class JournalShareDocument
{
    private const string LabelFront = "label";
    private const string PhotoFront = "photo";

    // shownCountryCodes: the stored opener can carry a country another trip unlocked, so stamps outside this set are dropped.
    public static JournalShareView Build(
        JournalDocument filled,
        IReadOnlyList<JournalAutoFillDayFact> days,
        IReadOnlyList<(Guid Id, Guid? DayId)> tripImages,
        DateOnly today,
        bool includeTickets = false,
        IReadOnlySet<string>? shownCountryCodes = null,
        Guid tripId = default,
        IReadOnlyList<JournalMarkerDoc>? bookMarkers = null)
    {
        var shownDayIds = ShownDayIds(days, today);
        var doc = JournalDocumentJson.Clone(filled);
        KeepShownContent(doc, shownDayIds, today, beforeStart: days.Count > 0 && shownDayIds.Count == 0);
        RemoveTicketsOfHiddenDays(doc.Pages, days.Select(d => d.DayId).Except(shownDayIds).ToHashSet());
        RemoveUnshownStamps(doc.Pages, shownCountryCodes);
        if (!includeTickets)
        {
            RemoveBookingRefs(doc.Pages);
        }

        var allowed = AllowedImages(doc.Pages, days, tripImages, today);
        foreach (var element in doc.Pages.SelectMany(p => p.Elements))
        {
            element.Fits = JournalPhotoFits.Remap(element.Fits, id => allowed.Contains(id) ? id : null);
        }

        return new JournalShareView(
            doc,
            allowed,
            doc.Pages.Any(p => p.Kind == JournalPageKinds.Day) ? null : BeginsOn(days, today),
            ShareableMarkers(bookMarkers ?? [], tripId, doc.Pages));
    }

    private static void KeepShownContent(JournalDocument doc, IReadOnlySet<Guid> shownDayIds, DateOnly today, bool beforeStart)
    {
        doc.RetiredStamps = null;
        doc.RetiredPages = null;
        doc.Pages = KeepShownPages(doc.Pages, shownDayIds, today, beforeStart);
        doc.Pages.ForEach(p => p.RetiredDay = null);
        DropLegacyNotes(doc.Pages);
        doc.GeneratedDayKeys = doc.GeneratedDayKeys.Where(k => k == JournalAutoFillRules.IntroKey || IsShown(k, shownDayIds)).ToList();
        doc.RemovedDayKeys = doc.RemovedDayKeys.Where(k => IsShown(k, shownDayIds)).ToList();
    }

    // An outbound or return day has no page: its ticket lies on the first or last day's page, which may be shown earlier.
    private static void RemoveTicketsOfHiddenDays(List<JournalPageDoc> pages, IReadOnlySet<Guid> hiddenDayIds)
    {
        foreach (var page in pages)
        {
            page.Elements.RemoveAll(e => e.Type == JournalElementTypes.Ticket
                && Guid.TryParse(e.DayId, out var dayId)
                && hiddenDayIds.Contains(dayId));
        }
    }

    private static void RemoveUnshownStamps(List<JournalPageDoc> pages, IReadOnlySet<string>? shownCountryCodes)
    {
        var shownCountries = (shownCountryCodes ?? new HashSet<string>())
            .Select(CountryCode.Normalize)
            .ToHashSet(StringComparer.Ordinal);
        foreach (var page in pages)
        {
            page.Elements.RemoveAll(e => e.Type == JournalElementTypes.Stamp
                && e.CountryCode is { } code
                && !shownCountries.Contains(CountryCode.Normalize(code)));
        }
    }

    private static void RemoveBookingRefs(List<JournalPageDoc> pages)
    {
        foreach (var element in pages.SelectMany(p => p.Elements))
        {
            element.BookingRef = null;
        }
    }

    private static HashSet<Guid> AllowedImages(
        List<JournalPageDoc> pages,
        IReadOnlyList<JournalAutoFillDayFact> days,
        IReadOnlyList<(Guid Id, Guid? DayId)> tripImages,
        DateOnly today)
    {
        var shareable = ShareableImages(days, tripImages, today);
        var allowed = new HashSet<Guid>();
        foreach (var element in pages.SelectMany(p => p.Elements))
        {
            allowed.UnionWith(JournalElementPhotos.Ids(element).Where(shareable.ContainsKey));
            if (element.Type == JournalElementTypes.Gallery)
            {
                AllowGallery(element, shareable, days, allowed);
            }
        }

        return allowed;
    }

    public static IReadOnlySet<Guid> ShownDayIds(IEnumerable<JournalAutoFillDayFact> days, DateOnly today) =>
        days.Where(d => !JournalAutoFillRules.IsUpcoming(d.ResolvedDate, today)).Select(d => d.DayId).ToHashSet();

    /// <summary>Trip images that no hidden day owns. An outbound or return day's photos show on the first or last day's page, so either day hiding them hides them.</summary>
    public static IReadOnlySet<Guid> ShareableImageIds(
        IReadOnlyList<JournalAutoFillDayFact> days,
        IReadOnlyList<(Guid Id, Guid? DayId)> tripImages,
        DateOnly today) =>
        ShareableImages(days, tripImages, today).Keys.ToHashSet();

    public static SharedJournalCoverDto BuildCover(JournalBookDocument? book, IReadOnlySet<Guid> shareableImageIds)
    {
        var cover = (book ?? JournalBookDocument.CreateDefault()).Cover ?? new JournalBookCoverDoc();
        var front = OrDefault(cover.Front, JournalCatalog.DefaultFront);
        Guid? photoId = null;
        if (front == PhotoFront && cover.PhotoAttachmentId is { } id)
        {
            if (shareableImageIds.Contains(id))
            {
                photoId = id;
            }
            else
            {
                front = LabelFront;
            }
        }

        return new SharedJournalCoverDto(
            cover.Title,
            cover.NameLine,
            OrDefault(cover.Linen, JournalCatalog.DefaultLinen),
            OrDefault(cover.Foil, JournalCatalog.DefaultFoil),
            OrDefault(cover.Emblem, JournalCatalog.DefaultEmblem),
            front,
            photoId,
            photoId is not null && cover.PhotoFit is { } fit ? new SharedPhotoFitDto(fit.X, fit.Y, fit.Zoom) : null);
    }

    private static List<SharedJournalMarkerDto> ShareableMarkers(
        IReadOnlyList<JournalMarkerDoc> markers,
        Guid tripId,
        IReadOnlyList<JournalPageDoc> keptPages)
    {
        var keptPageIds = keptPages.Select(p => p.Id).ToHashSet(StringComparer.Ordinal);
        return markers
            .Where(m => m.Anchor is { ChapterTripId: { } chapter } anchor
                && Guid.TryParse(chapter, out var id) && id == tripId
                && (anchor.PageId is null || keptPageIds.Contains(anchor.PageId)))
            .Select(m => new SharedJournalMarkerDto(
                m.Id, m.Kind, m.Anchor!.PageId, m.Edge, m.Offset, m.Colour, m.Text, m.X, m.Y, m.W, m.Rotation, m.Tint, m.Design, m.Header, m.Title))
            .ToList();
    }

    private static string OrDefault(string? value, string fallback) => string.IsNullOrEmpty(value) ? fallback : value;

    private static bool IsShown(string key, IReadOnlySet<Guid> shownDayIds) =>
        Guid.TryParse(key, out var id) && shownDayIds.Contains(id);

    /// <summary>
    /// The opener always stays. A custom page follows the visibility of the day page before it; before the trip has a shown day,
    /// only the opener stays. A retired day page can only hide more: until its date it hides itself and the custom pages behind it.
    /// </summary>
    private static List<JournalPageDoc> KeepShownPages(IEnumerable<JournalPageDoc> pages, IReadOnlySet<Guid> shownDayIds, DateOnly today, bool beforeStart)
    {
        var kept = new List<JournalPageDoc>();
        var hidden = beforeStart;
        foreach (var page in pages)
        {
            if (page.Kind == JournalPageKinds.Opener)
            {
                kept.Add(page);
            }
            else if (page.Kind == JournalPageKinds.Day)
            {
                hidden = !IsShown(page.DayId ?? string.Empty, shownDayIds);
                if (!hidden)
                {
                    kept.Add(page);
                }
            }
            else
            {
                hidden |= JournalRetiredDays.HidesFromLinks(page, today);
                if (!hidden)
                {
                    kept.Add(page);
                }
            }
        }

        return kept;
    }

    // Only a page emptied by dropping its private note goes; one that was already empty stays.
    private static void DropLegacyNotes(List<JournalPageDoc> pages)
    {
        pages.RemoveAll(page =>
        {
            var removed = page.Elements.RemoveAll(e => e.LegacyNote == JournalLegacyNoteMarks.Private);
            page.Elements.ForEach(e => e.LegacyNote = null);
            return removed > 0 && page.Kind == JournalPageKinds.Custom && page.Elements.Count == 0;
        });
    }

    private sealed record ShareableImage(Guid? RawDayId, Guid? EffectiveDayId);

    private static Dictionary<Guid, ShareableImage> ShareableImages(
        IReadOnlyList<JournalAutoFillDayFact> days,
        IReadOnlyList<(Guid Id, Guid? DayId)> tripImages,
        DateOnly today)
    {
        var factById = days.GroupBy(d => d.DayId).ToDictionary(g => g.Key, g => g.First());

        var result = new Dictionary<Guid, ShareableImage>();
        foreach (var (id, rawDayId) in tripImages)
        {
            if (rawDayId is null)
            {
                result[id] = new ShareableImage(null, null);
                continue;
            }

            if (!factById.TryGetValue(rawDayId.Value, out var raw))
            {
                continue;
            }

            var effective = factById[EffectiveDayId(days, raw.DayId)!.Value];
            if (!JournalAutoFillRules.IsUpcoming(raw.ResolvedDate, today)
                && !JournalAutoFillRules.IsUpcoming(effective.ResolvedDate, today))
            {
                result[id] = new ShareableImage(raw.DayId, effective.DayId);
            }
        }

        return result;
    }

    public static Guid? EffectiveDayId(IReadOnlyList<JournalAutoFillDayFact> days, Guid? rawDayId)
    {
        var raw = days.FirstOrDefault(d => d.DayId == rawDayId);
        if (raw is null)
        {
            return rawDayId;
        }

        return TripDayCalendar.Fold(
            raw.Kind,
            raw.DayId,
            days.Where(d => d.Kind == TripDayKind.Day).OrderBy(d => d.SortOrder).Select(d => d.DayId).ToList());
    }

    private static void AllowGallery(
        JournalElementDoc gallery,
        Dictionary<Guid, ShareableImage> shareable,
        IReadOnlyList<JournalAutoFillDayFact> days,
        HashSet<Guid> allowed)
    {
        if (gallery.Scope == "all")
        {
            allowed.UnionWith(shareable.Keys);
            return;
        }

        if (gallery.Scope != "day")
        {
            return;
        }

        var hasDayId = Guid.TryParse(gallery.DayId, out var dayId);
        foreach (var (id, image) in shareable)
        {
            var matches = hasDayId
                ? image.EffectiveDayId == dayId || image.RawDayId == dayId
                : gallery.DayNumber is { } number
                    && image.EffectiveDayId is { } effectiveId
                    && days.Any(d => d.DayId == effectiveId && d.DayNumber == number);
            if (matches)
            {
                allowed.Add(id);
            }
        }
    }

    private static DateOnly? BeginsOn(IReadOnlyList<JournalAutoFillDayFact> days, DateOnly today)
    {
        var first = days.Where(d => d.Kind == TripDayKind.Day).OrderBy(d => d.SortOrder).FirstOrDefault();
        return first?.ResolvedDate is { } date && date > today ? date : null;
    }
}
