using Microsoft.EntityFrameworkCore;
using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Businesslogic.Services;

/// <summary>The per-user book document: cover, bookplate and contents of one user's journal.</summary>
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

        var readable = await ResolveReadableImageIdsAsync(
            userId,
            JournalBookDocumentValidator.ReferencedPhotoIds(request.DocumentJson),
            cancellationToken);
        var validated = JournalBookDocumentValidator.Validate(request.DocumentJson, readable);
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

    /// <summary>A cover photo the user can no longer read is dropped from what is returned; the stored row is left alone.</summary>
    private async Task<JournalBookDto> ToDtoAsync(JournalBook row, Guid userId, CancellationToken cancellationToken)
    {
        var doc = JournalBookDocumentJson.TryDeserialize(row.DocumentJson);
        if (doc is null)
        {
            return DefaultBook() with { Revision = row.Revision, UpdatedAt = row.UpdatedAt };
        }

        if (doc.Cover?.PhotoAttachmentId is not { } coverPhotoId)
        {
            return ToStoredDto(row);
        }

        var readable = await ResolveReadableImageIdsAsync(userId, [coverPhotoId], cancellationToken);
        if (readable.Contains(coverPhotoId))
        {
            return ToStoredDto(row);
        }

        doc.Cover.PhotoAttachmentId = null;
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
