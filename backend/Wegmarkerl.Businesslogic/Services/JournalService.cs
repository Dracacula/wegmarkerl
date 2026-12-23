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

    public static bool ShouldUseSharedChapter(bool sharedJournalEnabled, TripRole role, bool? useSharedJournal) =>
        sharedJournalEnabled &&
        (role == TripRole.Owner || (role == TripRole.Editor && useSharedJournal == true));

    public static bool CanEditChapter(
        JournalChapter chapter,
        bool sharedJournalEnabled,
        TripRole role,
        bool? useSharedJournal,
        Guid userId)
    {
        if (chapter.OwnerUserId is null)
        {
            return ShouldUseSharedChapter(sharedJournalEnabled, role, useSharedJournal);
        }

        return chapter.OwnerUserId == userId;
    }

    public async Task<(JournalChapterDto Chapter, JournalDocument Document)> EnsureAndGetActiveChapterAsync(
        Guid tripId,
        Guid userId,
        TripRole role,
        bool sharedJournalEnabled,
        bool? useSharedJournal,
        JournalAutoFillContext autoFillContext,
        IReadOnlyDictionary<Guid, string>? displayNamesByUserId = null,
        CancellationToken cancellationToken = default)
    {
        var useShared = ShouldUseSharedChapter(sharedJournalEnabled, role, useSharedJournal);
        Guid? targetOwnerUserId = useShared ? null : userId;

        for (var attempt = 0; attempt < MaxSaveAttempts; attempt++)
        {
            var existing = await FindChapterAsync(tripId, targetOwnerUserId, cancellationToken);
            var existingDoc = existing is null ? null : JournalDocumentJson.TryDeserialize(existing.DocumentJson);
            var fillResult = JournalAutoFillRules.EnsureAutoFilled(existingDoc, autoFillContext);

            if (existing is null)
            {
                var now = timeProvider.GetUtcNow();
                var created = JournalChapterFactory.Create(
                    tripId,
                    targetOwnerUserId,
                    JournalDocumentJson.Serialize(fillResult.Document),
                    JournalDocumentValidator.CurrentSchemaVersion,
                    userId,
                    now);
                db.JournalChapters.Add(created);

                try
                {
                    await db.SaveChangesAsync(cancellationToken);
                    var dto = await ToChapterDtoAsync(
                        created,
                        canEdit: true,
                        displayNamesByUserId,
                        cancellationToken);
                    return (dto, fillResult.Document);
                }
                catch (DbUpdateException)
                {
                    db.Entry(created).State = EntityState.Detached;
                    if (attempt == MaxSaveAttempts - 1)
                    {
                        throw;
                    }
                }
            }
            else if (fillResult.Changed)
            {
                existing.Write(
                    JournalDocumentJson.Serialize(fillResult.Document),
                    timeProvider.GetUtcNow(),
                    schemaVersion: JournalDocumentValidator.CurrentSchemaVersion);

                try
                {
                    await db.SaveChangesAsync(cancellationToken);
                    var dto = await ToChapterDtoAsync(
                        existing,
                        CanEditChapter(existing, sharedJournalEnabled, role, useSharedJournal, userId),
                        displayNamesByUserId,
                        cancellationToken);
                    return (dto, fillResult.Document);
                }
                catch (DbUpdateConcurrencyException)
                {
                    db.Entry(existing).State = EntityState.Detached;
                    if (attempt == MaxSaveAttempts - 1)
                    {
                        throw;
                    }
                }
            }
            else
            {
                var dto = await ToChapterDtoAsync(
                    existing,
                    CanEditChapter(existing, sharedJournalEnabled, role, useSharedJournal, userId),
                    displayNamesByUserId,
                    cancellationToken);
                return (dto, fillResult.Document);
            }
        }

        throw new ConflictException("Unable to initialize journal chapter due to concurrent updates.");
    }

    public async Task<JournalChapterDto> SaveChapterAsync(
        Guid tripId,
        Guid userId,
        SaveJournalChapterRequest request,
        CancellationToken cancellationToken = default)
    {
        var role = await auth.EnsureCanReadAsync(tripId, userId, cancellationToken);

        EnsureChapterReference(request.ChapterId, request.ExpectedRevision, "ExpectedRevision");

        var trip = await LoadJournalSharingAsync(tripId, cancellationToken);

        var member = await LoadMemberAsync(tripId, userId, cancellationToken);

        var chapter = await db.JournalChapters
            .FirstOrDefaultAsync(c => c.Id == request.ChapterId && c.TripId == tripId, cancellationToken)
            ?? throw new NotFoundException("Journal chapter not found.");

        if (!CanEditChapter(chapter, trip.SharedJournalEnabled, role, member.UseSharedJournal, userId))
        {
            throw new ForbiddenException("You do not have permission to edit this journal chapter.");
        }

        var validated = await ValidateIncomingDocumentAsync(chapter, request.DocumentJson, cancellationToken);

        if (chapter.Revision != request.ExpectedRevision)
        {
            throw await ConflictAsync(chapter, canEdit: true, cancellationToken);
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
            var latest = await db.JournalChapters
                .AsNoTracking()
                .FirstOrDefaultAsync(c => c.Id == request.ChapterId && c.TripId == tripId, cancellationToken)
                ?? throw new NotFoundException("Journal chapter not found.");
            throw await ConflictAsync(
                latest,
                CanEditChapter(latest, trip.SharedJournalEnabled, role, member.UseSharedJournal, userId),
                cancellationToken);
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
        var role = await auth.EnsureCanReadAsync(tripId, userId, cancellationToken);
        EnsureChapterReference(chapterId, revision, "Revision");

        var trip = await LoadJournalSharingAsync(tripId, cancellationToken);
        var member = await LoadMemberAsync(tripId, userId, cancellationToken);
        Guid? ownerUserId = ShouldUseSharedChapter(trip.SharedJournalEnabled, role, member.UseSharedJournal) ? null : userId;

        var active = await db.JournalChapters
            .AsNoTracking()
            .Where(c => c.TripId == tripId && c.OwnerUserId == ownerUserId)
            .Select(c => new { c.Id, c.Revision })
            .FirstOrDefaultAsync(cancellationToken);
        if (active?.Id != chapterId)
        {
            throw new NotFoundException("Journal chapter not found.");
        }

        if (active.Revision == revision)
        {
            return null;
        }

        var chapter = await db.JournalChapters
            .AsNoTracking()
            .FirstOrDefaultAsync(c => c.Id == chapterId && c.TripId == tripId, cancellationToken)
            ?? throw new NotFoundException("Journal chapter not found.");
        return await ToChapterDtoAsync(
            chapter,
            CanEditChapter(chapter, trip.SharedJournalEnabled, role, member.UseSharedJournal, userId),
            null,
            cancellationToken);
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

    internal sealed record JournalSharing(Guid Id, bool SharedJournalEnabled);

    internal async Task<JournalSharing> LoadJournalSharingAsync(Guid tripId, CancellationToken cancellationToken) =>
        await db.Trips
            .AsNoTracking()
            .Where(t => t.Id == tripId)
            .Select(t => new JournalSharing(t.Id, t.SharedJournalEnabled))
            .FirstOrDefaultAsync(cancellationToken)
        ?? throw new NotFoundException("Trip not found.");

    internal async Task<TripMember> LoadMemberAsync(Guid tripId, Guid userId, CancellationToken cancellationToken) =>
        await db.TripMembers
            .AsNoTracking()
            .FirstOrDefaultAsync(m => m.TripId == tripId && m.UserId == userId, cancellationToken)
        ?? throw new ForbiddenException("You do not have access to this trip.");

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

    private async Task<JournalConflictException> ConflictAsync(
        JournalChapter latest,
        bool canEdit,
        CancellationToken cancellationToken) =>
        new(
            "This journal chapter was updated by someone else.",
            await ToChapterDtoAsync(latest, canEdit, null, cancellationToken));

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

    public async Task<JournalChapterStateDto> UpdateSettingsAsync(
        Guid tripId,
        Guid userId,
        bool sharedJournalEnabled,
        CancellationToken cancellationToken = default)
    {
        await auth.EnsureIsOwnerAsync(tripId, userId, cancellationToken);

        var trip = await db.Trips
            .FirstOrDefaultAsync(t => t.Id == tripId, cancellationToken)
            ?? throw new NotFoundException("Trip not found.");

        var members = await db.TripMembers
            .Where(m => m.TripId == tripId)
            .ToListAsync(cancellationToken);

        var ownerMember = members.FirstOrDefault(m => m.UserId == userId)
            ?? throw new ForbiddenException("Owner permissions are required.");

        var chapters = await db.JournalChapters
            .Where(c => c.TripId == tripId)
            .ToListAsync(cancellationToken);

        var sharedChapter = chapters.FirstOrDefault(c => c.OwnerUserId is null);
        var ownerPersonal = chapters.FirstOrDefault(c => c.OwnerUserId == userId);
        var now = timeProvider.GetUtcNow();

        var activeChapter = sharedJournalEnabled
            ? await EnableSharedAsync(trip, ownerMember, sharedChapter, ownerPersonal, userId, now, cancellationToken)
            : await DisableSharedAsync(trip, members, chapters, sharedChapter, ownerPersonal, userId, now, cancellationToken);

        await db.SaveChangesAsync(cancellationToken);

        var chapterDto = await ToChapterDtoAsync(activeChapter, canEdit: true, null, cancellationToken);
        return new JournalChapterStateDto(
            tripId,
            trip.SharedJournalEnabled,
            ownerMember.UseSharedJournal,
            chapterDto);
    }

    private async Task<JournalChapter> EnableSharedAsync(
        Trip trip,
        TripMember ownerMember,
        JournalChapter? sharedChapter,
        JournalChapter? ownerPersonal,
        Guid userId,
        DateTimeOffset now,
        CancellationToken cancellationToken)
    {
        trip.SharedJournalEnabled = true;
        ownerMember.UseSharedJournal = true;

        if (sharedChapter is null)
        {
            string initialJson;
            int schemaVersion;
            if (ownerPersonal is not null)
            {
                initialJson = ownerPersonal.DocumentJson;
                schemaVersion = ownerPersonal.SchemaVersion;
            }
            else
            {
                initialJson = await NewDocumentJsonAsync(trip.Id, userId, cancellationToken);
                schemaVersion = JournalDocumentValidator.CurrentSchemaVersion;
            }

            sharedChapter = JournalChapterFactory.Create(trip.Id, null, initialJson, schemaVersion, userId, now);
            db.JournalChapters.Add(sharedChapter);
            return sharedChapter;
        }

        var autoFill = await BuildAutoFillContextAsync(trip.Id, userId, cancellationToken);
        var existingDoc = JournalDocumentJson.TryDeserialize(sharedChapter.DocumentJson);
        var result = JournalAutoFillRules.EnsureAutoFilled(existingDoc, autoFill);
        if (result.Changed)
        {
            sharedChapter.Write(JournalDocumentJson.Serialize(result.Document), now);
        }

        return sharedChapter;
    }

    private async Task<JournalChapter> DisableSharedAsync(
        Trip trip,
        IReadOnlyList<TripMember> members,
        IReadOnlyList<JournalChapter> chapters,
        JournalChapter? sharedChapter,
        JournalChapter? ownerPersonal,
        Guid userId,
        DateTimeOffset now,
        CancellationToken cancellationToken)
    {
        var wasEnabled = trip.SharedJournalEnabled;
        trip.SharedJournalEnabled = false;

        if (sharedChapter is not null && wasEnabled)
        {
            // Switching off never overwrites a personal chapter.
            var withPersonal = chapters
                .Where(c => c.OwnerUserId.HasValue)
                .Select(c => c.OwnerUserId!.Value)
                .ToHashSet();

            foreach (var member in members.Where(m =>
                !withPersonal.Contains(m.UserId) && ShouldUseSharedChapter(true, m.Role, m.UseSharedJournal)))
            {
                var copy = JournalChapterFactory.Create(
                    trip.Id,
                    member.UserId,
                    sharedChapter.DocumentJson,
                    sharedChapter.SchemaVersion,
                    sharedChapter.UpdatedByUserId ?? member.UserId,
                    now);
                db.JournalChapters.Add(copy);
                if (member.UserId == userId)
                {
                    ownerPersonal = copy;
                }
            }
        }

        foreach (var member in members)
        {
            member.UseSharedJournal = null;
        }

        if (ownerPersonal is null)
        {
            ownerPersonal = JournalChapterFactory.Create(
                trip.Id,
                userId,
                await NewDocumentJsonAsync(trip.Id, userId, cancellationToken),
                JournalDocumentValidator.CurrentSchemaVersion,
                userId,
                now);
            db.JournalChapters.Add(ownerPersonal);
        }

        return ownerPersonal;
    }

    private async Task<string> NewDocumentJsonAsync(Guid tripId, Guid userId, CancellationToken cancellationToken)
    {
        var autoFill = await BuildAutoFillContextAsync(tripId, userId, cancellationToken);
        return JournalDocumentJson.Serialize(JournalAutoFillRules.EnsureAutoFilled(null, autoFill).Document);
    }

    public async Task<JournalChapterStateDto> UpdateMembershipAsync(
        Guid tripId,
        Guid userId,
        bool useSharedJournal,
        CancellationToken cancellationToken = default)
    {
        var role = await auth.EnsureCanEditAsync(tripId, userId, cancellationToken);

        if (role == TripRole.Owner)
        {
            throw new ValidationException("Trip owners manage shared journal mode via journal settings.");
        }

        var trip = await LoadJournalSharingAsync(tripId, cancellationToken);

        if (useSharedJournal && !trip.SharedJournalEnabled)
        {
            throw new ValidationException("Shared journal is not enabled for this trip.");
        }

        var member = await db.TripMembers
            .FirstOrDefaultAsync(m => m.TripId == tripId && m.UserId == userId, cancellationToken)
            ?? throw new ForbiddenException("You do not have access to this trip.");

        member.UseSharedJournal = useSharedJournal;
        await db.SaveChangesAsync(cancellationToken);

        var autoFill = await BuildAutoFillContextAsync(tripId, userId, cancellationToken);
        var (chapterDto, _) = await EnsureAndGetActiveChapterAsync(
            tripId,
            userId,
            role,
            trip.SharedJournalEnabled,
            member.UseSharedJournal,
            autoFill,
            displayNamesByUserId: null,
            cancellationToken);

        return new JournalChapterStateDto(
            tripId,
            trip.SharedJournalEnabled,
            member.UseSharedJournal,
            chapterDto);
    }

    public async Task SyncLegacyNoteToExistingChapterAsync(
        Guid tripId,
        Guid userId,
        string normalizedText,
        CancellationToken cancellationToken = default)
    {
        var chapter = await FindChapterAsync(tripId, userId, cancellationToken);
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

    private Task<JournalChapter?> FindChapterAsync(
        Guid tripId,
        Guid? ownerUserId,
        CancellationToken cancellationToken) =>
        db.JournalChapters.FirstOrDefaultAsync(
            c => c.TripId == tripId && c.OwnerUserId == ownerUserId,
            cancellationToken);

    private async Task<JournalChapterDto> ToChapterDtoAsync(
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
