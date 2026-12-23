using Microsoft.EntityFrameworkCore;
using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Businesslogic.Services;

public sealed class JournalShareLinkService(
    IWegmarkerlDbContext db,
    ITripAuthorizationService auth,
    ITokenGenerator tokenGenerator,
    ShareTokenCache shareTokens,
    JournalService journalService)
{
    public async Task<IReadOnlyList<ShareLinkDto>> ListAsync(
        Guid tripId,
        Guid actingUserId,
        string? baseOrigin = null,
        CancellationToken cancellationToken = default)
    {
        var role = await RequireNonViewerAsync(
            tripId, actingUserId, "Only trip Owners and Editors can manage journal share links.", cancellationToken);

        var now = DateTimeOffset.UtcNow;
        var query = db.ShareLinks
            .AsNoTracking()
            .Where(s => s.TripId == tripId && s.RevokedAt == null && s.ScopeType == ShareScopeType.Journal);

        query = role == TripRole.Owner
            ? query.Where(s => s.JournalChapterId == null)
            : query.Where(s => s.CreatedByUserId == actingUserId && s.JournalChapterId != null);

        var links = await query.ToListAsync(cancellationToken);
        return await ShareLinkFactory.ToActiveDtosNewestFirstAsync(db, links, now, baseOrigin, cancellationToken);
    }

    public async Task<ShareLinkDto> CreateAsync(
        Guid tripId,
        Guid actingUserId,
        CreateJournalShareRequest? request,
        string? baseOrigin = null,
        CancellationToken cancellationToken = default)
    {
        var role = await RequireNonViewerAsync(
            tripId, actingUserId, "Only trip Owners and Editors can create journal share links.", cancellationToken);

        var label = ShareLinkFactory.NormalizeLabel(request?.Label, "Travel Journal");
        var now = DateTimeOffset.UtcNow;
        var expiresAtUtc = ShareLinkFactory.RequireFutureExpiry(request?.ExpiresAt, now);

        Guid? journalChapterId = null;
        if (role == TripRole.Editor)
        {
            var trip = await journalService.LoadJournalSharingAsync(tripId, cancellationToken);
            var member = await journalService.LoadMemberAsync(tripId, actingUserId, cancellationToken);

            var usingPersonalChapter = !trip.SharedJournalEnabled || member.UseSharedJournal == false;
            if (!usingPersonalChapter)
            {
                throw new ForbiddenException("Editors can only share a personal journal chapter when not using the shared journal.");
            }

            var existingPersonalId = await db.JournalChapters
                .AsNoTracking()
                .Where(c => c.TripId == tripId && c.OwnerUserId == actingUserId)
                .Select(c => (Guid?)c.Id)
                .FirstOrDefaultAsync(cancellationToken);

            if (existingPersonalId.HasValue)
            {
                journalChapterId = existingPersonalId.Value;
            }
            else
            {
                var autoFill = await journalService.BuildAutoFillContextAsync(tripId, actingUserId, cancellationToken);
                var (ensuredChapter, _) = await journalService.EnsureAndGetActiveChapterAsync(
                    tripId,
                    actingUserId,
                    role,
                    sharedJournalEnabled: false,
                    useSharedJournal: false,
                    autoFill,
                    displayNamesByUserId: null,
                    cancellationToken);
                journalChapterId = ensuredChapter.Id;
            }
        }

        var link = ShareLinkFactory.NewLink(
            tokenGenerator, tripId, actingUserId, label, ShareScopeType.Journal, now, expiresAtUtc);
        link.IncludeJournal = true;
        link.JournalChapterId = journalChapterId;

        db.ShareLinks.Add(link);
        await db.SaveChangesAsync(cancellationToken);

        return await ShareLinkFactory.ToDtoWithCreatorAsync(db, link, baseOrigin, cancellationToken);
    }

    public async Task RevokeAsync(
        Guid tripId,
        Guid shareId,
        Guid actingUserId,
        CancellationToken cancellationToken = default)
    {
        var role = await RequireNonViewerAsync(
            tripId, actingUserId, "Only trip Owners and Editors can revoke journal share links.", cancellationToken);

        var link = await db.ShareLinks
            .FirstOrDefaultAsync(s => s.Id == shareId && s.TripId == tripId, cancellationToken)
            ?? throw new NotFoundException("Share link not found.");

        if (role != TripRole.Owner &&
            (link.CreatedByUserId != actingUserId || link.ScopeType != ShareScopeType.Journal))
        {
            throw new ForbiddenException("You can only revoke your own journal share links.");
        }

        await ShareLinkRevoker.RevokeAsync(db, shareTokens, link, cancellationToken);
    }

    private async Task<TripRole> RequireNonViewerAsync(
        Guid tripId,
        Guid actingUserId,
        string viewerMessage,
        CancellationToken cancellationToken)
    {
        var role = await auth.EnsureCanReadAsync(tripId, actingUserId, cancellationToken);
        if (role == TripRole.Viewer)
        {
            throw new ForbiddenException(viewerMessage);
        }

        return role;
    }
}
