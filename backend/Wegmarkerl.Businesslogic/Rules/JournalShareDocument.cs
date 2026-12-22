using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Businesslogic.Rules;

public sealed record JournalShareView(
    JournalDocument Document,
    IReadOnlySet<Guid> AllowedImageIds,
    DateOnly? BeginsOn,
    IReadOnlyList<SharedJournalMarkerDto> Markers);

/// <summary>
/// What a share link may show of a chapter. Pure and the only filter on the share path: pages of upcoming or undated
/// days (and the custom pages that follow them) are dropped, and only images the remaining pages can show stay
/// downloadable. Every share consumer (payload and attachment access) derives from the same view.
/// </summary>
public static class JournalShareDocument
{
    private const string LabelFront = "label";
    private const string PhotoFront = "photo";

    /// <param name="tripImages">Every image of the trip with the day that owns it (null for trip-level images).</param>
    /// <param name="includeTickets">Booking references are removed from every element unless the link includes tickets.</param>
    /// <param name="tripId">The shared trip; only book markers anchored to it are kept.</param>
    /// <param name="bookMarkers">The markers of the book owner's book. Front-matter markers are dropped, and a marker on a page the link does not show is dropped with it.</param>
    /// <param name="shownCountryCodes">Countries of the stops on shown days. A stamp of any other country is dropped from every kept page, the opener included, because the stored opener can carry a country another trip unlocked. Null means none.</param>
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
        doc.RetiredStamps = null;
        doc.Pages = KeepShownPages(doc.Pages, shownDayIds, today, beforeStart: days.Count > 0 && shownDayIds.Count == 0);
        doc.Pages.ForEach(p => p.RetiredDay = null);
        DropLegacyNotes(doc.Pages);
        doc.GeneratedDayKeys = doc.GeneratedDayKeys.Where(k => k == JournalAutoFillRules.IntroKey || IsShown(k, shownDayIds)).ToList();
        doc.RemovedDayKeys = doc.RemovedDayKeys.Where(k => IsShown(k, shownDayIds)).ToList();

        var shownCountries = (shownCountryCodes ?? new HashSet<string>())
            .Select(c => c.Trim().ToUpperInvariant())
            .ToHashSet(StringComparer.Ordinal);
        foreach (var page in doc.Pages)
        {
            page.Elements.RemoveAll(e => e.Type == "stamp"
                && e.CountryCode is { } code
                && !shownCountries.Contains(code.Trim().ToUpperInvariant()));
        }

        if (!includeTickets)
        {
            foreach (var element in doc.Pages.SelectMany(p => p.Elements))
            {
                element.BookingRef = null;
            }
        }

        var shareable = ShareableImages(days, tripImages, today);
        var allowed = new HashSet<Guid>();
        foreach (var element in doc.Pages.SelectMany(p => p.Elements))
        {
            switch (element.Type)
            {
                case "photo":
                    AllowIfShareable(element.AttachmentId, shareable, allowed);
                    break;
                case "photo-strip":
                    foreach (var id in element.AttachmentIds ?? [])
                    {
                        AllowIfShareable(id, shareable, allowed);
                    }

                    break;
                case "gallery":
                    AllowGallery(element, shareable, days, allowed);
                    break;
            }
        }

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

    /// <summary>Ids of the days a link may show: dated, and not after today.</summary>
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

    /// <summary>Legacy-note elements never reach a link. A custom page left empty by that was a spill page, so it goes too; pages that were already empty stay.</summary>
    private static void DropLegacyNotes(List<JournalPageDoc> pages)
    {
        pages.RemoveAll(page =>
        {
            var removed = page.Elements.RemoveAll(e => e.LegacyNote == true);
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

    /// <summary>The day whose page shows an image: an outbound day folds into the first day, a return day into the last.</summary>
    public static Guid? EffectiveDayId(IReadOnlyList<JournalAutoFillDayFact> days, Guid? rawDayId)
    {
        var raw = days.FirstOrDefault(d => d.DayId == rawDayId);
        if (raw is null)
        {
            return rawDayId;
        }

        var dayKindFacts = days.Where(d => d.Kind == TripDayKind.Day).OrderBy(d => d.SortOrder).ToList();
        return raw.Kind switch
        {
            TripDayKind.Outbound when dayKindFacts.Count > 0 => dayKindFacts[0].DayId,
            TripDayKind.Return when dayKindFacts.Count > 0 => dayKindFacts[^1].DayId,
            _ => raw.DayId
        };
    }

    private static void AllowIfShareable(string? rawId, Dictionary<Guid, ShareableImage> shareable, HashSet<Guid> allowed)
    {
        if (Guid.TryParse(rawId, out var id) && shareable.ContainsKey(id))
        {
            allowed.Add(id);
        }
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

    /// <summary>The first day's date, only while it is still ahead; a finished or undated trip has no start to announce.</summary>
    private static DateOnly? BeginsOn(IReadOnlyList<JournalAutoFillDayFact> days, DateOnly today)
    {
        var first = days.Where(d => d.Kind == TripDayKind.Day).OrderBy(d => d.SortOrder).FirstOrDefault();
        return first?.ResolvedDate is { } date && date > today ? date : null;
    }
}
