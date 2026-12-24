using Microsoft.EntityFrameworkCore;
using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Wegmarkerl.Entities.Helpers;

namespace Wegmarkerl.Businesslogic.Services;

public sealed class ShareProjectionService(
    IWegmarkerlDbContext db,
    ITripAuthorizationService auth,
    ITokenGenerator tokenGenerator,
    ShareTokenCache shareTokens,
    TimeProvider timeProvider)
{

    /// <summary>
    /// True when the token belongs to an active (not revoked, not expired) share link.
    /// Both results are cached briefly because map tiles call this once per tile; "invalid" wins,
    /// so a revoke is never undone by a lookup that was still in flight.
    /// </summary>
    public async Task<bool> IsShareActiveAsync(string? token, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(token) || token.Length > 256)
        {
            return false;
        }

        if (shareTokens.Lookup(token) is { } known)
        {
            return known;
        }

        try
        {
            await auth.ResolveActiveShareAsync(token, cancellationToken);
            return true;
        }
        catch (NotFoundException)
        {
            return false;
        }
    }

    public async Task<IReadOnlyList<ShareLinkDto>> ListSharesAsync(
        Guid tripId,
        Guid userId,
        string? baseOrigin = null,
        CancellationToken cancellationToken = default)
    {
        await auth.EnsureIsOwnerAsync(tripId, userId, cancellationToken);

        var now = DateTimeOffset.UtcNow;
        var links = await db.ShareLinks
            .AsNoTracking()
            .Where(s => s.TripId == tripId && s.RevokedAt == null)
            .ToListAsync(cancellationToken);

        return await ShareLinkFactory.ToActiveDtosNewestFirstAsync(db, links, now, baseOrigin, cancellationToken);
    }

    public async Task<ShareLinkDto> CreateShareAsync(
        Guid tripId,
        Guid userId,
        CreateShareLinkRequest request,
        string? baseOrigin = null,
        CancellationToken cancellationToken = default)
    {
        await auth.EnsureIsOwnerAsync(tripId, userId, cancellationToken);

        if (!Enum.IsDefined(request.ScopeType))
        {
            throw new ValidationException("Invalid share scope type.");
        }

        var label = ShareLinkFactory.NormalizeLabel(request.Label, "Shared Link");
        var now = DateTimeOffset.UtcNow;
        var expiresAtUtc = ShareLinkFactory.RequireFutureExpiry(request.ExpiresAt, now);

        var scope = await ResolveScopeAsync(tripId, request, cancellationToken);

        var link = ShareLinkFactory.NewLink(tokenGenerator, tripId, userId, label, request.ScopeType, now, expiresAtUtc);
        link.ScopedDayIds = scope.DayIds;
        link.ScopedStopIds = scope.StopIds;
        link.IncludePrivateNotes = scope.PrivateNotes;
        link.IncludeTickets = scope.Tickets;
        link.IncludeJournal = scope.Journal;

        db.ShareLinks.Add(link);
        await db.SaveChangesAsync(cancellationToken);

        return await ShareLinkFactory.ToDtoWithCreatorAsync(db, link, baseOrigin, cancellationToken);
    }

    private sealed record ShareScope(
        List<Guid> DayIds,
        List<Guid> StopIds,
        bool PrivateNotes,
        bool Tickets,
        bool Journal);

    /// What a link of the requested type may expose; ids and flags that type does not use are dropped.
    private async Task<ShareScope> ResolveScopeAsync(
        Guid tripId,
        CreateShareLinkRequest request,
        CancellationToken cancellationToken)
    {
        switch (request.ScopeType)
        {
            case ShareScopeType.Days:
                var dayIds = await RequireTripDaysAsync(tripId, request, cancellationToken);
                return new(dayIds, [], request.IncludePrivateNotes, request.IncludeTickets, Journal: false);
            case ShareScopeType.Stops:
                var stopIds = await RequireTripStopsAsync(tripId, request, cancellationToken);
                return new([], stopIds, request.IncludePrivateNotes, request.IncludeTickets, Journal: false);
            case ShareScopeType.Journal:
                return new([], [], PrivateNotes: false, Tickets: false, Journal: true);
            default:
                return new([], [], request.IncludePrivateNotes, request.IncludeTickets, request.IncludeJournal);
        }
    }

    private static void RefuseJournal(CreateShareLinkRequest request)
    {
        if (request.IncludeJournal)
        {
            throw new ValidationException("Including the travel journal is only supported for FullTrip or Journal share links.");
        }
    }

    private async Task<List<Guid>> RequireTripDaysAsync(
        Guid tripId,
        CreateShareLinkRequest request,
        CancellationToken cancellationToken)
    {
        RefuseJournal(request);
        var scopedDayIds = request.ScopedDayIds?.Distinct().ToList() ?? [];
        if (scopedDayIds.Count == 0)
        {
            throw new ValidationException("Select at least one day to share.");
        }
        var validDayCount = await db.TripDays.CountAsync(
            d => d.TripId == tripId && scopedDayIds.Contains(d.Id),
            cancellationToken);
        if (validDayCount != scopedDayIds.Count)
        {
            throw new ValidationException("One or more selected days do not belong to this trip.");
        }

        return scopedDayIds;
    }

    private async Task<List<Guid>> RequireTripStopsAsync(
        Guid tripId,
        CreateShareLinkRequest request,
        CancellationToken cancellationToken)
    {
        RefuseJournal(request);
        var scopedStopIds = request.ScopedStopIds?.Distinct().ToList() ?? [];
        if (scopedStopIds.Count == 0)
        {
            throw new ValidationException("Select at least one stop to share.");
        }
        var validStopCount = await db.TripStops.CountAsync(
            s => scopedStopIds.Contains(s.Id) && db.TripDays.Any(d => d.Id == s.TripDayId && d.TripId == tripId),
            cancellationToken);
        if (validStopCount != scopedStopIds.Count)
        {
            throw new ValidationException("One or more selected stops do not belong to this trip.");
        }

        return scopedStopIds;
    }

    public async Task RevokeShareAsync(
        Guid tripId,
        Guid shareId,
        Guid userId,
        CancellationToken cancellationToken = default)
    {
        await auth.EnsureIsOwnerAsync(tripId, userId, cancellationToken);

        var link = await db.ShareLinks
            .FirstOrDefaultAsync(s => s.Id == shareId && s.TripId == tripId, cancellationToken)
            ?? throw new NotFoundException("Share link not found.");

        await ShareLinkRevoker.RevokeAsync(db, shareTokens, link, cancellationToken);
    }

    public async Task<SharedTripDto> GetSharedTripAsync(string token, CancellationToken cancellationToken = default)
    {
        var share = await auth.ResolveActiveShareAsync(token, cancellationToken);

        var trip = await db.Trips
            .AsNoTracking()
            .IncludeShareGraph()
            .FirstOrDefaultAsync(t => t.Id == share.TripId, cancellationToken)
            ?? throw new NotFoundException("Trip not found.");

        var categories = await db.Categories
            .AsNoTracking()
            .Where(c => c.TripId == null || c.TripId == trip.Id)
            .OrderBy(c => c.SortOrder)
            .Select(c => DtoMapper.ToDto(c))
            .ToListAsync(cancellationToken);

        var projection = ShareScopeRules.Project(trip, share);
        var redactBookingCode = !share.IncludeTickets;

        var dayDtos = projection.Days.Select(pd =>
        {
            var stopDtos = pd.Stops.Select(ps =>
                DtoMapper.ToDto(
                    ps.Stop,
                    ps.Attachments,
                    overrideNotes: ps.Notes,
                    useOverrideNotes: true,
                    overrideBookingRef: ps.BookingRef,
                    useOverrideBookingRef: true,
                    redactAttachmentBookingCodes: redactBookingCode,
                    overrideIsPrivateNotes: ps.Stop.IsPrivateNotes && share.IncludePrivateNotes)).ToList();

            var legDtos = pd.Legs.Select(pl =>
                DtoMapper.ToDto(pl.Leg, overrideBookingRef: pl.BookingRef, useOverrideBookingRef: true)).ToList();

            return new TripDayDto(
                pd.Day.Id,
                pd.Day.Kind,
                pd.Day.Date,
                pd.Day.Title,
                pd.Day.SortOrder,
                pd.Notes,
                stopDtos,
                legDtos);
        }).ToList();

        SharedJournalDto? sharedJournal = null;
        if (share.ScopeType == ShareScopeType.Journal || share.IncludeJournal)
        {
            var categoryNameById = categories.ToDictionary(c => c.Id, c => c.Name);
            sharedJournal = await BuildSharedJournalAsync(trip, share, categoryNameById, cancellationToken);
        }

        var isJournalOnly = share.ScopeType == ShareScopeType.Journal;
        return new SharedTripDto(
            trip.Id,
            trip.Title,
            isJournalOnly ? null : trip.Description,
            trip.StartDate,
            trip.EndDate,
            projection.CoverAttachmentId,
            projection.GeneralNotes,
            share.ScopeType,
            isJournalOnly ? false : share.IncludePrivateNotes,
            isJournalOnly ? false : share.IncludeTickets,
            isJournalOnly ? [] : categories,
            dayDtos,
            projection.TripAttachments.Select(a => DtoMapper.ToDto(a, redactBookingCode)).ToList(),
            share.Label,
            sharedJournal);
    }

    private async Task<SharedJournalDto?> BuildSharedJournalAsync(
        Trip trip,
        ShareLink share,
        IReadOnlyDictionary<Guid, string> categoryNameById,
        CancellationToken cancellationToken)
    {
        var today = timeProvider.LocalToday();
        var now = DateTimeOffset.UtcNow;

        var resolved = await JournalShareResolver.ResolveAsync(db, trip, share, today, cancellationToken);
        if (resolved is null)
        {
            if (share.ScopeType == ShareScopeType.Journal)
            {
                throw new NotFoundException("Shared journal chapter not found.");
            }

            return null;
        }

        return SharedJournalProjection.Build(trip, share, resolved, categoryNameById, today, now);
    }
}
