using Microsoft.EntityFrameworkCore;
using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Businesslogic.Services;

/// Moves chapters between shared, own, waiting and archived. Call inside a serializable transaction.
internal static class JournalChapterMoves
{
    private const int MaxAttempts = 4;

    public static async Task<T> RunAsync<T>(
        IWegmarkerlDbContext db,
        Func<Task<T>> work,
        CancellationToken cancellationToken,
        Guid? copiesSharedOfTrip = null)
    {
        for (var attempt = 1; ; attempt++)
        {
            try
            {
                await using var tx = await db.BeginSerializableTransactionAsync(cancellationToken);
                if (copiesSharedOfTrip is { } tripId)
                {
                    // Must be the first statement: it locks the chapter, or someone who keeps saving fails every attempt.
                    await db.JournalChapters
                        .Where(c => c.TripId == tripId && c.OwnerUserId == null)
                        .ExecuteUpdateAsync(set => set.SetProperty(c => c.Revision, c => c.Revision + 1), cancellationToken);
                }

                var result = await work();
                await tx.CommitAsync(cancellationToken);
                return result;
            }
            catch (Exception ex) when (GroupPackingService.IsRetryableConcurrencyException(ex))
            {
                db.ClearChangeTracker();
                if (attempt == MaxAttempts)
                {
                    throw new ConflictException("The journal was changed at the same time. Please try again.");
                }

                await Task.Delay(Random.Shared.Next(10, 40) * attempt, cancellationToken);
            }
        }
    }

    public static Task<JournalChapter?> FindSharedAsync(IWegmarkerlDbContext db, Guid tripId, CancellationToken cancellationToken) =>
        db.JournalChapters.FirstOrDefaultAsync(c => c.TripId == tripId && c.OwnerUserId == null, cancellationToken);

    public static Task<JournalChapter?> FindOwnAsync(
        IWegmarkerlDbContext db,
        Guid tripId,
        Guid userId,
        JournalChapterState state,
        CancellationToken cancellationToken) =>
        db.JournalChapters.FirstOrDefaultAsync(
            c => c.TripId == tripId && c.OwnerUserId == userId && c.State == state,
            cancellationToken);

    public static async Task ArchiveOwnAsync(
        IWegmarkerlDbContext db,
        Guid tripId,
        Guid userId,
        DateTimeOffset now,
        CancellationToken cancellationToken)
    {
        var own = await db.JournalChapters
            .Where(c => c.TripId == tripId && c.OwnerUserId == userId && c.State != JournalChapterState.Archived)
            .ToListAsync(cancellationToken);
        foreach (var chapter in own)
        {
            chapter.Archive(now);
        }

        // Saved on its own: the unique index allows the next active or waiting chapter only once this one is archived.
        await db.SaveChangesAsync(cancellationToken);
    }

    public static async Task CopySharedAsync(
        IWegmarkerlDbContext db,
        JournalChapter shared,
        Guid userId,
        JournalCopyReason? waitingBecause,
        Guid? causedByUserId,
        DateTimeOffset now,
        CancellationToken cancellationToken)
    {
        await ArchiveOwnAsync(db, shared.TripId, userId, now, cancellationToken);
        var copy = JournalChapterFactory.Create(
            shared.TripId,
            userId,
            shared.DocumentJson,
            shared.SchemaVersion,
            userId,
            now);
        if (waitingBecause is not null)
        {
            copy.State = JournalChapterState.Waiting;
            copy.CopyReason = waitingBecause;
            copy.CopyCausedByUserId = causedByUserId;
        }

        db.JournalChapters.Add(copy);
        shared.MarkCopied();
        await db.SaveChangesAsync(cancellationToken);
    }

    /// Call after <paramref name="member"/> got the new role.
    public static async Task ApplyRoleChangeAsync(
        IWegmarkerlDbContext db,
        TripMember member,
        TripRole from,
        Guid actingUserId,
        DateTimeOffset now,
        CancellationToken cancellationToken)
    {
        if (from == member.Role)
        {
            return;
        }

        var sharingEnabled = await IsSharingEnabledAsync(db, member.TripId, cancellationToken);
        var wasIn = JournalMembershipRules.IsInSharedChapter(sharingEnabled, from, member.JournalState);
        member.SetJournalState(
            JournalMembershipRules.StateAfterRoleChange(sharingEnabled, from, member.Role, member.JournalState), now);
        var isIn = JournalMembershipRules.IsInSharedChapter(sharingEnabled, member.Role, member.JournalState);

        if (isIn && !wasIn)
        {
            await ArchiveOwnAsync(db, member.TripId, member.UserId, now, cancellationToken);
        }
        else if (wasIn && !isIn && await FindSharedAsync(db, member.TripId, cancellationToken) is { } shared)
        {
            await CopySharedAsync(
                db, shared, member.UserId, JournalCopyReason.Removed, actingUserId, now, cancellationToken);
        }
    }

    public static async Task<JournalMemberState> InitialStateAsync(
        IWegmarkerlDbContext db,
        Guid tripId,
        TripRole role,
        CancellationToken cancellationToken) =>
        JournalMembershipRules.InitialState(await IsSharingEnabledAsync(db, tripId, cancellationToken), role);

    public static void SetJournalState(this TripMember member, JournalMemberState state, DateTimeOffset now)
    {
        member.JournalState = state;
        member.JournalStateChangedAt = now;
    }

    private static Task<bool> IsSharingEnabledAsync(IWegmarkerlDbContext db, Guid tripId, CancellationToken cancellationToken) =>
        db.Trips.AsNoTracking().Where(t => t.Id == tripId).Select(t => t.SharedJournalEnabled).FirstOrDefaultAsync(cancellationToken);
}
