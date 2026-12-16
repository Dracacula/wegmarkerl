using Wegmarkerl.Entities;
using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Businesslogic.Rules;

public sealed record ShareScopeProjection(
    Guid? CoverAttachmentId,
    string? GeneralNotes,
    IReadOnlyList<ProjectedDay> Days,
    IReadOnlyList<Attachment> TripAttachments);

public sealed record ProjectedDay(
    TripDay Day,
    string? Notes,
    IReadOnlyList<ProjectedStop> Stops,
    IReadOnlyList<ProjectedLeg> Legs,
    IReadOnlyList<Attachment> DayAttachments);

public sealed record ProjectedStop(
    TripStop Stop,
    string? Notes,
    string? BookingRef,
    IReadOnlyList<Attachment> Attachments);

public sealed record ProjectedLeg(
    TravelLeg Leg,
    string? BookingRef);

public static class ShareScopeRules
{
    public static bool IsActive(ShareLink share, DateTimeOffset now)
    {
        if (share.RevokedAt.HasValue)
        {
            return false;
        }

        if (share.ExpiresAt.HasValue && share.ExpiresAt.Value <= now)
        {
            return false;
        }

        return true;
    }

    public static bool IsTicketKind(AttachmentKind kind) =>
        kind is AttachmentKind.TicketPdf or AttachmentKind.TicketImage or AttachmentKind.Link;

    public static ShareScopeProjection Project(Trip trip, ShareLink share)
    {
        var scopedDaySet = share.ScopedDayIds.ToHashSet();
        var scopedStopSet = share.ScopedStopIds.ToHashSet();

        var orderedDays = trip.Days.OrderBy(d => d.SortOrder).ToList();
        var projectedDays = new List<ProjectedDay>();

        var allAttachments = trip.Attachments
            .Where(a => share.IncludeTickets || !IsTicketKind(a.Kind))
            .ToList();

        foreach (var day in orderedDays)
        {
            var orderedStops = day.Stops.OrderBy(s => s.SortOrder).ToList();
            List<TripStop> includedStops;

            switch (share.ScopeType)
            {
                case ShareScopeType.FullTrip:
                    includedStops = orderedStops;
                    break;
                case ShareScopeType.Days:
                    if (!scopedDaySet.Contains(day.Id))
                    {
                        continue;
                    }
                    includedStops = orderedStops;
                    break;
                case ShareScopeType.Stops:
                    includedStops = orderedStops.Where(s => scopedStopSet.Contains(s.Id)).ToList();
                    if (includedStops.Count == 0)
                    {
                        continue;
                    }
                    break;
                case ShareScopeType.Journal:
                default:
                    continue;
            }

            var includedStopIds = includedStops.Select(s => s.Id).ToHashSet();

            var projectedStops = includedStops.Select(stop =>
            {
                var notes = stop.IsPrivateNotes && !share.IncludePrivateNotes ? null : stop.Notes;
                var bookingRef = share.IncludeTickets ? stop.BookingRef : null;
                var stopAttachments = allAttachments
                    .Where(a => a.OwnerType == AttachmentOwnerType.Stop && a.OwnerId == stop.Id)
                    .ToList();
                return new ProjectedStop(stop, notes, bookingRef, stopAttachments);
            }).ToList();

            var stopIndex = includedStops.Select((s, i) => (s.Id, i)).ToDictionary(x => x.Id, x => x.i);
            var projectedLegs = day.Legs
                .Where(l => includedStopIds.Contains(l.FromStopId) && includedStopIds.Contains(l.ToStopId))
                .OrderBy(l => stopIndex.TryGetValue(l.FromStopId, out var idx) ? idx : int.MaxValue)
                .Select(l => new ProjectedLeg(l, share.IncludeTickets ? l.BookingRef : null))
                .ToList();

            var dayAttachments = share.ScopeType == ShareScopeType.Stops
                ? []
                : allAttachments
                    .Where(a => a.OwnerType == AttachmentOwnerType.Day && a.OwnerId == day.Id)
                    .ToList();

            var dayNotes = share.ScopeType == ShareScopeType.Stops ? null : day.Notes;

            projectedDays.Add(new ProjectedDay(day, dayNotes, projectedStops, projectedLegs, dayAttachments));
        }

        var tripAttachments = share.ScopeType == ShareScopeType.FullTrip
            ? allAttachments.Where(a => a.OwnerType == AttachmentOwnerType.Trip && a.OwnerId == trip.Id).ToList()
            : [];

        var coverAttachmentId = share.ScopeType == ShareScopeType.FullTrip &&
            trip.CoverAttachmentId.HasValue &&
            allAttachments.Any(a => a.Id == trip.CoverAttachmentId.Value)
                ? trip.CoverAttachmentId
                : null;
        var generalNotes = share.ScopeType == ShareScopeType.FullTrip ? trip.GeneralNotes : null;

        return new ShareScopeProjection(coverAttachmentId, generalNotes, projectedDays, tripAttachments);
    }

    public static bool CanAccessAttachment(
        Trip trip,
        ShareLink share,
        Attachment attachment,
        DateTimeOffset now,
        string? journalChapterDocumentJson = null,
        DateOnly? today = null)
    {
        if (!IsActive(share, now))
        {
            return false;
        }

        if (attachment.TripId != trip.Id || share.TripId != trip.Id)
        {
            return false;
        }

        if (share.ScopeType == ShareScopeType.Journal)
        {
            return CanAccessJournalAttachment(trip, share, attachment, now, journalChapterDocumentJson, today);
        }

        if (!share.IncludeTickets && IsTicketKind(attachment.Kind))
        {
            return false;
        }

        var projection = Project(trip, share);
        var visibleDayIds = projection.Days.Select(d => d.Day.Id).ToHashSet();
        var visibleStopIds = projection.Days.SelectMany(d => d.Stops).Select(s => s.Stop.Id).ToHashSet();
        var visibleLegIds = projection.Days.SelectMany(d => d.Legs).Select(l => l.Leg.Id).ToHashSet();

        return attachment.OwnerType switch
        {
            AttachmentOwnerType.Trip => share.ScopeType == ShareScopeType.FullTrip && attachment.OwnerId == trip.Id,
            AttachmentOwnerType.Day => share.ScopeType != ShareScopeType.Stops && visibleDayIds.Contains(attachment.OwnerId),
            AttachmentOwnerType.Stop => visibleStopIds.Contains(attachment.OwnerId),
            AttachmentOwnerType.Leg => visibleLegIds.Contains(attachment.OwnerId),
            _ => false
        };
    }

    private sealed record JournalDayMeta(TripDay Day, int? DayNumber, DateOnly? ResolvedDate);

    private static bool CanAccessJournalAttachment(
        Trip trip,
        ShareLink share,
        Attachment attachment,
        DateTimeOffset now,
        string? journalChapterDocumentJson,
        DateOnly? today)
    {
        if (attachment.Kind != AttachmentKind.Image)
        {
            return false;
        }

        var hasTripDates = trip.StartDate.HasValue || trip.EndDate.HasValue;
        var effectiveToday = today ?? DateOnly.FromDateTime(now.UtcDateTime);
        if (hasTripDates && !AtlasRules.IsTripStarted(trip.StartDate, trip.EndDate, effectiveToday))
        {
            return false;
        }

        var isTripOver = AtlasRules.IsTripOver(trip.StartDate, trip.EndDate, effectiveToday);
        var isActiveFiltering = hasTripDates && !isTripOver;

        var orderedDays = trip.Days
            .OrderBy(d => d.SortOrder)
            .ThenBy(d => d.Id)
            .ToList();

        var dayMetaById = new Dictionary<Guid, JournalDayMeta>(orderedDays.Count);
        var stopDayById = new Dictionary<Guid, Guid>();
        var legDayById = new Dictionary<Guid, Guid>();
        Guid? firstDayId = null;
        Guid? lastDayId = null;
        var dayOrdinal = 0;

        foreach (var day in orderedDays)
        {
            int? dayNumber = null;
            if (day.Kind == TripDayKind.Day)
            {
                dayOrdinal++;
                dayNumber = dayOrdinal;
                firstDayId ??= day.Id;
                lastDayId = day.Id;
            }

            var resolvedDate = AtlasRules.ResolveDayDate(trip.StartDate, trip.EndDate, day.Kind, day.Date, dayNumber);
            dayMetaById[day.Id] = new JournalDayMeta(day, dayNumber, resolvedDate);

            foreach (var stop in day.Stops)
            {
                stopDayById[stop.Id] = day.Id;
            }

            foreach (var leg in day.Legs)
            {
                legDayById[leg.Id] = day.Id;
            }
        }

        var startedDayIds = dayMetaById.Values
            .Where(m => !isActiveFiltering || (m.ResolvedDate.HasValue && m.ResolvedDate.Value <= effectiveToday))
            .Select(m => m.Day.Id)
            .ToHashSet();

        Guid? rawDayId = attachment.OwnerType switch
        {
            AttachmentOwnerType.Day => dayMetaById.ContainsKey(attachment.OwnerId) ? attachment.OwnerId : null,
            AttachmentOwnerType.Stop => stopDayById.TryGetValue(attachment.OwnerId, out var sid) ? sid : null,
            AttachmentOwnerType.Leg => legDayById.TryGetValue(attachment.OwnerId, out var lid) ? lid : null,
            _ => null
        };

        if (isActiveFiltering && rawDayId.HasValue && !startedDayIds.Contains(rawDayId.Value))
        {
            return false;
        }

        // Owner dynamic journal link authorizes all started/completed (or trip-level) Image attachments on the trip.
        if (!share.JournalChapterId.HasValue)
        {
            return true;
        }

        // Editor personal journal link authorizes only images referenced by a photo element or matched by an active gallery element.
        var doc = JournalDocumentJson.TryDeserialize(journalChapterDocumentJson);
        if (doc?.Pages is null)
        {
            return false;
        }

        Guid? effectiveDayId = rawDayId;
        if (rawDayId.HasValue && dayMetaById.TryGetValue(rawDayId.Value, out var imgDayMeta))
        {
            if (imgDayMeta.Day.Kind == TripDayKind.Outbound && firstDayId.HasValue)
            {
                effectiveDayId = firstDayId.Value;
            }
            else if (imgDayMeta.Day.Kind == TripDayKind.Return && lastDayId.HasValue)
            {
                effectiveDayId = lastDayId.Value;
            }
        }

        int? effectiveDayNumber = effectiveDayId.HasValue && dayMetaById.TryGetValue(effectiveDayId.Value, out var effMeta)
            ? effMeta.DayNumber
            : null;

        foreach (var page in doc.Pages)
        {
            if (page?.Elements is null)
            {
                continue;
            }

            foreach (var element in page.Elements)
            {
                if (element is null)
                {
                    continue;
                }

                if (string.Equals(element.Type, "photo", StringComparison.Ordinal))
                {
                    if (Guid.TryParse(element.AttachmentId, out var photoAttachmentId) &&
                        photoAttachmentId == attachment.Id)
                    {
                        return true;
                    }
                }
                else if (string.Equals(element.Type, "gallery", StringComparison.Ordinal))
                {
                    if (string.Equals(element.Scope, "all", StringComparison.Ordinal))
                    {
                        return true;
                    }

                    if (string.Equals(element.Scope, "day", StringComparison.Ordinal))
                    {
                        if (Guid.TryParse(element.DayId, out var galleryDayId))
                        {
                            if ((effectiveDayId.HasValue && effectiveDayId.Value == galleryDayId) ||
                                (rawDayId.HasValue && rawDayId.Value == galleryDayId))
                            {
                                return true;
                            }
                        }
                        else if (element.DayNumber.HasValue &&
                                 effectiveDayNumber.HasValue &&
                                 effectiveDayNumber.Value == element.DayNumber.Value)
                        {
                            return true;
                        }
                    }
                }
            }
        }

        return false;
    }
}
