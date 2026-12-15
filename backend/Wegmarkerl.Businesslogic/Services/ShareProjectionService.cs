using Microsoft.EntityFrameworkCore;
using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Helpers;

namespace Wegmarkerl.Businesslogic.Services;

public sealed class ShareProjectionService(
    IWegmarkerlDbContext db,
    ITripAuthorizationService auth,
    ITokenGenerator tokenGenerator,
    ShareTokenCache shareTokens)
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

        return links
            .Where(s => ShareScopeRules.IsActive(s, now))
            .OrderByDescending(s => s.CreatedAt)
            .Select(l => DtoMapper.ToDto(l, baseOrigin))
            .ToList();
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

        var label = string.IsNullOrWhiteSpace(request.Label) ? "Shared Link" : request.Label.Trim();
        if (label.Length > 200)
        {
            throw new ValidationException("Share label must be at most 200 characters.");
        }

        var now = DateTimeOffset.UtcNow;
        var expiresAtUtc = request.ExpiresAt?.ToUniversalTime();
        if (expiresAtUtc.HasValue && expiresAtUtc.Value <= now)
        {
            throw new ValidationException("Expiry date must be in the future.");
        }

        var scopedDayIds = request.ScopedDayIds?.Distinct().ToList() ?? [];
        var scopedStopIds = request.ScopedStopIds?.Distinct().ToList() ?? [];

        if (request.ScopeType == Entities.Enums.ShareScopeType.Days)
        {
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
            scopedStopIds = [];
        }
        else if (request.ScopeType == Entities.Enums.ShareScopeType.Stops)
        {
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
            scopedDayIds = [];
        }
        else
        {
            scopedDayIds = [];
            scopedStopIds = [];
        }

        var link = new ShareLink
        {
            Id = Guid.NewGuid(),
            TripId = tripId,
            Token = tokenGenerator.GenerateUrlSafeToken(32),
            Label = label,
            ScopeType = request.ScopeType,
            ScopedDayIds = scopedDayIds,
            ScopedStopIds = scopedStopIds,
            IncludePrivateNotes = request.IncludePrivateNotes,
            IncludeTickets = request.IncludeTickets,
            ExpiresAt = expiresAtUtc,
            CreatedByUserId = userId,
            CreatedAt = now
        };

        db.ShareLinks.Add(link);
        await db.SaveChangesAsync(cancellationToken);
        return DtoMapper.ToDto(link, baseOrigin);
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

        if (link.RevokedAt is null)
        {
            link.RevokedAt = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync(cancellationToken);
        }
        // Revoking takes effect for map tiles immediately, even against a lookup still in flight.
        shareTokens.RememberInvalid(link.Token);
    }

    public async Task<SharedTripDto> GetSharedTripAsync(string token, CancellationToken cancellationToken = default)
    {
        var share = await auth.ResolveActiveShareAsync(token, cancellationToken);

        var trip = await db.Trips
            .AsNoTracking()
            .Include(t => t.Days)
                .ThenInclude(d => d.Stops)
            .Include(t => t.Days)
                .ThenInclude(d => d.Legs)
            .Include(t => t.Attachments)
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

        return new SharedTripDto(
            trip.Id,
            trip.Title,
            trip.Description,
            trip.StartDate,
            trip.EndDate,
            projection.CoverAttachmentId,
            projection.GeneralNotes,
            share.ScopeType,
            share.IncludePrivateNotes,
            share.IncludeTickets,
            categories,
            dayDtos,
            projection.TripAttachments.Select(a => DtoMapper.ToDto(a, redactBookingCode)).ToList(),
            share.Label);
    }
}
