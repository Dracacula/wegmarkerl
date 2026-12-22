using Microsoft.EntityFrameworkCore;
using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Businesslogic.Storage;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Wegmarkerl.Entities.Helpers;

namespace Wegmarkerl.Businesslogic.Services;

public sealed class AttachmentService(
    IWegmarkerlDbContext db,
    ITripAuthorizationService auth,
    IFileStorage fileStorage,
    ISettingsStore settingsStore,
    PhotoRenditions renditions)
{
    private const int MaxJournalCleanupAttempts = 4;

    public const int MaxLabelLength = 200;
    public const int MaxExternalUrlLength = 1000;
    public const int MaxBookingCodeLength = 120;
    public const int MaxFileNameLength = 260;

    public async Task<AttachmentDto> UploadAsync(
        Guid tripId,
        Guid userId,
        AttachmentOwnerType ownerType,
        Guid ownerId,
        AttachmentKind kind,
        string label,
        string? bookingCode,
        string? externalUrl,
        Stream? fileStream,
        string? fileName,
        string? contentType,
        CancellationToken cancellationToken = default)
    {
        await auth.EnsureCanEditAsync(tripId, userId, cancellationToken);

        if (!Enum.IsDefined(ownerType))
        {
            throw new ValidationException("Invalid attachment owner type.");
        }

        if (!Enum.IsDefined(kind))
        {
            throw new ValidationException("Invalid attachment kind.");
        }

        var trimmedBookingCode = string.IsNullOrWhiteSpace(bookingCode) ? null : bookingCode.Trim();
        if (trimmedBookingCode is not null && trimmedBookingCode.Length > MaxBookingCodeLength)
        {
            throw new ValidationException($"Booking code must be at most {MaxBookingCodeLength} characters.");
        }

        var trimmedExternalUrl = string.IsNullOrWhiteSpace(externalUrl) ? null : externalUrl.Trim();
        if (trimmedExternalUrl is not null && trimmedExternalUrl.Length > MaxExternalUrlLength)
        {
            throw new ValidationException($"External URL must be at most {MaxExternalUrlLength} characters.");
        }

        var normalizedFileName = string.IsNullOrWhiteSpace(fileName) ? null : fileName.Trim();
        if (normalizedFileName is not null && normalizedFileName.Length > MaxFileNameLength)
        {
            throw new ValidationException($"File name must be at most {MaxFileNameLength} characters.");
        }

        string normalizedLabel;
        if (string.IsNullOrWhiteSpace(label))
        {
            var fallback = (normalizedFileName ?? trimmedExternalUrl ?? "Attachment").Trim();
            normalizedLabel = fallback.Length > MaxLabelLength ? fallback[..MaxLabelLength] : fallback;
        }
        else
        {
            normalizedLabel = label.Trim();
            if (normalizedLabel.Length > MaxLabelLength)
            {
                throw new ValidationException($"Attachment label must be at most {MaxLabelLength} characters.");
            }
        }

        if (kind == AttachmentKind.Link)
        {
            if (string.IsNullOrWhiteSpace(trimmedExternalUrl) ||
                !Uri.TryCreate(trimmedExternalUrl, UriKind.Absolute, out var uri) ||
                (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps))
            {
                throw new ValidationException("A valid http/https externalUrl is required for Link attachments.");
            }
        }
        else
        {
            if (fileStream is null || string.IsNullOrWhiteSpace(normalizedFileName))
            {
                throw new ValidationException("A file upload is required for non-link attachments.");
            }
        }

        await ValidateOwnerBelongsToTripAsync(tripId, ownerType, ownerId, cancellationToken);

        string? storageKey = null;
        string? storedContentType = null;
        long sizeBytes = 0;

        if (kind != AttachmentKind.Link)
        {
            var settings = await settingsStore.GetAsync(cancellationToken);
            var maxBytes = (long)settings.MaxUploadMb * 1024L * 1024L;
            var declaredContentType = contentType ?? "application/octet-stream";

            var (streamToSave, shouldDispose) = await ImageMetadataStripper.StripIfSupportedAsync(
                fileStream!,
                declaredContentType,
                maxBytes,
                cancellationToken);

            try
            {
                var stored = await fileStorage.SaveAsync(
                    streamToSave,
                    normalizedFileName!,
                    declaredContentType,
                    maxBytes,
                    cancellationToken);

                storageKey = stored.StorageKey;
                storedContentType = stored.ContentType;
                sizeBytes = stored.SizeBytes;
            }
            finally
            {
                if (shouldDispose)
                {
                    await streamToSave.DisposeAsync();
                }
            }
        }

        var attachment = new Attachment
        {
            Id = Guid.NewGuid(),
            TripId = tripId,
            OwnerType = ownerType,
            OwnerId = ownerId,
            Kind = kind,
            Label = normalizedLabel,
            FileName = normalizedFileName,
            StorageKey = storageKey,
            ContentType = storedContentType,
            SizeBytes = sizeBytes,
            ExternalUrl = trimmedExternalUrl,
            BookingCode = trimmedBookingCode,
            CreatedAt = DateTimeOffset.UtcNow
        };

        try
        {
            db.Attachments.Add(attachment);
            await db.SaveChangesAsync(cancellationToken);
        }
        catch
        {
            if (!string.IsNullOrEmpty(storageKey))
            {
                try
                {
                    await fileStorage.DeleteAsync(storageKey, CancellationToken.None);
                }
                catch
                {
                    // Best-effort cleanup if persisting attachment metadata fails
                }
            }
            throw;
        }

        return DtoMapper.ToDto(attachment);
    }

    public async Task<(Stream Stream, string ContentType, string FileName)> OpenAuthorizedAsync(
        Guid attachmentId,
        Guid userId,
        PhotoSize? size = null,
        CancellationToken cancellationToken = default)
    {
        var attachment = await auth.AuthorizeAttachmentAsync(attachmentId, userId, cancellationToken);
        return await OpenStorageStreamAsync(attachment, size, cancellationToken);
    }

    public async Task<(Stream Stream, string ContentType, string FileName)> OpenSharedAuthorizedAsync(
        string shareToken,
        Guid attachmentId,
        PhotoSize? size = null,
        CancellationToken cancellationToken = default)
    {
        var attachment = await auth.AuthorizeSharedAttachmentAsync(shareToken, attachmentId, cancellationToken);
        return await OpenStorageStreamAsync(attachment, size, cancellationToken);
    }

    public async Task DeleteAsync(
        Guid tripId,
        Guid attachmentId,
        Guid userId,
        CancellationToken cancellationToken = default)
    {
        await auth.EnsureCanEditAsync(tripId, userId, cancellationToken);

        var attachment = await db.Attachments
            .FirstOrDefaultAsync(a => a.Id == attachmentId && a.TripId == tripId, cancellationToken)
            ?? throw new NotFoundException("Attachment not found.");

        await DeleteAttachmentsCoreAsync(tripId, [attachment], touchTripOnCoverClear: true, trimJournal: true, cancellationToken);
    }

    public Task DeleteAttachmentsForStopAsync(
        Guid tripId,
        Guid stopId,
        CancellationToken cancellationToken = default) =>
        DeleteAttachmentsForStopAsync(tripId, stopId, removedLegIds: null, cancellationToken);

    public async Task DeleteAttachmentsForStopAsync(
        Guid tripId,
        Guid stopId,
        IReadOnlyCollection<Guid>? removedLegIds,
        CancellationToken cancellationToken = default)
    {
        var legIdSet = removedLegIds is { Count: > 0 } ? removedLegIds.ToList() : null;
        var attachments = await db.Attachments
            .Where(a => a.TripId == tripId && (
                (a.OwnerType == AttachmentOwnerType.Stop && a.OwnerId == stopId) ||
                (legIdSet != null && a.OwnerType == AttachmentOwnerType.Leg && legIdSet.Contains(a.OwnerId))))
            .ToListAsync(cancellationToken);

        await DeleteAttachmentsCoreAsync(tripId, attachments, touchTripOnCoverClear: false, trimJournal: true, cancellationToken);
    }

    /// <summary>
    /// Preserves attachments (such as uploaded train/flight tickets) belonging to legs that were
    /// replaced during stop insertion or reordering by re-attaching them to the parent trip so they
    /// remain visible in the trip's Tickets panel.
    /// </summary>
    public async Task ReassignLegAttachmentsToTripAsync(
        Guid tripId,
        IReadOnlyCollection<Guid> legIds,
        CancellationToken cancellationToken = default)
    {
        if (legIds.Count == 0)
        {
            return;
        }

        var legIdList = legIds.ToList();
        var attachments = await db.Attachments
            .Where(a => a.TripId == tripId && a.OwnerType == AttachmentOwnerType.Leg && legIdList.Contains(a.OwnerId))
            .ToListAsync(cancellationToken);

        if (attachments.Count == 0)
        {
            return;
        }

        foreach (var attachment in attachments)
        {
            attachment.OwnerType = AttachmentOwnerType.Trip;
            attachment.OwnerId = tripId;
        }

        await db.SaveChangesAsync(cancellationToken);
    }

    public Task DeleteAttachmentsForDayAsync(
        Guid tripId,
        Guid dayId,
        IReadOnlyCollection<Guid> stopIds,
        CancellationToken cancellationToken = default) =>
        DeleteAttachmentsForDayAsync(tripId, dayId, stopIds, legIds: null, cancellationToken);

    public async Task DeleteAttachmentsForDayAsync(
        Guid tripId,
        Guid dayId,
        IReadOnlyCollection<Guid> stopIds,
        IReadOnlyCollection<Guid>? legIds,
        CancellationToken cancellationToken = default)
    {
        var stopIdList = stopIds.Count > 0 ? stopIds.ToList() : [];
        var resolvedLegIds = legIds is not null
            ? legIds.ToList()
            : await db.TravelLegs
                .AsNoTracking()
                .Where(l => l.TripDayId == dayId)
                .Select(l => l.Id)
                .ToListAsync(cancellationToken);

        var attachments = await db.Attachments
            .Where(a => a.TripId == tripId && (
                (a.OwnerType == AttachmentOwnerType.Day && a.OwnerId == dayId) ||
                (stopIdList.Count > 0 && a.OwnerType == AttachmentOwnerType.Stop && stopIdList.Contains(a.OwnerId)) ||
                (resolvedLegIds.Count > 0 && a.OwnerType == AttachmentOwnerType.Leg && resolvedLegIds.Contains(a.OwnerId))))
            .ToListAsync(cancellationToken);

        await DeleteAttachmentsCoreAsync(tripId, attachments, touchTripOnCoverClear: false, trimJournal: true, cancellationToken);
    }

    public async Task DeleteAttachmentsForTripAsync(
        Guid tripId,
        CancellationToken cancellationToken = default)
    {
        var attachments = await db.Attachments
            .Where(a => a.TripId == tripId)
            .ToListAsync(cancellationToken);

        await DeleteAttachmentsCoreAsync(tripId, attachments, touchTripOnCoverClear: false, trimJournal: false, cancellationToken);
    }

    private async Task DeleteAttachmentsCoreAsync(
        Guid tripId,
        List<Attachment> attachments,
        bool touchTripOnCoverClear,
        bool trimJournal,
        CancellationToken cancellationToken)
    {
        if (attachments.Count == 0)
        {
            return;
        }

        var deletedIds = attachments.Select(a => a.Id).ToHashSet();
        var trip = await db.Trips.FirstOrDefaultAsync(t => t.Id == tripId, cancellationToken);
        if (trip is not null && trip.CoverAttachmentId.HasValue && deletedIds.Contains(trip.CoverAttachmentId.Value))
        {
            trip.CoverAttachmentId = null;
            if (touchTripOnCoverClear)
            {
                trip.UpdatedAt = DateTimeOffset.UtcNow;
            }
        }

        var storageKeys = attachments
            .Where(a => !string.IsNullOrEmpty(a.StorageKey))
            .Select(a => a.StorageKey!)
            .ToList();

        db.Attachments.RemoveRange(attachments);
        for (var attempt = 1; ; attempt++)
        {
            if (trimJournal)
            {
                await RemoveFromJournalChaptersAsync(tripId, attachments, cancellationToken);
                await RemoveFromJournalBooksAsync(attachments, cancellationToken);
            }

            try
            {
                await db.SaveChangesAsync(cancellationToken);
                break;
            }
            catch (DbUpdateConcurrencyException ex) when (attempt < MaxJournalCleanupAttempts && DetachConflictingRows(ex))
            {
            }
        }

        foreach (var storageKey in storageKeys)
        {
            await fileStorage.DeleteAsync(storageKey, cancellationToken);
        }
    }

    /// <summary>
    /// A journal row changed by someone else since it was read is dropped from the tracker so the cleanup re-reads and reapplies it; a row already deleted is simply gone.
    /// Any other conflicting row is not ours to resolve.
    /// </summary>
    private static bool DetachConflictingRows(DbUpdateConcurrencyException exception)
    {
        if (exception.Entries.Any(e => e.Entity is not (JournalChapter or JournalBook or Attachment)))
        {
            return false;
        }

        foreach (var entry in exception.Entries)
        {
            entry.State = EntityState.Detached;
        }

        return true;
    }

    /// <summary>A chapter that still placed a deleted image would fail validation on every later save, so the placements go in the same save.</summary>
    private async Task RemoveFromJournalChaptersAsync(
        Guid tripId,
        List<Attachment> attachments,
        CancellationToken cancellationToken)
    {
        var imageIds = attachments.Where(a => a.Kind == AttachmentKind.Image).Select(a => a.Id).ToHashSet();
        if (imageIds.Count == 0)
        {
            return;
        }

        var chapters = await db.JournalChapters.Where(c => c.TripId == tripId).ToListAsync(cancellationToken);
        var now = DateTimeOffset.UtcNow;
        foreach (var chapter in chapters)
        {
            if (!imageIds.Any(id => chapter.DocumentJson.Contains(id.ToString(), StringComparison.OrdinalIgnoreCase)))
            {
                continue;
            }

            var document = JournalDocumentJson.TryDeserialize(chapter.DocumentJson);
            if (document is null || !JournalAttachmentReferences.RemoveDeleted(document, imageIds))
            {
                continue;
            }

            chapter.DocumentJson = JournalDocumentJson.Serialize(document);
            chapter.SchemaVersion = JournalDocumentValidator.CurrentSchemaVersion;
            chapter.Revision++;
            chapter.UpdatedAt = now;
        }
    }

    /// <summary>A book still holding a deleted image would answer every later save with 400, so every user's book is cleaned in the same save and its revision bumped; an open client then gets a 409 with the cleaned document.</summary>
    private async Task RemoveFromJournalBooksAsync(List<Attachment> attachments, CancellationToken cancellationToken)
    {
        var imageIds = attachments.Where(a => a.Kind == AttachmentKind.Image).Select(a => a.Id).ToHashSet();
        if (imageIds.Count == 0)
        {
            return;
        }

        // One query per id: a list-of-substrings predicate does not translate. The tracked rows are shared, so a book is found once.
        var books = new Dictionary<Guid, JournalBook>();
        foreach (var id in imageIds.Select(i => i.ToString().ToLowerInvariant()))
        {
            foreach (var book in await db.JournalBooks.Where(b => b.DocumentJson.ToLower().Contains(id)).ToListAsync(cancellationToken))
            {
                books[book.UserId] = book;
            }
        }

        var now = DateTimeOffset.UtcNow;
        foreach (var book in books.Values)
        {
            var document = JournalBookDocumentJson.TryDeserialize(book.DocumentJson);
            if (document is null || !JournalBookAttachmentReferences.RemovePhotos(document, imageIds.Contains))
            {
                continue;
            }

            book.DocumentJson = JournalBookDocumentJson.Serialize(document);
            book.Revision++;
            book.UpdatedAt = now;
        }
    }

    private async Task<(Stream Stream, string ContentType, string FileName)> OpenStorageStreamAsync(
        Attachment attachment,
        PhotoSize? size,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrEmpty(attachment.StorageKey))
        {
            throw new NotFoundException("Attachment has no stored binary file.");
        }

        if (size is not null &&
            await renditions.OpenAsync(attachment.StorageKey, attachment.ContentType, size.Value, cancellationToken) is { } smaller)
        {
            return (smaller, PhotoRenditions.ContentType, Path.ChangeExtension(attachment.FileName ?? "photo", PhotoRenditions.Extension));
        }

        var stream = await fileStorage.OpenReadAsync(attachment.StorageKey, cancellationToken);
        return (stream, attachment.ContentType ?? "application/octet-stream", attachment.FileName ?? "attachment");
    }

    private async Task ValidateOwnerBelongsToTripAsync(
        Guid tripId,
        AttachmentOwnerType ownerType,
        Guid ownerId,
        CancellationToken cancellationToken)
    {
        var valid = ownerType switch
        {
            AttachmentOwnerType.Trip => ownerId == tripId,
            AttachmentOwnerType.Day => await db.TripDays.AnyAsync(d => d.Id == ownerId && d.TripId == tripId, cancellationToken),
            AttachmentOwnerType.Stop => await db.TripStops.AnyAsync(s => s.Id == ownerId && s.TripDay != null && s.TripDay.TripId == tripId, cancellationToken),
            AttachmentOwnerType.Leg => await db.TravelLegs.AnyAsync(l => l.Id == ownerId && l.TripDay != null && l.TripDay.TripId == tripId, cancellationToken),
            _ => false
        };

        if (!valid)
        {
            throw new ValidationException("Attachment owner does not belong to this trip.");
        }
    }
}
