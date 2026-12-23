using Microsoft.EntityFrameworkCore;
using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Businesslogic.Services;

public sealed class JournalService(
    IWegmarkerlDbContext db,
    ITripAuthorizationService auth,
    TimeProvider timeProvider)
{
    private const int MaxSaveAttempts = 3;

    internal sealed record Membership(Guid TripId, Guid UserId, TripRole Role, bool SharingEnabled, JournalMemberState State)
    {
        public bool InSharedChapter => JournalMembershipRules.IsInSharedChapter(SharingEnabled, Role, State);

        public bool CanEdit(JournalChapter chapter) =>
            chapter.OwnerUserId is null
                ? InSharedChapter
                : chapter.OwnerUserId == UserId && chapter.State != JournalChapterState.Archived;
    }

    internal async Task<Membership> LoadMembershipAsync(Guid tripId, Guid userId, CancellationToken cancellationToken) =>
        await (
            from m in db.TripMembers.AsNoTracking()
            where m.TripId == tripId && m.UserId == userId
            join t in db.Trips.AsNoTracking() on m.TripId equals t.Id
            select new Membership(t.Id, m.UserId, m.Role, t.SharedJournalEnabled, m.JournalState))
            .FirstOrDefaultAsync(cancellationToken)
        ?? throw new ForbiddenException("You do not have access to this trip.");

    /// Both parts are null while a copy waits to be taken: the person then has no active chapter.
    internal async Task<(JournalChapterDto? Chapter, JournalDocument? Document)> EnsureAndGetActiveChapterAsync(
        Membership membership,
        JournalAutoFillContext autoFillContext,
        IReadOnlyDictionary<Guid, string>? displayNamesByUserId = null,
        CancellationToken cancellationToken = default)
    {
        var (tripId, userId) = (membership.TripId, membership.UserId);

        for (var attempt = 0; attempt < MaxSaveAttempts; attempt++)
        {
            var existing = await FindActiveChapterAsync(membership, cancellationToken);
            if (existing is null)
            {
                // The caller may have read the membership before someone joined, left or switched sharing.
                var current = await LoadMembershipAsync(tripId, userId, cancellationToken);
                if (current != membership)
                {
                    membership = current;
                    existing = await FindActiveChapterAsync(membership, cancellationToken);
                }
            }

            if (existing is null && !membership.InSharedChapter
                && await db.JournalChapters.AnyAsync(
                    c => c.TripId == tripId && c.OwnerUserId == userId && c.State == JournalChapterState.Waiting,
                    cancellationToken))
            {
                return (null, null);
            }

            var existingDoc = existing is null ? null : JournalDocumentJson.TryDeserialize(existing.DocumentJson);
            // A private journal note must never reach the shared chapter; decided after membership is current.
            var fillContext = membership.InSharedChapter ? autoFillContext with { LegacyNoteText = null } : autoFillContext;
            var fillResult = JournalAutoFillRules.EnsureAutoFilled(existingDoc, fillContext);
            var chapter = existing;

            if (chapter is null)
            {
                chapter = JournalChapterFactory.Create(
                    tripId,
                    membership.InSharedChapter ? null : userId,
                    JournalDocumentJson.Serialize(fillResult.Document),
                    JournalDocumentValidator.CurrentSchemaVersion,
                    userId,
                    timeProvider.GetUtcNow());
                db.JournalChapters.Add(chapter);
            }
            else if (fillResult.Changed)
            {
                chapter.Write(
                    JournalDocumentJson.Serialize(fillResult.Document),
                    timeProvider.GetUtcNow(),
                    schemaVersion: JournalDocumentValidator.CurrentSchemaVersion);
            }

            try
            {
                await db.SaveChangesAsync(cancellationToken);
                var dto = await ToChapterDtoAsync(chapter, canEdit: true, displayNamesByUserId, cancellationToken);
                return (dto, fillResult.Document);
            }
            catch (DbUpdateException) when (attempt < MaxSaveAttempts - 1)
            {
                db.Entry(chapter).State = EntityState.Detached;
            }
        }

        throw new ConflictException("Unable to initialize journal chapter due to concurrent updates.");
    }

    private Task<JournalChapter?> FindActiveChapterAsync(Membership membership, CancellationToken cancellationToken) =>
        membership.InSharedChapter
            ? JournalChapterMoves.FindSharedAsync(db, membership.TripId, cancellationToken)
            : JournalChapterMoves.FindOwnAsync(
                db, membership.TripId, membership.UserId, JournalChapterState.Active, cancellationToken);

    public async Task<JournalChapterDto> SaveChapterAsync(
        Guid tripId,
        Guid userId,
        SaveJournalChapterRequest request,
        CancellationToken cancellationToken = default)
    {
        await auth.EnsureCanReadAsync(tripId, userId, cancellationToken);
        EnsureChapterReference(request.ChapterId, request.ExpectedRevision, "ExpectedRevision");

        var membership = await LoadMembershipAsync(tripId, userId, cancellationToken);
        var chapter = await db.JournalChapters
            .FirstOrDefaultAsync(c => c.Id == request.ChapterId && c.TripId == tripId, cancellationToken)
            ?? throw new NotFoundException("Journal chapter not found.");
        EnsureCanEditChapter(membership, chapter);

        var validated = await ValidateIncomingDocumentAsync(chapter, request.DocumentJson, cancellationToken);

        if (chapter.Revision != request.ExpectedRevision)
        {
            throw await ConflictAsync(tripId, userId, request.ChapterId, cancellationToken);
        }

        chapter.Write(
            JournalDocumentJson.Serialize(validated),
            timeProvider.GetUtcNow(),
            userId,
            JournalDocumentValidator.CurrentSchemaVersion);

        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            db.Entry(chapter).State = EntityState.Detached;
            throw await ConflictAsync(tripId, userId, request.ChapterId, cancellationToken);
        }

        return await ToChapterDtoAsync(chapter, canEdit: true, null, cancellationToken);
    }

    /// Null when the caller's active chapter is <paramref name="chapterId"/> and still at <paramref name="revision"/>.
    public async Task<JournalChapterDto?> GetChapterNewsAsync(
        Guid tripId,
        Guid userId,
        Guid chapterId,
        int revision,
        CancellationToken cancellationToken = default)
    {
        await auth.EnsureCanReadAsync(tripId, userId, cancellationToken);
        EnsureChapterReference(chapterId, revision, "Revision");

        var membership = await LoadMembershipAsync(tripId, userId, cancellationToken);
        Guid? ownerUserId = membership.InSharedChapter ? null : userId;
        var active = db.JournalChapters
            .AsNoTracking()
            .Where(c => c.Id == chapterId
                && c.TripId == tripId
                && c.OwnerUserId == ownerUserId
                && c.State == JournalChapterState.Active);

        var activeRevision = await active.Select(c => (int?)c.Revision).FirstOrDefaultAsync(cancellationToken)
            ?? throw new NotFoundException("Journal chapter not found.");
        if (activeRevision == revision)
        {
            return null;
        }

        var chapter = await active.FirstOrDefaultAsync(cancellationToken)
            ?? throw new NotFoundException("Journal chapter not found.");
        return await ToChapterDtoAsync(chapter, canEdit: true, null, cancellationToken);
    }

    private static void EnsureCanEditChapter(Membership membership, JournalChapter chapter)
    {
        if (!membership.CanEdit(chapter))
        {
            throw new ForbiddenException("You do not have permission to edit this journal chapter.");
        }
    }

    private static void EnsureChapterReference(Guid chapterId, int revision, string revisionName)
    {
        if (chapterId == Guid.Empty)
        {
            throw new ValidationException("ChapterId is required.");
        }

        if (revision < 1)
        {
            throw new ValidationException($"{revisionName} must be at least 1.");
        }
    }

    /// The document to store: validated against the trip, with the server-owned parts of the stored one carried over.
    private async Task<JournalDocument> ValidateIncomingDocumentAsync(
        JournalChapter chapter,
        string? incomingJson,
        CancellationToken cancellationToken)
    {
        var tripImageIds = await db.Attachments
            .AsNoTracking()
            .Where(a => a.TripId == chapter.TripId && a.Kind == AttachmentKind.Image)
            .Select(a => a.Id)
            .ToListAsync(cancellationToken);

        var allowedImageSet = new HashSet<Guid>(tripImageIds);
        var documentJson = await DropDeletedImageReferencesAsync(incomingJson, cancellationToken);
        var unlockedCountryCodes = await GetUnlockedCountryCodesAsync(chapter.TripId, cancellationToken);
        var storedDocument = JournalDocumentJson.TryDeserialize(chapter.DocumentJson);
        var existingStamps = JournalStampRules.ExistingStamps(storedDocument);
        var validated = JournalDocumentValidator.ValidateOrThrow(
            documentJson,
            allowedImageSet,
            unlockedCountryCodes,
            existingStamps);
        JournalLegacyNoteMarker.Reconcile(validated, storedDocument);
        JournalRetiredDays.Carry(storedDocument, validated);
        JournalStampRules.CarryRetiredStamps(storedDocument, validated);
        return validated;
    }

    // Reads membership and chapter again: someone removed in the meantime must not get the latest shared document.
    private async Task<JournalConflictException> ConflictAsync(
        Guid tripId,
        Guid userId,
        Guid chapterId,
        CancellationToken cancellationToken)
    {
        var membership = await LoadMembershipAsync(tripId, userId, cancellationToken);
        var latest = await db.JournalChapters
            .AsNoTracking()
            .FirstOrDefaultAsync(c => c.Id == chapterId && c.TripId == tripId, cancellationToken)
            ?? throw new NotFoundException("Journal chapter not found.");
        EnsureCanEditChapter(membership, latest);
        return new JournalConflictException(
            "This journal chapter was updated by someone else.",
            await ToChapterDtoAsync(latest, canEdit: true, null, cancellationToken));
    }

    // Drop only ids with no attachment row (deleted meanwhile); foreign ids must still reach the validator.
    private async Task<string?> DropDeletedImageReferencesAsync(string? documentJson, CancellationToken cancellationToken)
    {
        var document = JournalDocumentJson.TryDeserialize(documentJson);
        if (document is null)
        {
            return documentJson;
        }

        var referenced = JournalAttachmentReferences.ReferencedIds(document);
        if (referenced.Count == 0)
        {
            return documentJson;
        }

        var existing = await db.Attachments
            .AsNoTracking()
            .Where(a => referenced.Contains(a.Id))
            .Select(a => a.Id)
            .ToListAsync(cancellationToken);
        var missing = referenced.Except(existing).ToHashSet();
        return missing.Count > 0 && JournalAttachmentReferences.RemoveDeleted(document, missing)
            ? JournalDocumentJson.Serialize(document)
            : documentJson;
    }

    internal async Task<string> NewDocumentJsonAsync(Guid tripId, Guid? legacyNoteUserId, CancellationToken cancellationToken)
    {
        var autoFill = await BuildAutoFillContextAsync(tripId, legacyNoteUserId, cancellationToken);
        return JournalDocumentJson.Serialize(JournalAutoFillRules.EnsureAutoFilled(null, autoFill).Document);
    }

    public async Task SyncLegacyNoteToExistingChapterAsync(
        Guid tripId,
        Guid userId,
        string normalizedText,
        CancellationToken cancellationToken = default)
    {
        var chapter = await JournalChapterMoves.FindOwnAsync(
            db, tripId, userId, JournalChapterState.Active, cancellationToken);
        if (chapter is null)
        {
            return;
        }

        var doc = JournalDocumentJson.TryDeserialize(chapter.DocumentJson);
        if (doc?.Pages is null)
        {
            return;
        }

        var note = JournalLegacyNoteMarker.FindSyncTarget(doc);
        if (note is null)
        {
            return;
        }

        note.Text = normalizedText;
        note.LegacyNote = null;
        JournalLegacyNoteMarker.Mark(note);
        chapter.Write(JournalDocumentJson.Serialize(doc), timeProvider.GetUtcNow(), userId);
        await db.SaveChangesAsync(cancellationToken);
    }

    public async Task<JournalAutoFillContext> BuildAutoFillContextAsync(
        Guid tripId,
        Guid? legacyNoteUserId,
        CancellationToken cancellationToken = default)
    {
        var today = timeProvider.LocalToday();
        var trip = await LoadTripDatesAsync(tripId, cancellationToken);
        var rows = (await JournalTripFactsLoader.LoadAsync(db, [tripId], cancellationToken))[tripId];

        string? legacyNoteText = null;
        if (legacyNoteUserId.HasValue)
        {
            legacyNoteText = await db.JournalNotes
                .AsNoTracking()
                .Where(n => n.TripId == tripId && n.UserId == legacyNoteUserId.Value)
                .Select(n => n.Text)
                .FirstOrDefaultAsync(cancellationToken);
        }

        var facts = rows.ToFacts(trip.Id, trip.StartDate, trip.EndDate, today);
        return JournalDayFactBuilder.Build(facts, legacyNoteText).Context;
    }

    public async Task<IReadOnlySet<string>> GetUnlockedCountryCodesAsync(
        Guid tripId,
        CancellationToken cancellationToken = default)
    {
        var today = timeProvider.LocalToday();
        var trip = await LoadTripDatesAsync(tripId, cancellationToken);

        var days = await db.TripDays
            .AsNoTracking()
            .Where(d => d.TripId == tripId)
            .Select(d => new JournalFactDay(d.Id, d.Kind, d.Date, d.SortOrder))
            .ToListAsync(cancellationToken);

        var stops = await (
            from d in db.TripDays.AsNoTracking()
            where d.TripId == tripId
            join s in db.TripStops.AsNoTracking() on d.Id equals s.TripDayId
            where s.CountryCode != null
            select new JournalFactStop(s.Id, d.Id, s.Title, s.CountryCode, s.SortOrder)
        ).ToListAsync(cancellationToken);

        var facts = new JournalTripFacts(trip.Id, trip.StartDate, trip.EndDate, today, days, stops, [], [], []);
        return new HashSet<string>(JournalDayFactBuilder.Build(facts).UnlockedCountryCodes, StringComparer.Ordinal);
    }

    private sealed record TripDates(Guid Id, DateOnly? StartDate, DateOnly? EndDate);

    private async Task<TripDates> LoadTripDatesAsync(Guid tripId, CancellationToken cancellationToken) =>
        await db.Trips
            .AsNoTracking()
            .Where(t => t.Id == tripId)
            .Select(t => new TripDates(t.Id, t.StartDate, t.EndDate))
            .FirstOrDefaultAsync(cancellationToken)
        ?? throw new NotFoundException("Trip not found.");

    internal async Task<JournalChapterDto> ToChapterDtoAsync(
        JournalChapter chapter,
        bool canEdit,
        IReadOnlyDictionary<Guid, string>? displayNamesByUserId,
        CancellationToken cancellationToken)
    {
        string? updatedByDisplayName = null;
        if (chapter.UpdatedByUserId is { } updatedById)
        {
            if (displayNamesByUserId is not null &&
                displayNamesByUserId.TryGetValue(updatedById, out var cachedName))
            {
                updatedByDisplayName = cachedName;
            }
            else
            {
                updatedByDisplayName = await db.Users
                    .AsNoTracking()
                    .Where(u => u.Id == updatedById)
                    .Select(u => u.DisplayName)
                    .FirstOrDefaultAsync(cancellationToken);
            }
        }

        var documentJson = chapter.DocumentJson;
        var schemaVersion = chapter.SchemaVersion;
        if (schemaVersion < JournalDocumentValidator.CurrentSchemaVersion &&
            JournalDocumentJson.TryDeserialize(documentJson) is { } upgraded)
        {
            documentJson = JournalDocumentJson.Serialize(upgraded);
            schemaVersion = JournalDocumentValidator.CurrentSchemaVersion;
        }

        return new JournalChapterDto(
            chapter.Id,
            chapter.TripId,
            IsShared: chapter.OwnerUserId is null,
            chapter.OwnerUserId,
            schemaVersion,
            documentJson,
            chapter.Revision,
            canEdit,
            chapter.UpdatedByUserId,
            updatedByDisplayName,
            chapter.CreatedAt,
            chapter.UpdatedAt);
    }
}
