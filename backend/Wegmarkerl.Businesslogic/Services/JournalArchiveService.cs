using Microsoft.EntityFrameworkCore;
using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Businesslogic.Services;

public sealed class JournalArchiveService(
    IWegmarkerlDbContext db,
    ITripAuthorizationService auth,
    ShareTokenCache shareTokens,
    JournalService journalService)
{
    public async Task<IReadOnlyList<JournalArchivedChapterDto>> ListAsync(
        Guid userId,
        Guid? tripId = null,
        CancellationToken cancellationToken = default)
    {
        if (tripId is { } id)
        {
            await auth.EnsureCanReadAsync(id, userId, cancellationToken);
        }

        var chapters = await (
            from c in db.JournalChapters.AsNoTracking()
            where c.OwnerUserId == userId && c.State == JournalChapterState.Archived && (tripId == null || c.TripId == tripId)
            join m in db.TripMembers.AsNoTracking() on new { c.TripId, UserId = userId } equals new { m.TripId, m.UserId }
            join t in db.Trips.AsNoTracking() on c.TripId equals t.Id
            select new { c.Id, c.TripId, t.Title, c.ArchivedAt, c.CreatedAt, c.CopyReason, c.DocumentJson })
            .ToListAsync(cancellationToken);

        var chapterIds = chapters.Select(c => c.Id).ToList();
        var links = await db.ShareLinks
            .AsNoTracking()
            .Where(s => s.JournalChapterId != null && chapterIds.Contains(s.JournalChapterId.Value) && s.RevokedAt == null)
            .Select(s => new { ChapterId = s.JournalChapterId!.Value, s.ExpiresAt })
            .ToListAsync(cancellationToken);
        var now = DateTimeOffset.UtcNow;
        var openLinks = links.Where(l => l.ExpiresAt is null || l.ExpiresAt > now).ToLookup(l => l.ChapterId);

        return chapters
            .Select(c => new JournalArchivedChapterDto(
                c.Id,
                c.TripId,
                c.Title,
                c.ArchivedAt ?? c.CreatedAt,
                c.CreatedAt,
                IsUntakenCopy: c.CopyReason is not null,
                JournalDocumentJson.TryDeserialize(c.DocumentJson)?.Pages.Count ?? 0,
                openLinks[c.Id].Count()))
            .OrderByDescending(c => c.ArchivedAt)
            .ThenBy(c => c.ChapterId)
            .ToList();
    }

    public async Task<JournalChapterDto> ReadAsync(
        Guid tripId,
        Guid chapterId,
        Guid userId,
        CancellationToken cancellationToken = default)
    {
        var chapter = await FindAsync(tripId, chapterId, userId, cancellationToken);
        return await journalService.ToChapterDtoAsync(chapter, canEdit: false, null, cancellationToken);
    }

    public async Task DeleteAsync(
        Guid tripId,
        Guid chapterId,
        Guid userId,
        CancellationToken cancellationToken = default)
    {
        var revoked = await JournalChapterMoves.RunAsync(
            db,
            async () =>
            {
                var chapter = await FindAsync(tripId, chapterId, userId, cancellationToken);
                var links = await ShareLinkRevoker.MarkAsync(
                    db.ShareLinks.Where(s => s.JournalChapterId == chapterId && s.RevokedAt == null),
                    shareTokens,
                    DateTimeOffset.UtcNow,
                    cancellationToken);
                db.JournalChapters.Remove(chapter);
                await db.SaveChangesAsync(cancellationToken);
                return links;
            },
            cancellationToken);
        revoked.Publish();
    }

    private async Task<JournalChapter> FindAsync(
        Guid tripId,
        Guid chapterId,
        Guid userId,
        CancellationToken cancellationToken)
    {
        await auth.EnsureCanReadAsync(tripId, userId, cancellationToken);
        return await db.JournalChapters.FirstOrDefaultAsync(
            c => c.Id == chapterId
                && c.TripId == tripId
                && c.OwnerUserId == userId
                && c.State == JournalChapterState.Archived,
            cancellationToken)
            ?? throw new NotFoundException("Archived chapter not found.");
    }
}
