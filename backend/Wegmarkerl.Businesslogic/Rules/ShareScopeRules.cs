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

        var allAttachments = trip.Attachments
            .Where(a => share.IncludeTickets || !IsTicketKind(a.Kind))
            .ToList();

        var projectedDays = new List<ProjectedDay>();
        foreach (var day in trip.Days.OrderBy(d => d.SortOrder))
        {
            if (StopsInScope(day, share.ScopeType, scopedDaySet, scopedStopSet) is { } includedStops)
            {
                projectedDays.Add(ProjectDay(day, includedStops, share, allAttachments));
            }
        }

        var isFullTrip = share.ScopeType == ShareScopeType.FullTrip;
        var tripAttachments = isFullTrip ? OwnedBy(allAttachments, AttachmentOwnerType.Trip, trip.Id) : [];
        var coverAttachmentId = isFullTrip &&
            trip.CoverAttachmentId.HasValue &&
            allAttachments.Any(a => a.Id == trip.CoverAttachmentId.Value)
                ? trip.CoverAttachmentId
                : null;
        var generalNotes = isFullTrip ? trip.GeneralNotes : null;

        return new ShareScopeProjection(coverAttachmentId, generalNotes, projectedDays, tripAttachments);
    }

    // Null hides the whole day; any scope without its own case must hide everything.
    private static List<TripStop>? StopsInScope(
        TripDay day,
        ShareScopeType scope,
        HashSet<Guid> scopedDayIds,
        HashSet<Guid> scopedStopIds)
    {
        var orderedStops = day.Stops.OrderBy(s => s.SortOrder);
        switch (scope)
        {
            case ShareScopeType.FullTrip:
                return orderedStops.ToList();
            case ShareScopeType.Days:
                return scopedDayIds.Contains(day.Id) ? orderedStops.ToList() : null;
            case ShareScopeType.Stops:
                var scoped = orderedStops.Where(s => scopedStopIds.Contains(s.Id)).ToList();
                return scoped.Count == 0 ? null : scoped;
            default:
                return null;
        }
    }

    private static ProjectedDay ProjectDay(
        TripDay day,
        List<TripStop> includedStops,
        ShareLink share,
        List<Attachment> allAttachments)
    {
        var includedStopIds = includedStops.Select(s => s.Id).ToHashSet();

        var projectedStops = includedStops.Select(stop =>
        {
            var notes = stop.IsPrivateNotes && !share.IncludePrivateNotes ? null : stop.Notes;
            var bookingRef = share.IncludeTickets ? stop.BookingRef : null;
            return new ProjectedStop(stop, notes, bookingRef, OwnedBy(allAttachments, AttachmentOwnerType.Stop, stop.Id));
        }).ToList();

        var stopIndex = includedStops.Select((s, i) => (s.Id, i)).ToDictionary(x => x.Id, x => x.i);
        var projectedLegs = day.Legs
            .Where(l => includedStopIds.Contains(l.FromStopId) && includedStopIds.Contains(l.ToStopId))
            .OrderBy(l => stopIndex.TryGetValue(l.FromStopId, out var idx) ? idx : int.MaxValue)
            .Select(l => new ProjectedLeg(l, share.IncludeTickets ? l.BookingRef : null))
            .ToList();

        var isStopScope = share.ScopeType == ShareScopeType.Stops;
        var dayAttachments = isStopScope ? [] : OwnedBy(allAttachments, AttachmentOwnerType.Day, day.Id);

        return new ProjectedDay(day, isStopScope ? null : day.Notes, projectedStops, projectedLegs, dayAttachments);
    }

    private static List<Attachment> OwnedBy(List<Attachment> attachments, AttachmentOwnerType ownerType, Guid ownerId) =>
        attachments.Where(a => a.OwnerType == ownerType && a.OwnerId == ownerId).ToList();

    public static bool CanAccessAttachment(
        Trip trip,
        ShareLink share,
        Attachment attachment,
        DateTimeOffset now,
        IReadOnlySet<Guid>? journalAllowedImageIds = null)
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
            // Fails closed: without the resolved share view no journal image is reachable.
            return attachment.Kind == AttachmentKind.Image
                && journalAllowedImageIds is not null
                && journalAllowedImageIds.Contains(attachment.Id);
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
}
