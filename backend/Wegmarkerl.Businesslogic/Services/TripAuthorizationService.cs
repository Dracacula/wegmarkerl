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
            .Include(t => t.Attachments)
            .FirstOrDefaultAsync(t => t.Id == share.TripId, cancellationToken)
            ?? throw new NotFoundException("Trip not found.");

        var today = DateOnly.FromDateTime(_time.GetLocalNow().DateTime);

        string? journalChapterDocumentJson = null;
        if (share.JournalChapterId.HasValue)
        {
            journalChapterDocumentJson = await db.JournalChapters
                .AsNoTracking()
                .Where(c => c.Id == share.JournalChapterId.Value && c.TripId == share.TripId)
                .Select(c => c.DocumentJson)
                .FirstOrDefaultAsync(cancellationToken);

            if (journalChapterDocumentJson is not null && AtlasRules.IsTripStarted(trip.StartDate, trip.EndDate, today))
            {
                var existingDoc = JournalDocumentJson.TryDeserialize(journalChapterDocumentJson);
                if (existingDoc is not null && existingDoc.GeneratedDayKeys.Contains(JournalAutoFillRules.IntroKey))
                {
                    var autoFillContext = BuildAutoFillContextFromTrip(trip, today);
                    var fillResult = JournalAutoFillRules.EnsureAutoFilled(existingDoc, autoFillContext);
                    if (fillResult.Changed)
                    {
                        journalChapterDocumentJson = JournalDocumentJson.Serialize(fillResult.Document);
                    }
                }
            }
        }

        if (!ShareScopeRules.CanAccessAttachment(
            trip,
            share,
            attachment,
            DateTimeOffset.UtcNow,
            journalChapterDocumentJson,
            today))
        {
            throw new ForbiddenException("Attachment is not accessible under this share link.");
        }

        return attachment;
    }

    private static JournalAutoFillContext BuildAutoFillContextFromTrip(Trip trip, DateOnly today)
    {
        var orderedDays = trip.Days
            .OrderBy(d => d.SortOrder)
            .ThenBy(d => d.Id)
            .ToList();

        var stopDayById = new Dictionary<Guid, Guid>();
        var legDayById = new Dictionary<Guid, Guid>();
        var dayIdsWithStops = new HashSet<Guid>();
        foreach (var day in orderedDays)
        {
            if (day.Stops.Count > 0)
            {
                dayIdsWithStops.Add(day.Id);
            }

            foreach (var stop in day.Stops)
            {
                stopDayById[stop.Id] = day.Id;
            }

            foreach (var leg in day.Legs)
            {
                legDayById[leg.Id] = day.Id;
            }
        }

        var dayIds = orderedDays.Select(d => d.Id).ToHashSet();
        JournalAttachmentRef AsRef(Attachment a) => new(a.Id, a.OwnerType, a.OwnerId, a.CreatedAt, a.BookingCode);
        var photoIdsByDay = JournalDayAttachmentRules.PhotoIdsByDay(
            trip.Attachments.Where(a => a.Kind == AttachmentKind.Image).Select(AsRef),
            dayIds, stopDayById, legDayById);
        var ticketByDay = JournalDayAttachmentRules.TicketsByDay(
            trip.Attachments.Where(a => a.Kind is AttachmentKind.TicketPdf or AttachmentKind.TicketImage).Select(AsRef),
            dayIds,
            stopDayById,
            legDayById,
            orderedDays.SelectMany(d => d.Legs).ToDictionary(
                l => l.Id,
                l => new JournalLegSource(
                    l.Id, l.Mode, l.Carrier, l.LineOrFlightNumber, l.BookingRef, l.DepartureTime, l.FromStopId, l.ToStopId)),
            orderedDays.SelectMany(d => d.Stops).ToDictionary(s => s.Id, s => s.Title));

        var dayFacts = new List<JournalAutoFillDayFact>(orderedDays.Count);
        var resolvedDateByDayId = new Dictionary<Guid, DateOnly?>(orderedDays.Count);
        var dayOrdinal = 0;
        foreach (var day in orderedDays)
        {
            int? ordinal = null;
            if (day.Kind == TripDayKind.Day)
            {
                dayOrdinal++;
                ordinal = dayOrdinal;
            }

            var resolvedDate = AtlasRules.ResolveDayDate(trip.StartDate, trip.EndDate, day.Kind, day.Date, ordinal);
            resolvedDateByDayId[day.Id] = resolvedDate;
            dayFacts.Add(new JournalAutoFillDayFact(
                day.Id,
                day.Kind,
                resolvedDate,
                ordinal,
                day.SortOrder,
                dayIdsWithStops.Contains(day.Id),
                photoIdsByDay.GetValueOrDefault(day.Id) ?? [],
                ticketByDay.GetValueOrDefault(day.Id),
                HasWeather: false));
        }

        var unlockedCountryCodes = JournalStampRules.UnlockedCountryCodesInOrder(
            trip.StartDate,
            trip.EndDate,
            orderedDays
                .SelectMany(d => d.Stops.OrderBy(s => s.SortOrder))
                .Select(s => new JournalStopFact(s.CountryCode, resolvedDateByDayId.GetValueOrDefault(s.TripDayId))),
            today);

        return new JournalAutoFillContext(
            trip.Id,
            trip.StartDate,
            trip.EndDate,
            today,
            dayFacts,
            unlockedCountryCodes);
    }
}
