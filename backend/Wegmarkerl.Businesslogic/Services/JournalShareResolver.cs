using Microsoft.EntityFrameworkCore;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Businesslogic.Services;

internal static class JournalShareResolver
{
    public static IQueryable<Trip> IncludeShareGraph(this IQueryable<Trip> trips) =>
        trips
            .Include(t => t.Days)
                .ThenInclude(d => d.Stops)
            .Include(t => t.Days)
                .ThenInclude(d => d.Legs)
            .Include(t => t.Days)
                .ThenInclude(d => d.Weather)
            .Include(t => t.Attachments);

    public static async Task<ResolvedJournalShare?> ResolveAsync(
        IWegmarkerlDbContext db,
        Trip trip,
        ShareLink share,
        DateOnly today,
        CancellationToken cancellationToken)
    {
        JournalChapter? chapter;
        if (share.JournalChapterId.HasValue)
        {
            chapter = await db.JournalChapters
                .AsNoTracking()
                .FirstOrDefaultAsync(c => c.Id == share.JournalChapterId.Value && c.TripId == trip.Id, cancellationToken);
            if (chapter is null || chapter.OwnerUserId != share.CreatedByUserId)
            {
                return null;
            }
        }
        else
        {
            // Only an Owner creates chapterless links, but a non-Owner's link loses its chapter id when that chapter is deleted
            // with its user, so it serves only while its creator is an Owner.
            var creatorIsOwner = await db.TripMembers
                .AsNoTracking()
                .AnyAsync(m => m.TripId == trip.Id && m.UserId == share.CreatedByUserId && m.Role == TripRole.Owner, cancellationToken);
            if (!creatorIsOwner)
            {
                return null;
            }

            var ownerUserId = trip.SharedJournalEnabled ? (Guid?)null : share.CreatedByUserId;
            chapter = await db.JournalChapters
                .AsNoTracking()
                .FirstOrDefaultAsync(
                    c => c.TripId == trip.Id && c.OwnerUserId == ownerUserId && c.State == JournalChapterState.Active,
                    cancellationToken);
        }

        // Never publish another Owner's cover or markers: on a shared chapter use the link creator's own.
        var bookOwner = chapter?.OwnerUserId ?? share.CreatedByUserId;

        var context = JournalDayFactBuilder.Build(JournalDayFactBuilder.FromTrip(trip, today)).Context;
        var existing = JournalDocumentJson.TryDeserialize(chapter?.DocumentJson);
        var filled = existing is not null && chapter?.State == JournalChapterState.Archived
            ? existing
            : JournalAutoFillRules.EnsureAutoFilled(existing, context).Document;

        var tripImages = TripImages(trip, context.Days);
        var shownDayIds = JournalShareDocument.ShownDayIds(context.Days, today);
        var shownCountryCodes = trip.Days
            .Where(d => shownDayIds.Contains(d.Id))
            .SelectMany(d => d.Stops)
            .Select(s => s.CountryCode)
            .Select(CountryCode.Normalize)
            .OfType<string>()
            .ToHashSet(StringComparer.Ordinal);
        var book = JournalBookDocumentJson.TryDeserialize(await db.JournalBooks
            .AsNoTracking()
            .Where(b => b.UserId == bookOwner)
            .Select(b => b.DocumentJson)
            .FirstOrDefaultAsync(cancellationToken));
        var view = JournalShareDocument.Build(
            filled, context.Days, tripImages, today, share.IncludeTickets, shownCountryCodes, trip.Id, book?.Markers);

        var cover = JournalShareDocument.BuildCover(
            book,
            JournalShareDocument.ShareableImageIds(context.Days, tripImages, today));

        var allowed = new HashSet<Guid>(view.AllowedImageIds);
        if (cover.PhotoAttachmentId is { } coverPhoto)
        {
            allowed.Add(coverPhoto);
        }

        return new ResolvedJournalShare(context, view, cover, allowed);
    }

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
