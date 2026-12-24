using Microsoft.EntityFrameworkCore;
using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Businesslogic.Services;

public sealed class JournalBookService(
    IWegmarkerlDbContext db,
    ITripAuthorizationService auth,
    TimeProvider timeProvider)
{
    private const string ConflictMessage = "This book was updated elsewhere.";

    public async Task<JournalBookDto> GetAsync(Guid userId, CancellationToken cancellationToken = default)
    {
        var row = await db.JournalBooks
            .AsNoTracking()
            .FirstOrDefaultAsync(b => b.UserId == userId, cancellationToken);
        return row is null ? DefaultBook() : await ToDtoAsync(row, userId, cancellationToken);
    }

    public async Task<JournalBookDto> SaveAsync(
        Guid userId,
        SaveJournalBookRequest request,
        CancellationToken cancellationToken = default)
    {
        if (request.ExpectedRevision < 0)
        {
            throw new ValidationException("ExpectedRevision must not be negative.");
        }

        var documentJson = await DropDeletedPhotosAsync(request.DocumentJson, cancellationToken);
        var readable = await ResolveReadableImageIdsAsync(
            userId,
            JournalBookDocumentValidator.ReferencedPhotoIds(documentJson),
            cancellationToken);
        var validated = JournalBookDocumentValidator.Validate(documentJson, readable);
        if (!validated.IsValid || validated.Document is null)
        {
            throw new ValidationException(validated.Error ?? "Invalid book document.");
        }

        var json = JournalBookDocumentJson.Serialize(validated.Document);
        var now = timeProvider.GetUtcNow();
        var row = await db.JournalBooks.FirstOrDefaultAsync(b => b.UserId == userId, cancellationToken);

        if (row is null)
        {
            if (request.ExpectedRevision != 0)
            {
                throw new JournalBookConflictException(ConflictMessage, DefaultBook());
            }

            row = new JournalBook { UserId = userId, DocumentJson = json, Revision = 1, UpdatedAt = now };
            db.JournalBooks.Add(row);
            try
            {
                await db.SaveChangesAsync(cancellationToken);
            }
            catch (DbUpdateException)
            {
                db.Entry(row).State = EntityState.Detached;
                var conflict = await ConflictWithLatestAsync(userId, cancellationToken);
                if (conflict is null)
                {
                    throw;
                }

                throw conflict;
            }

            return ToStoredDto(row);
        }

        if (row.Revision != request.ExpectedRevision)
        {
            throw new JournalBookConflictException(ConflictMessage, await ToDtoAsync(row, userId, cancellationToken));
        }

        row.DocumentJson = json;
        row.Revision++;
        row.UpdatedAt = now;
        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            db.Entry(row).State = EntityState.Detached;
            var conflict = await ConflictWithLatestAsync(userId, cancellationToken);
            if (conflict is null)
            {
                throw;
            }

            throw conflict;
        }

        return ToStoredDto(row);
    }

    // Drop only ids with no attachment row (deleted meanwhile); foreign ids must still reach the validator.
    private async Task<string?> DropDeletedPhotosAsync(string? documentJson, CancellationToken cancellationToken)
    {
        var document = JournalBookDocumentJson.TryDeserialize(documentJson);
        if (document is null)
        {
            return documentJson;
        }

        var referenced = JournalBookAttachmentReferences.PhotoIds(document);
        if (referenced.Count == 0)
        {
            return documentJson;
        }

        var existing = (await db.Attachments
            .AsNoTracking()
            .Where(a => referenced.Contains(a.Id))
            .Select(a => a.Id)
            .ToListAsync(cancellationToken)).ToHashSet();
        return JournalBookAttachmentReferences.RemovePhotos(document, id => !existing.Contains(id))
            ? JournalBookDocumentJson.Serialize(document)
            : documentJson;
    }

    private static JournalBookDto DefaultBook() =>
        new(JournalBookDocumentJson.Serialize(JournalBookDocument.CreateDefault()), 0, null);

    private static JournalBookDto ToStoredDto(JournalBook row) =>
        new(row.DocumentJson, row.Revision, row.UpdatedAt);

    private async Task<JournalBookConflictException?> ConflictWithLatestAsync(Guid userId, CancellationToken cancellationToken)
    {
        var latest = await db.JournalBooks
            .AsNoTracking()
            .FirstOrDefaultAsync(b => b.UserId == userId, cancellationToken);
        return latest is null
            ? null
            : new JournalBookConflictException(ConflictMessage, await ToDtoAsync(latest, userId, cancellationToken));
    }

    // Unreadable photos are filtered from the response only; the stored row stays untouched.
    private async Task<JournalBookDto> ToDtoAsync(JournalBook row, Guid userId, CancellationToken cancellationToken)
    {
        var doc = JournalBookDocumentJson.TryDeserialize(row.DocumentJson);
        if (doc is null)
        {
            return DefaultBook() with { Revision = row.Revision, UpdatedAt = row.UpdatedAt };
        }

        var readable = await ResolveReadableImageIdsAsync(userId, JournalBookAttachmentReferences.PhotoIds(doc), cancellationToken);
        JournalBookAttachmentReferences.RemovePhotos(doc, id => !readable.Contains(id));
        return new JournalBookDto(JournalBookDocumentJson.Serialize(doc), row.Revision, row.UpdatedAt);
    }

    private async Task<IReadOnlySet<Guid>> ResolveReadableImageIdsAsync(
        Guid userId,
        IReadOnlyCollection<Guid> attachmentIds,
        CancellationToken cancellationToken)
    {
        if (attachmentIds.Count == 0)
        {
            return new HashSet<Guid>();
        }

        var images = await db.Attachments
            .AsNoTracking()
            .Where(a => attachmentIds.Contains(a.Id) && a.Kind == AttachmentKind.Image)
            .Select(a => new { a.Id, a.TripId })
            .ToListAsync(cancellationToken);

        var readableTrips = new HashSet<Guid>();
        foreach (var tripId in images.Select(i => i.TripId).Distinct())
        {
            try
            {
                await auth.EnsureCanReadAsync(tripId, userId, cancellationToken);
                readableTrips.Add(tripId);
            }
            catch (Exception ex) when (ex is ForbiddenException or NotFoundException)
            {
            }
        }

        return images.Where(i => readableTrips.Contains(i.TripId)).Select(i => i.Id).ToHashSet();
    }
}
