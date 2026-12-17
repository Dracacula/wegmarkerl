using Microsoft.EntityFrameworkCore;
using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Businesslogic.Services;

public sealed class TripAuthorizationService(
    IWegmarkerlDbContext db,
    ShareTokenCache shareTokens,
    TimeProvider? timeProvider = null) : ITripAuthorizationService
{
    private readonly TimeProvider _time = timeProvider ?? TimeProvider.System;
    public async Task<TripRole?> GetRoleAsync(Guid tripId, Guid userId, CancellationToken cancellationToken = default)
    {
        var member = await db.TripMembers
            .AsNoTracking()
            .FirstOrDefaultAsync(m => m.TripId == tripId && m.UserId == userId, cancellationToken);
        return member?.Role;
    }

    public async Task<TripRole> EnsureCanReadAsync(Guid tripId, Guid userId, CancellationToken cancellationToken = default)
    {
        var role = await GetRoleAsync(tripId, userId, cancellationToken);
        if (role is null)
        {
            var exists = await db.Trips.AnyAsync(t => t.Id == tripId, cancellationToken);
            if (!exists)
            {
                throw new NotFoundException("Trip not found.");
            }
            throw new ForbiddenException("You do not have access to this trip.");
        }
        return role.Value;
    }

    public async Task<TripRole> EnsureCanEditAsync(Guid tripId, Guid userId, CancellationToken cancellationToken = default)
    {
        var role = await EnsureCanReadAsync(tripId, userId, cancellationToken);
        if (role < TripRole.Editor)
        {
            throw new ForbiddenException("Editor or Owner permissions are required.");
        }
        return role;
    }

    public async Task EnsureIsOwnerAsync(Guid tripId, Guid userId, CancellationToken cancellationToken = default)
    {
        var role = await EnsureCanReadAsync(tripId, userId, cancellationToken);
        if (role != TripRole.Owner)
        {
            throw new ForbiddenException("Owner permissions are required.");
        }
    }

    public async Task<ShareLink> ResolveActiveShareAsync(string token, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(token) || token.Length > 256)
        {
            throw new NotFoundException("Share link not found.");
        }

        if (shareTokens.Lookup(token) == false)
        {
            throw new NotFoundException("Share link is expired or revoked.");
        }

        var share = await db.ShareLinks
            .AsNoTracking()
            .FirstOrDefaultAsync(s => s.Token == token, cancellationToken);

        var now = DateTimeOffset.UtcNow;
        if (share is null)
        {
            shareTokens.RememberInvalid(token);
            throw new NotFoundException("Share link not found.");
        }

        if (!ShareScopeRules.IsActive(share, now))
        {
            shareTokens.RememberInvalid(token);
            throw new NotFoundException("Share link is expired or revoked.");
        }

        shareTokens.RememberActive(token, share.ExpiresAt is { } expiresAt ? expiresAt - now : ShareTokenCache.Lifetime);
        return share;
    }

    public async Task<Attachment> AuthorizeAttachmentAsync(Guid attachmentId, Guid userId, CancellationToken cancellationToken = default)
    {
        var attachment = await db.Attachments
            .AsNoTracking()
            .FirstOrDefaultAsync(a => a.Id == attachmentId, cancellationToken)
            ?? throw new NotFoundException("Attachment not found.");

        await EnsureCanReadAsync(attachment.TripId, userId, cancellationToken);
        return attachment;
    }

    public async Task<Attachment> AuthorizeSharedAttachmentAsync(
        string shareToken,
        Guid attachmentId,
        CancellationToken cancellationToken = default)
    {
        var share = await ResolveActiveShareAsync(shareToken, cancellationToken);

        var attachment = await db.Attachments
            .AsNoTracking()
            .FirstOrDefaultAsync(a => a.Id == attachmentId, cancellationToken)
            ?? throw new NotFoundException("Attachment not found.");

        if (attachment.TripId != share.TripId)
        {
            throw new ForbiddenException("Attachment is outside the shared trip scope.");
        }

        var trip = await db.Trips
            .AsNoTracking()
            .Include(t => t.Days)
                .ThenInclude(d => d.Stops)
            .Include(t => t.Days)
                .ThenInclude(d => d.Legs)
            .Include(t => t.Days)
                .ThenInclude(d => d.Weather)
            .Include(t => t.Attachments)
            .FirstOrDefaultAsync(t => t.Id == share.TripId, cancellationToken)
            ?? throw new NotFoundException("Trip not found.");

        var today = DateOnly.FromDateTime(_time.GetLocalNow().DateTime);

        IReadOnlySet<Guid>? journalAllowedImageIds = null;
        if (share.ScopeType == ShareScopeType.Journal)
        {
            var resolved = await JournalShareResolver.ResolveAsync(db, trip, share, today, cancellationToken);
            journalAllowedImageIds = resolved?.AllowedImageIds;

            // A hidden journal image is indistinguishable from one that does not exist.
            if (journalAllowedImageIds is null || !journalAllowedImageIds.Contains(attachment.Id))
            {
                throw new NotFoundException("Attachment not found.");
            }
        }

        if (!ShareScopeRules.CanAccessAttachment(
            trip,
            share,
            attachment,
            DateTimeOffset.UtcNow,
            journalAllowedImageIds))
        {
            throw new ForbiddenException("Attachment is not accessible under this share link.");
        }

        return attachment;
    }
}
