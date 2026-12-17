using Microsoft.EntityFrameworkCore;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Businesslogic.Services;

/// <param name="AllowedImageIds">Images a journal link may serve: the shown pages' images plus the cover photo.</param>
internal sealed record ResolvedJournalShare(
    JournalAutoFillContext Context,
    JournalShareView View,
    SharedJournalCoverDto Cover,
    IReadOnlySet<Guid> AllowedImageIds);

/// <summary>
/// The single path from a share link to what it may show of a chapter, used by the share payload and by attachment
/// access alike. The chapter is auto-filled in memory (never persisted), then filtered by <see cref="JournalShareDocument"/>.
/// </summary>
internal static class JournalShareResolver
{
    /// <param name="trip">Loaded with days, their stops and legs, and attachments.</param>
    /// <returns>Null when the link points at a chapter that no longer exists.</returns>
    public static async Task<ResolvedJournalShare?> ResolveAsync(
        IWegmarkerlDbContext db,
        Trip trip,
        ShareLink share,
        DateOnly today,
        CancellationToken cancellationToken)
    {
        var tripOwnerId = await FindTripOwnerIdAsync(db, trip, cancellationToken);

        JournalChapter? chapter;
        if (share.JournalChapterId.HasValue)
        {
            chapter = await db.JournalChapters
                .AsNoTracking()
                .FirstOrDefaultAsync(c => c.Id == share.JournalChapterId.Value && c.TripId == trip.Id, cancellationToken);
            if (chapter is null)
            {
                return null;
            }
        }
        else
        {
            var ownerUserId = trip.SharedJournalEnabled ? (Guid?)null : tripOwnerId;
            chapter = await db.JournalChapters
                .AsNoTracking()
                .FirstOrDefaultAsync(c => c.TripId == trip.Id && c.OwnerUserId == ownerUserId, cancellationToken);
        }

        var context = JournalDayFactBuilder.Build(JournalDayFactBuilder.FromTrip(trip, today)).Context;
        var existing = JournalDocumentJson.TryDeserialize(chapter?.DocumentJson);
        var filled = JournalAutoFillRules.EnsureAutoFilled(existing, context).Document;

        var tripImages = TripImages(trip, context.Days);
        var shownDayIds = JournalShareDocument.ShownDayIds(context.Days, today);
        var shownCountryCodes = trip.Days
            .Where(d => shownDayIds.Contains(d.Id))
            .SelectMany(d => d.Stops)
            .Select(s => s.CountryCode)
            .Where(c => !string.IsNullOrWhiteSpace(c))
            .Select(c => c!.Trim().ToUpperInvariant())
            .ToHashSet(StringComparer.Ordinal);
        var view = JournalShareDocument.Build(
            filled, context.Days, tripImages, today, share.IncludeTickets, shownCountryCodes);

        var bookOwnerId = chapter?.OwnerUserId ?? tripOwnerId;
        var book = await db.JournalBooks
            .AsNoTracking()
            .Where(b => b.UserId == bookOwnerId)
            .Select(b => b.DocumentJson)
            .FirstOrDefaultAsync(cancellationToken);
        var cover = JournalShareDocument.BuildCover(
            JournalBookDocumentJson.TryDeserialize(book),
            JournalShareDocument.ShareableImageIds(context.Days, tripImages, today));

        var allowed = new HashSet<Guid>(view.AllowedImageIds);
        if (cover.PhotoAttachmentId is { } coverPhoto)
        {
            allowed.Add(coverPhoto);
        }

        return new ResolvedJournalShare(context, view, cover, allowed);
    }

    private static async Task<Guid> FindTripOwnerIdAsync(IWegmarkerlDbContext db, Trip trip, CancellationToken cancellationToken) =>
        await db.TripMembers
            .AsNoTracking()
            .Where(m => m.TripId == trip.Id && m.Role == TripRole.Owner)
            .OrderBy(m => m.AddedAt)
            .Select(m => (Guid?)m.UserId)
            .FirstOrDefaultAsync(cancellationToken)
        ?? trip.CreatedByUserId;

    /// <summary>Each image with the day that owns it (through the day, one of its stops or one of its legs); trip-level images have none.</summary>
    private static List<(Guid Id, Guid? DayId)> TripImages(Trip trip, IReadOnlyList<JournalAutoFillDayFact> days)
    {
        var dayByImageId = new Dictionary<Guid, Guid>();
        foreach (var day in days)
        {
            foreach (var imageId in day.PhotoAttachmentIds)
            {
                dayByImageId[imageId] = day.DayId;
            }
        }

        return trip.Attachments
            .Where(a => a.Kind == AttachmentKind.Image)
            .Select(a => (a.Id, dayByImageId.TryGetValue(a.Id, out var dayId) ? (Guid?)dayId : null))
            .ToList();
    }
}
