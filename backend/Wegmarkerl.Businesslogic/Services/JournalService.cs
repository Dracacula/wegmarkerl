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
                var created = new JournalChapter
                {
                    Id = Guid.NewGuid(),
                    TripId = tripId,
                    OwnerUserId = targetOwnerUserId,
                    SchemaVersion = JournalDocumentValidator.CurrentSchemaVersion,
                    DocumentJson = JournalDocumentJson.Serialize(fillResult.Document),
                    Revision = 1,
                    UpdatedByUserId = userId,
                    CreatedAt = now,
                    UpdatedAt = now
                };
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
                existing.DocumentJson = JournalDocumentJson.Serialize(fillResult.Document);
                existing.SchemaVersion = JournalDocumentValidator.CurrentSchemaVersion;
                existing.Revision++;
                existing.UpdatedAt = timeProvider.GetUtcNow();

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

        if (request.ChapterId == Guid.Empty)
        {
            throw new ValidationException("ChapterId is required.");
        }

        if (request.ExpectedRevision < 1)
        {
            throw new ValidationException("ExpectedRevision must be at least 1.");
        }

        var trip = await db.Trips
            .AsNoTracking()
            .Where(t => t.Id == tripId)
            .Select(t => new { t.Id, t.SharedJournalEnabled })
            .FirstOrDefaultAsync(cancellationToken)
            ?? throw new NotFoundException("Trip not found.");

        var member = await db.TripMembers
            .AsNoTracking()
            .FirstOrDefaultAsync(m => m.TripId == tripId && m.UserId == userId, cancellationToken)
            ?? throw new ForbiddenException("You do not have access to this trip.");

        var chapter = await db.JournalChapters
            .FirstOrDefaultAsync(c => c.Id == request.ChapterId && c.TripId == tripId, cancellationToken)
            ?? throw new NotFoundException("Journal chapter not found.");

        if (!CanEditChapter(chapter, trip.SharedJournalEnabled, role, member.UseSharedJournal, userId))
        {
            throw new ForbiddenException("You do not have permission to edit this journal chapter.");
        }

        var tripImageIds = await db.Attachments
            .AsNoTracking()
            .Where(a => a.TripId == tripId && a.Kind == AttachmentKind.Image)
            .Select(a => a.Id)
            .ToListAsync(cancellationToken);

        var allowedImageSet = new HashSet<Guid>(tripImageIds);
        var unlockedCountryCodes = await GetUnlockedCountryCodesAsync(tripId, cancellationToken);
        var storedDocument = JournalDocumentJson.TryDeserialize(chapter.DocumentJson);
        var existingStamps = JournalStampRules.ExistingStamps(storedDocument);
        var validated = JournalDocumentValidator.ValidateOrThrow(
            request.DocumentJson,
            allowedImageSet,
            unlockedCountryCodes,
            existingStamps);
        JournalLegacyNoteMarker.Reconcile(validated, storedDocument);
        JournalStampRules.CarryRetiredStamps(storedDocument, validated);

        if (chapter.Revision != request.ExpectedRevision)
        {
            var latestDto = await ToChapterDtoAsync(chapter, canEdit: true, null, cancellationToken);
            throw new JournalConflictException(
                "This journal chapter was updated by someone else.",
                latestDto);
        }

        var now = timeProvider.GetUtcNow();
        chapter.DocumentJson = JournalDocumentJson.Serialize(validated);
        chapter.SchemaVersion = JournalDocumentValidator.CurrentSchemaVersion;
        chapter.Revision++;
        chapter.UpdatedByUserId = userId;
        chapter.UpdatedAt = now;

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
            var latestDto = await ToChapterDtoAsync(
                latest,
                CanEditChapter(latest, trip.SharedJournalEnabled, role, member.UseSharedJournal, userId),
                null,
                cancellationToken);
            throw new JournalConflictException(
                "This journal chapter was updated by someone else.",
                latestDto);
        }

        return await ToChapterDtoAsync(chapter, canEdit: true, null, cancellationToken);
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
        // A shared chapter left behind by an earlier "off" is stale: the Owner's personal chapter holds the current work.
        var wasEnabled = trip.SharedJournalEnabled;

        JournalChapter activeChapter;

        if (sharedJournalEnabled)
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
                    var autoFill = await BuildAutoFillContextAsync(tripId, userId, cancellationToken);
                    var result = JournalAutoFillRules.EnsureAutoFilled(null, autoFill);
                    initialJson = JournalDocumentJson.Serialize(result.Document);
                    schemaVersion = JournalDocumentValidator.CurrentSchemaVersion;
                }

                sharedChapter = new JournalChapter
                {
                    Id = Guid.NewGuid(),
                    TripId = tripId,
                    OwnerUserId = null,
                    SchemaVersion = schemaVersion,
                    DocumentJson = initialJson,
                    Revision = 1,
                    UpdatedByUserId = userId,
                    CreatedAt = now,
                    UpdatedAt = now
                };
                db.JournalChapters.Add(sharedChapter);
            }
            else
            {
                if (!wasEnabled && ownerPersonal is not null)
                {
                    sharedChapter.DocumentJson = ownerPersonal.DocumentJson;
                    sharedChapter.SchemaVersion = ownerPersonal.SchemaVersion;
                    sharedChapter.Revision++;
                    sharedChapter.UpdatedByUserId = userId;
                    sharedChapter.UpdatedAt = now;
                }

                var autoFill = await BuildAutoFillContextAsync(tripId, userId, cancellationToken);
                var existingDoc = JournalDocumentJson.TryDeserialize(sharedChapter.DocumentJson);
                var result = JournalAutoFillRules.EnsureAutoFilled(existingDoc, autoFill);
                if (result.Changed)
                {
                    sharedChapter.DocumentJson = JournalDocumentJson.Serialize(result.Document);
                    sharedChapter.Revision++;
                    sharedChapter.UpdatedAt = now;
                }
            }

            activeChapter = sharedChapter;
        }
        else
        {
            trip.SharedJournalEnabled = false;

            if (sharedChapter is not null && wasEnabled)
            {
                if (ownerPersonal is not null)
                {
                    ownerPersonal.DocumentJson = sharedChapter.DocumentJson;
                    ownerPersonal.SchemaVersion = sharedChapter.SchemaVersion;
                    ownerPersonal.Revision++;
                    ownerPersonal.UpdatedByUserId = userId;
                    ownerPersonal.UpdatedAt = now;
                }
                else
                {
                    ownerPersonal = new JournalChapter
                    {
                        Id = Guid.NewGuid(),
                        TripId = tripId,
                        OwnerUserId = userId,
                        SchemaVersion = sharedChapter.SchemaVersion,
                        DocumentJson = sharedChapter.DocumentJson,
                        Revision = 1,
                        UpdatedByUserId = userId,
                        CreatedAt = now,
                        UpdatedAt = now
                    };
                    db.JournalChapters.Add(ownerPersonal);
                }

                // Preserve a snapshot for any opted-in Editor who does not yet have a personal chapter.
                var personalByOwner = chapters
                    .Where(c => c.OwnerUserId.HasValue)
                    .Select(c => c.OwnerUserId!.Value)
                    .ToHashSet();

                foreach (var editor in members.Where(m => m.Role == TripRole.Editor && m.UseSharedJournal == true))
                {
                    if (!personalByOwner.Contains(editor.UserId))
                    {
                        db.JournalChapters.Add(new JournalChapter
                        {
                            Id = Guid.NewGuid(),
                            TripId = tripId,
                            OwnerUserId = editor.UserId,
                            SchemaVersion = sharedChapter.SchemaVersion,
                            DocumentJson = sharedChapter.DocumentJson,
                            Revision = 1,
                            UpdatedByUserId = sharedChapter.UpdatedByUserId ?? editor.UserId,
                            CreatedAt = now,
                            UpdatedAt = now
                        });
                    }
                }
            }

            foreach (var member in members)
            {
                member.UseSharedJournal = null;
            }

            if (ownerPersonal is null)
            {
                var autoFill = await BuildAutoFillContextAsync(tripId, userId, cancellationToken);
                var result = JournalAutoFillRules.EnsureAutoFilled(null, autoFill);
                ownerPersonal = new JournalChapter
                {
                    Id = Guid.NewGuid(),
                    TripId = tripId,
                    OwnerUserId = userId,
                    SchemaVersion = JournalDocumentValidator.CurrentSchemaVersion,
                    DocumentJson = JournalDocumentJson.Serialize(result.Document),
                    Revision = 1,
                    UpdatedByUserId = userId,
                    CreatedAt = now,
                    UpdatedAt = now
                };
                db.JournalChapters.Add(ownerPersonal);
            }

            activeChapter = ownerPersonal;
        }

        await db.SaveChangesAsync(cancellationToken);

        var chapterDto = await ToChapterDtoAsync(activeChapter, canEdit: true, null, cancellationToken);
        return new JournalChapterStateDto(
            tripId,
            trip.SharedJournalEnabled,
            ownerMember.UseSharedJournal,
            chapterDto);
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

        var trip = await db.Trips
            .AsNoTracking()
            .Where(t => t.Id == tripId)
            .Select(t => new { t.Id, t.SharedJournalEnabled })
            .FirstOrDefaultAsync(cancellationToken)
            ?? throw new NotFoundException("Trip not found.");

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

        JournalElementDoc? firstNote = null;
        foreach (var page in doc.Pages)
        {
            firstNote = page.Elements?.FirstOrDefault(e => e.Type == "note");
            if (firstNote is not null)
            {
                break;
            }
        }

        if (firstNote is null)
        {
            return;
        }

        firstNote.Text = normalizedText;
        firstNote.LegacyNote = null;
        JournalLegacyNoteMarker.Mark(firstNote);
        chapter.DocumentJson = JournalDocumentJson.Serialize(doc);
        chapter.Revision++;
        chapter.UpdatedByUserId = userId;
        chapter.UpdatedAt = timeProvider.GetUtcNow();
        await db.SaveChangesAsync(cancellationToken);
    }

    public async Task<JournalAutoFillContext> BuildAutoFillContextAsync(
        Guid tripId,
        Guid? legacyNoteUserId,
        CancellationToken cancellationToken = default) =>
        (await BuildTripFactsAsync(tripId, legacyNoteUserId, cancellationToken)).Context;

    public async Task<IReadOnlySet<string>> GetUnlockedCountryCodesAsync(
        Guid tripId,
        CancellationToken cancellationToken = default) =>
        (await BuildTripFactsAsync(tripId, null, cancellationToken)).UnlockedCountryCodes;

    private async Task<(JournalAutoFillContext Context, IReadOnlySet<string> UnlockedCountryCodes)> BuildTripFactsAsync(
        Guid tripId,
        Guid? legacyNoteUserId,
        CancellationToken cancellationToken)
    {
        var today = DateOnly.FromDateTime(timeProvider.GetLocalNow().DateTime);

        var trip = await db.Trips
            .AsNoTracking()
            .Where(t => t.Id == tripId)
            .Select(t => new { t.Id, t.StartDate, t.EndDate })
            .FirstOrDefaultAsync(cancellationToken)
            ?? throw new NotFoundException("Trip not found.");

        var rawDays = await db.TripDays
            .AsNoTracking()
            .Where(d => d.TripId == tripId)
            .OrderBy(d => d.SortOrder)
            .ThenBy(d => d.Id)
            .Select(d => new { d.Id, d.Kind, d.Date, d.SortOrder })
            .ToListAsync(cancellationToken);

        var rawStops = await db.TripStops
            .AsNoTracking()
            .Where(s => s.TripDay != null && s.TripDay.TripId == tripId)
            .Select(s => new { s.Id, s.TripDayId, s.CountryCode, s.SortOrder, s.Title })
            .ToListAsync(cancellationToken);

        var rawLegs = await db.TravelLegs
            .AsNoTracking()
            .Where(l => l.TripDay != null && l.TripDay.TripId == tripId)
            .Select(l => new
            {
                l.TripDayId,
                Source = new JournalLegSource(
                    l.Id, l.Mode, l.Carrier, l.LineOrFlightNumber, l.DepartureTime, l.FromStopId, l.ToStopId)
            })
            .ToListAsync(cancellationToken);

        var rawImages = await db.Attachments
            .AsNoTracking()
            .Where(a => a.TripId == tripId && a.Kind == AttachmentKind.Image)
            .Select(a => new JournalAttachmentRef(a.Id, a.OwnerType, a.OwnerId, a.CreatedAt))
            .ToListAsync(cancellationToken);

        var rawTickets = await db.Attachments
            .AsNoTracking()
            .Where(a => a.TripId == tripId && (a.Kind == AttachmentKind.TicketPdf || a.Kind == AttachmentKind.TicketImage))
            .Select(a => new JournalAttachmentRef(a.Id, a.OwnerType, a.OwnerId, a.CreatedAt))
            .ToListAsync(cancellationToken);

        var rawWeather = await db.TripDayWeather
            .AsNoTracking()
            .Where(w => w.TripDay != null && w.TripDay.TripId == tripId)
            .Select(w => new JournalFactWeather(w.TripDayId, w.Date, w.Condition, w.TempMinC, w.TempMaxC, w.LocationLabel))
            .ToListAsync(cancellationToken);

        string? legacyNoteText = null;
        if (legacyNoteUserId.HasValue)
        {
            legacyNoteText = await db.JournalNotes
                .AsNoTracking()
                .Where(n => n.TripId == tripId && n.UserId == legacyNoteUserId.Value)
                .Select(n => n.Text)
                .FirstOrDefaultAsync(cancellationToken);
        }

        var facts = new JournalTripFacts(
            trip.Id,
            trip.StartDate,
            trip.EndDate,
            today,
            rawDays.Select(d => new JournalFactDay(d.Id, d.Kind, d.Date, d.SortOrder)).ToList(),
            rawStops.Select(s => new JournalFactStop(s.Id, s.TripDayId, s.Title, s.CountryCode, s.SortOrder)).ToList(),
            rawLegs.Select(l => new JournalFactLeg(l.Source, l.TripDayId)).ToList(),
            rawImages,
            rawTickets,
            rawWeather);
        var result = JournalDayFactBuilder.Build(facts, legacyNoteText);
        return (result.Context, new HashSet<string>(result.UnlockedCountryCodes, StringComparer.Ordinal));
    }

    private Task<JournalChapter?> FindChapterAsync(
        Guid tripId,
        Guid? ownerUserId,
        CancellationToken cancellationToken) =>
        ownerUserId is null
            ? db.JournalChapters.FirstOrDefaultAsync(
                c => c.TripId == tripId && c.OwnerUserId == null,
                cancellationToken)
            : db.JournalChapters.FirstOrDefaultAsync(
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
