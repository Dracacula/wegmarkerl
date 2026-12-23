using Microsoft.EntityFrameworkCore;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Businesslogic.Services;

/// What one person needs to know about the shared chapter of each of their trips.
internal static class JournalSharingLoader
{
    private sealed record MemberRow(
        Guid TripId,
        Guid UserId,
        string DisplayName,
        TripRole Role,
        JournalMemberState State,
        DateTimeOffset? StateChangedAt,
        DateTimeOffset AddedAt,
        bool SharingEnabled)
    {
        public bool InSharedChapter => JournalMembershipRules.IsInSharedChapter(SharingEnabled, Role, State);
    }

    public static async Task<IReadOnlyDictionary<Guid, JournalSharingDto>> LoadAsync(
        IWegmarkerlDbContext db,
        Guid userId,
        IReadOnlyCollection<Guid> tripIds,
        CancellationToken cancellationToken)
    {
        var members = await LoadMembersAsync(db, tripIds, cancellationToken);
        var putAway = await db.JournalChapters
            .AsNoTracking()
            .Where(c => tripIds.Contains(c.TripId) && c.OwnerUserId == userId && c.State != JournalChapterState.Active)
            .Select(c => new { c.Id, c.TripId, c.State, c.CopyReason, c.CopyCausedByUserId, c.CreatedAt })
            .ToListAsync(cancellationToken);

        var causedByIds = putAway
            .Where(c => c.State == JournalChapterState.Waiting)
            .Select(c => c.CopyCausedByUserId)
            .OfType<Guid>()
            .Distinct()
            .ToList();
        var causedByNames = causedByIds.Count == 0
            ? []
            : await db.Users
                .AsNoTracking()
                .Where(u => causedByIds.Contains(u.Id))
                .ToDictionaryAsync(u => u.Id, u => u.DisplayName, cancellationToken);

        var chaptersByTrip = putAway.ToLookup(c => c.TripId);
        var oldNotes = await LoadOldPrivateNotesAsync(db, userId, members, cancellationToken);
        var result = new Dictionary<Guid, JournalSharingDto>();
        foreach (var trip in members.GroupBy(m => m.TripId))
        {
            if (trip.FirstOrDefault(m => m.UserId == userId) is not { } me)
            {
                continue;
            }

            var waiting = chaptersByTrip[trip.Key].FirstOrDefault(c => c.State == JournalChapterState.Waiting);
            result[trip.Key] = new JournalSharingDto(
                me.SharingEnabled,
                me.State,
                me.StateChangedAt,
                me.InSharedChapter,
                InDisplayOrder(trip).Where(m => m.InSharedChapter && m.UserId != userId).Select(m => m.DisplayName).ToList(),
                waiting is null
                    ? null
                    : new JournalWaitingCopyDto(
                        waiting.Id,
                        waiting.CopyReason ?? JournalCopyReason.Left,
                        waiting.CopyCausedByUserId is { } id ? causedByNames.GetValueOrDefault(id) : null,
                        waiting.CreatedAt),
                chaptersByTrip[trip.Key].Count(c => c.State == JournalChapterState.Archived),
                oldNotes.GetValueOrDefault(trip.Key));
        }

        return result;
    }

    public static async Task<JournalPeopleDto> LoadPeopleAsync(
        IWegmarkerlDbContext db,
        Guid tripId,
        CancellationToken cancellationToken)
    {
        var members = await LoadMembersAsync(db, [tripId], cancellationToken);
        return new JournalPeopleDto(
            members.Any(m => m.SharingEnabled),
            InDisplayOrder(members)
                .Select(m => new JournalPersonDto(m.UserId, m.DisplayName, m.Role, m.State, m.InSharedChapter))
                .ToList());
    }

    /// Private: only ever the caller's own note, and only for a trip they own.
    private static async Task<Dictionary<Guid, string>> LoadOldPrivateNotesAsync(
        IWegmarkerlDbContext db,
        Guid userId,
        IReadOnlyCollection<MemberRow> members,
        CancellationToken cancellationToken)
    {
        var owned = members
            .Where(m => m.UserId == userId && m.Role == TripRole.Owner && m.StateChangedAt != null)
            .Select(m => m.TripId)
            .ToList();
        return owned.Count == 0
            ? []
            : await db.JournalNotes
                .AsNoTracking()
                .Where(n => n.UserId == userId && owned.Contains(n.TripId))
                .ToDictionaryAsync(n => n.TripId, n => n.Text, cancellationToken);
    }

    private static IEnumerable<MemberRow> InDisplayOrder(IEnumerable<MemberRow> members) =>
        members.OrderByDescending(m => m.Role).ThenBy(m => m.AddedAt).ThenBy(m => m.UserId);

    private static Task<List<MemberRow>> LoadMembersAsync(
        IWegmarkerlDbContext db,
        IReadOnlyCollection<Guid> tripIds,
        CancellationToken cancellationToken) =>
        db.TripMembers
            .AsNoTracking()
            .Where(m => tripIds.Contains(m.TripId))
            .Select(m => new MemberRow(
                m.TripId,
                m.UserId,
                m.User!.DisplayName,
                m.Role,
                m.JournalState,
                m.JournalStateChangedAt,
                m.AddedAt,
                m.Trip!.SharedJournalEnabled))
            .ToListAsync(cancellationToken);
}
