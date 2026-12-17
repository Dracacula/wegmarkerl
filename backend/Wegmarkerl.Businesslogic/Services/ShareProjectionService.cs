using Microsoft.EntityFrameworkCore;
using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Wegmarkerl.Entities.Helpers;

namespace Wegmarkerl.Businesslogic.Services;

public sealed class ShareProjectionService(
    IWegmarkerlDbContext db,
    ITripAuthorizationService auth,
    ITokenGenerator tokenGenerator,
    ShareTokenCache shareTokens,
    JournalService? journalService = null,
    TimeProvider? timeProvider = null)
{
    private readonly TimeProvider _time = timeProvider ?? TimeProvider.System;
    private readonly JournalService _journalService = journalService ?? new JournalService(db, auth, timeProvider ?? TimeProvider.System);

    /// <summary>
    /// True when the token belongs to an active (not revoked, not expired) share link.
    /// Both results are cached briefly because map tiles call this once per tile; "invalid" wins,
    /// so a revoke is never undone by a lookup that was still in flight.
    /// </summary>
    public async Task<bool> IsShareActiveAsync(string? token, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(token) || token.Length > 256)
        {
            return false;
        }

        if (shareTokens.Lookup(token) is { } known)
        {
            return known;
        }

        try
        {
            await auth.ResolveActiveShareAsync(token, cancellationToken);
            return true;
        }
        catch (NotFoundException)
        {
            return false;
        }
    }

    public async Task<IReadOnlyList<ShareLinkDto>> ListSharesAsync(
        Guid tripId,
        Guid userId,
        string? baseOrigin = null,
        CancellationToken cancellationToken = default)
    {
        await auth.EnsureIsOwnerAsync(tripId, userId, cancellationToken);

        var now = DateTimeOffset.UtcNow;
        var links = await db.ShareLinks
            .AsNoTracking()
            .Where(s => s.TripId == tripId && s.RevokedAt == null)
            .ToListAsync(cancellationToken);

        var activeLinks = links
            .Where(s => ShareScopeRules.IsActive(s, now))
            .OrderByDescending(s => s.CreatedAt)
            .ToList();

        return await MapShareLinksWithCreatorsAsync(activeLinks, baseOrigin, cancellationToken);
    }

    public async Task<ShareLinkDto> CreateShareAsync(
        Guid tripId,
        Guid userId,
        CreateShareLinkRequest request,
        string? baseOrigin = null,
        CancellationToken cancellationToken = default)
    {
        await auth.EnsureIsOwnerAsync(tripId, userId, cancellationToken);

        if (!Enum.IsDefined(request.ScopeType))
        {
            throw new ValidationException("Invalid share scope type.");
        }

        var label = string.IsNullOrWhiteSpace(request.Label) ? "Shared Link" : request.Label.Trim();
        if (label.Length > 200)
        {
            throw new ValidationException("Share label must be at most 200 characters.");
        }

        var now = DateTimeOffset.UtcNow;
        var expiresAtUtc = request.ExpiresAt?.ToUniversalTime();
        if (expiresAtUtc.HasValue && expiresAtUtc.Value <= now)
        {
            throw new ValidationException("Expiry date must be in the future.");
        }

        var scopedDayIds = request.ScopedDayIds?.Distinct().ToList() ?? [];
        var scopedStopIds = request.ScopedStopIds?.Distinct().ToList() ?? [];
        var includePrivateNotes = request.IncludePrivateNotes;
        var includeTickets = request.IncludeTickets;
        var includeJournal = false;

        if (request.ScopeType == ShareScopeType.Days)
        {
            if (request.IncludeJournal)
            {
                throw new ValidationException("Including the travel journal is only supported for FullTrip or Journal share links.");
            }
            if (scopedDayIds.Count == 0)
            {
                throw new ValidationException("Select at least one day to share.");
            }
            var validDayCount = await db.TripDays.CountAsync(
                d => d.TripId == tripId && scopedDayIds.Contains(d.Id),
                cancellationToken);
            if (validDayCount != scopedDayIds.Count)
            {
                throw new ValidationException("One or more selected days do not belong to this trip.");
            }
            scopedStopIds = [];
        }
        else if (request.ScopeType == ShareScopeType.Stops)
        {
            if (request.IncludeJournal)
            {
                throw new ValidationException("Including the travel journal is only supported for FullTrip or Journal share links.");
            }
            if (scopedStopIds.Count == 0)
            {
                throw new ValidationException("Select at least one stop to share.");
            }
            var validStopCount = await db.TripStops.CountAsync(
                s => scopedStopIds.Contains(s.Id) && db.TripDays.Any(d => d.Id == s.TripDayId && d.TripId == tripId),
                cancellationToken);
            if (validStopCount != scopedStopIds.Count)
            {
                throw new ValidationException("One or more selected stops do not belong to this trip.");
            }
            scopedDayIds = [];
        }
        else if (request.ScopeType == ShareScopeType.Journal)
        {
            scopedDayIds = [];
            scopedStopIds = [];
            includePrivateNotes = false;
            includeTickets = false;
            includeJournal = true;
        }
        else
        {
            scopedDayIds = [];
            scopedStopIds = [];
            includeJournal = request.IncludeJournal;
        }

        var link = new ShareLink
        {
            Id = Guid.NewGuid(),
            TripId = tripId,
            Token = tokenGenerator.GenerateUrlSafeToken(32),
            Label = label,
            ScopeType = request.ScopeType,
            ScopedDayIds = scopedDayIds,
            ScopedStopIds = scopedStopIds,
            IncludePrivateNotes = includePrivateNotes,
            IncludeTickets = includeTickets,
            IncludeJournal = includeJournal,
            JournalChapterId = null,
            ExpiresAt = expiresAtUtc,
            CreatedByUserId = userId,
            CreatedAt = now
        };

        db.ShareLinks.Add(link);
        await db.SaveChangesAsync(cancellationToken);

        var creatorName = await db.Users
            .AsNoTracking()
            .Where(u => u.Id == userId)
            .Select(u => u.DisplayName)
            .FirstOrDefaultAsync(cancellationToken);

        return DtoMapper.ToDto(link, baseOrigin, creatorName);
    }

    public async Task RevokeShareAsync(
        Guid tripId,
        Guid shareId,
        Guid userId,
        CancellationToken cancellationToken = default)
    {
        await auth.EnsureIsOwnerAsync(tripId, userId, cancellationToken);

        var link = await db.ShareLinks
            .FirstOrDefaultAsync(s => s.Id == shareId && s.TripId == tripId, cancellationToken)
            ?? throw new NotFoundException("Share link not found.");

        if (link.RevokedAt is null)
        {
            link.RevokedAt = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync(cancellationToken);
        }
        // Revoking takes effect for map tiles immediately, even against a lookup still in flight.
        shareTokens.RememberInvalid(link.Token);
    }

    public async Task<IReadOnlyList<ShareLinkDto>> ListJournalSharesAsync(
        Guid tripId,
        Guid actingUserId,
        string? baseOrigin = null,
        CancellationToken cancellationToken = default)
    {
        var role = await auth.EnsureCanReadAsync(tripId, actingUserId, cancellationToken);
        if (role == TripRole.Viewer)
        {
            throw new ForbiddenException("Only trip Owners and Editors can manage journal share links.");
        }

        var now = DateTimeOffset.UtcNow;
        var query = db.ShareLinks
            .AsNoTracking()
            .Where(s => s.TripId == tripId && s.RevokedAt == null && s.ScopeType == ShareScopeType.Journal);

        query = role == TripRole.Owner
            ? query.Where(s => s.JournalChapterId == null)
            : query.Where(s => s.CreatedByUserId == actingUserId && s.JournalChapterId != null);

        var links = await query.ToListAsync(cancellationToken);
        var activeLinks = links
            .Where(s => ShareScopeRules.IsActive(s, now))
            .OrderByDescending(s => s.CreatedAt)
            .ToList();

        return await MapShareLinksWithCreatorsAsync(activeLinks, baseOrigin, cancellationToken);
    }

    public async Task<ShareLinkDto> CreateJournalShareAsync(
        Guid tripId,
        Guid actingUserId,
        CreateJournalShareRequest? request,
        string? baseOrigin = null,
        CancellationToken cancellationToken = default)
    {
        var role = await auth.EnsureCanReadAsync(tripId, actingUserId, cancellationToken);
        if (role == TripRole.Viewer)
        {
            throw new ForbiddenException("Only trip Owners and Editors can create journal share links.");
        }

        var label = string.IsNullOrWhiteSpace(request?.Label) ? "Travel Journal" : request!.Label!.Trim();
        if (label.Length > 200)
        {
            throw new ValidationException("Share label must be at most 200 characters.");
        }

        var now = DateTimeOffset.UtcNow;
        var expiresAtUtc = request?.ExpiresAt?.ToUniversalTime();
        if (expiresAtUtc.HasValue && expiresAtUtc.Value <= now)
        {
            throw new ValidationException("Expiry date must be in the future.");
        }

        Guid? journalChapterId = null;
        if (role == TripRole.Editor)
        {
            var trip = await db.Trips
                .AsNoTracking()
                .Where(t => t.Id == tripId)
                .Select(t => new { t.Id, t.SharedJournalEnabled })
                .FirstOrDefaultAsync(cancellationToken)
                ?? throw new NotFoundException("Trip not found.");

            var member = await db.TripMembers
                .AsNoTracking()
                .FirstOrDefaultAsync(m => m.TripId == tripId && m.UserId == actingUserId, cancellationToken)
                ?? throw new ForbiddenException("You do not have access to this trip.");

            var usingPersonalChapter = !trip.SharedJournalEnabled || member.UseSharedJournal == false;
            if (!usingPersonalChapter)
            {
                throw new ForbiddenException("Editors can only share a personal journal chapter when not using the shared journal.");
            }

            var existingPersonalId = await db.JournalChapters
                .AsNoTracking()
                .Where(c => c.TripId == tripId && c.OwnerUserId == actingUserId)
                .Select(c => (Guid?)c.Id)
                .FirstOrDefaultAsync(cancellationToken);

            if (existingPersonalId.HasValue)
            {
                journalChapterId = existingPersonalId.Value;
            }
            else
            {
                var autoFill = await _journalService.BuildAutoFillContextAsync(tripId, actingUserId, cancellationToken);
                var (ensuredChapter, _) = await _journalService.EnsureAndGetActiveChapterAsync(
                    tripId,
                    actingUserId,
                    role,
                    sharedJournalEnabled: false,
                    useSharedJournal: false,
                    autoFill,
                    displayNamesByUserId: null,
                    cancellationToken);
                journalChapterId = ensuredChapter.Id;
            }
        }

        var link = new ShareLink
        {
            Id = Guid.NewGuid(),
            TripId = tripId,
            Token = tokenGenerator.GenerateUrlSafeToken(32),
            Label = label,
            ScopeType = ShareScopeType.Journal,
            ScopedDayIds = [],
            ScopedStopIds = [],
            IncludePrivateNotes = false,
            IncludeTickets = false,
            IncludeJournal = true,
            JournalChapterId = journalChapterId,
            ExpiresAt = expiresAtUtc,
            CreatedByUserId = actingUserId,
            CreatedAt = now
        };

        db.ShareLinks.Add(link);
        await db.SaveChangesAsync(cancellationToken);

        var creatorName = await db.Users
            .AsNoTracking()
            .Where(u => u.Id == actingUserId)
            .Select(u => u.DisplayName)
            .FirstOrDefaultAsync(cancellationToken);

        return DtoMapper.ToDto(link, baseOrigin, creatorName);
    }

    public async Task RevokeJournalShareAsync(
        Guid tripId,
        Guid shareId,
        Guid actingUserId,
        CancellationToken cancellationToken = default)
    {
        var role = await auth.EnsureCanReadAsync(tripId, actingUserId, cancellationToken);
        if (role == TripRole.Viewer)
        {
            throw new ForbiddenException("Only trip Owners and Editors can revoke journal share links.");
        }

        var link = await db.ShareLinks
            .FirstOrDefaultAsync(s => s.Id == shareId && s.TripId == tripId, cancellationToken)
            ?? throw new NotFoundException("Share link not found.");

        if (role != TripRole.Owner &&
            (link.CreatedByUserId != actingUserId || link.ScopeType != ShareScopeType.Journal))
        {
            throw new ForbiddenException("You can only revoke your own journal share links.");
        }

        if (link.RevokedAt is null)
        {
            link.RevokedAt = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync(cancellationToken);
        }

        shareTokens.RememberInvalid(link.Token);
    }

    public async Task<SharedTripDto> GetSharedTripAsync(string token, CancellationToken cancellationToken = default)
    {
        var share = await auth.ResolveActiveShareAsync(token, cancellationToken);

        var trip = await db.Trips
            .AsNoTracking()
            .Include(t => t.Days)
                .ThenInclude(d => d.Stops)
            .Include(t => t.Days)
                .ThenInclude(d => d.Legs)
            .Include(t => t.Attachments)
            .FirstOrDefaultAsync(t => t.Id == share.TripId, cancellationToken)
            ?? throw new NotFoundException("Trip not found.");

        var categories = await db.Categories
            .AsNoTracking()
            .Where(c => c.TripId == null || c.TripId == trip.Id)
            .OrderBy(c => c.SortOrder)
            .Select(c => DtoMapper.ToDto(c))
            .ToListAsync(cancellationToken);

        var projection = ShareScopeRules.Project(trip, share);
        var redactBookingCode = !share.IncludeTickets;

        var dayDtos = projection.Days.Select(pd =>
        {
            var stopDtos = pd.Stops.Select(ps =>
                DtoMapper.ToDto(
                    ps.Stop,
                    ps.Attachments,
                    overrideNotes: ps.Notes,
                    useOverrideNotes: true,
                    overrideBookingRef: ps.BookingRef,
                    useOverrideBookingRef: true,
                    redactAttachmentBookingCodes: redactBookingCode,
                    overrideIsPrivateNotes: ps.Stop.IsPrivateNotes && share.IncludePrivateNotes)).ToList();

            var legDtos = pd.Legs.Select(pl =>
                DtoMapper.ToDto(pl.Leg, overrideBookingRef: pl.BookingRef, useOverrideBookingRef: true)).ToList();

            return new TripDayDto(
                pd.Day.Id,
                pd.Day.Kind,
                pd.Day.Date,
                pd.Day.Title,
                pd.Day.SortOrder,
                pd.Notes,
                stopDtos,
                legDtos);
        }).ToList();

        SharedJournalDto? sharedJournal = null;
        if (share.ScopeType == ShareScopeType.Journal || share.IncludeJournal)
        {
            var categoryNameById = categories.ToDictionary(c => c.Id, c => c.Name);
            sharedJournal = await BuildSharedJournalAsync(trip, share, categoryNameById, cancellationToken);
        }

        var isJournalOnly = share.ScopeType == ShareScopeType.Journal;
        return new SharedTripDto(
            trip.Id,
            trip.Title,
            isJournalOnly ? null : trip.Description,
            trip.StartDate,
            trip.EndDate,
            projection.CoverAttachmentId,
            projection.GeneralNotes,
            share.ScopeType,
            isJournalOnly ? false : share.IncludePrivateNotes,
            isJournalOnly ? false : share.IncludeTickets,
            isJournalOnly ? [] : categories,
            dayDtos,
            projection.TripAttachments.Select(a => DtoMapper.ToDto(a, redactBookingCode)).ToList(),
            share.Label,
            sharedJournal);
    }

    private async Task<SharedJournalDto?> BuildSharedJournalAsync(
        Trip trip,
        ShareLink share,
        IReadOnlyDictionary<Guid, string> categoryNameById,
        CancellationToken cancellationToken)
    {
        var today = DateOnly.FromDateTime(_time.GetLocalNow().DateTime);
        var now = DateTimeOffset.UtcNow;
        var isStarted = AtlasRules.IsTripStarted(trip.StartDate, trip.EndDate, today);

        JournalChapter? chapter;
        if (share.JournalChapterId.HasValue)
        {
            chapter = await db.JournalChapters
                .AsNoTracking()
                .FirstOrDefaultAsync(c => c.Id == share.JournalChapterId.Value && c.TripId == trip.Id, cancellationToken);

            if (chapter is null)
            {
                if (share.ScopeType == ShareScopeType.Journal)
                {
                    throw new NotFoundException("Shared journal chapter not found.");
                }
                return null;
            }
        }
        else
        {
            if (!isStarted)
            {
                return null;
            }

            if (trip.SharedJournalEnabled)
            {
                chapter = await db.JournalChapters
                    .AsNoTracking()
                    .FirstOrDefaultAsync(c => c.TripId == trip.Id && c.OwnerUserId == null, cancellationToken);
            }
            else
            {
                var ownerUserId = await db.TripMembers
                    .AsNoTracking()
                    .Where(m => m.TripId == trip.Id && m.Role == TripRole.Owner)
                    .OrderBy(m => m.AddedAt)
                    .Select(m => (Guid?)m.UserId)
                    .FirstOrDefaultAsync(cancellationToken)
                    ?? trip.CreatedByUserId;

                chapter = await db.JournalChapters
                    .AsNoTracking()
                    .FirstOrDefaultAsync(c => c.TripId == trip.Id && c.OwnerUserId == ownerUserId, cancellationToken);
            }
        }

        if (!isStarted && chapter is null)
        {
            return null;
        }

        string resolvedDocumentJson;
        int schemaVersion;
        if (isStarted)
        {
            var existingDoc = chapter is null ? null : JournalDocumentJson.TryDeserialize(chapter.DocumentJson);
            var autoFillContext = await _journalService.BuildAutoFillContextAsync(
                trip.Id,
                legacyNoteUserId: null,
                cancellationToken);
            var fillResult = JournalAutoFillRules.EnsureAutoFilled(existingDoc, autoFillContext);
            resolvedDocumentJson = !fillResult.Changed && chapter is not null
                ? chapter.DocumentJson
                : JournalDocumentJson.Serialize(fillResult.Document);
            schemaVersion = chapter?.SchemaVersion ?? JournalDocumentValidator.CurrentSchemaVersion;
        }
        else
        {
            resolvedDocumentJson = chapter!.DocumentJson;
            schemaVersion = chapter.SchemaVersion;
        }

        var isTripOver = AtlasRules.IsTripOver(trip.StartDate, trip.EndDate, today);
        var isActive = !isTripOver;

        var orderedDays = trip.Days
            .OrderBy(d => d.SortOrder)
            .ThenBy(d => d.Id)
            .ToList();

        var dayMetas = new List<(TripDay Day, int? DayNumber, DateOnly? ResolvedDate)>(orderedDays.Count);
        var dayMetaById = new Dictionary<Guid, (TripDay Day, int? DayNumber, DateOnly? ResolvedDate)>(orderedDays.Count);
        var stopDayById = new Dictionary<Guid, Guid>();
        var legDayById = new Dictionary<Guid, Guid>();
        Guid? firstDayId = null;
        Guid? lastDayId = null;
        var dayOrdinal = 0;

        foreach (var day in orderedDays)
        {
            int? dayNumber = null;
            if (day.Kind == TripDayKind.Day)
            {
                dayOrdinal++;
                dayNumber = dayOrdinal;
                firstDayId ??= day.Id;
                lastDayId = day.Id;
            }

            var resolvedDate = AtlasRules.ResolveDayDate(trip.StartDate, trip.EndDate, day.Kind, day.Date, dayNumber);
            var meta = (day, dayNumber, resolvedDate);
            dayMetas.Add(meta);
            dayMetaById[day.Id] = meta;

            foreach (var stop in day.Stops)
            {
                stopDayById[stop.Id] = day.Id;
            }

            foreach (var leg in day.Legs)
            {
                legDayById[leg.Id] = day.Id;
            }
        }

        var dayKindMetas = dayMetas.Where(m => m.Day.Kind == TripDayKind.Day).ToList();
        int? currentDayNumber = null;
        if (isActive && isStarted && dayKindMetas.Count > 0)
        {
            var exactToday = dayKindMetas.FirstOrDefault(m => m.ResolvedDate == today);
            if (exactToday.Day is not null)
            {
                currentDayNumber = exactToday.DayNumber;
            }
            else
            {
                var latestStarted = dayKindMetas
                    .Where(m => m.ResolvedDate.HasValue && m.ResolvedDate.Value <= today)
                    .LastOrDefault();
                currentDayNumber = latestStarted.Day is not null ? latestStarted.DayNumber : null;
            }
        }

        var startedDayMetas = isStarted
            ? dayMetas
                .Where(m => isTripOver || (m.ResolvedDate.HasValue && m.ResolvedDate.Value <= today))
                .ToList()
            : [];
        var startedDayIds = startedDayMetas.Select(m => m.Day.Id).ToHashSet();

        var dayDtos = startedDayMetas
            .Select(m => new JournalDayDto(
                m.Day.Id,
                m.DayNumber,
                m.Day.Kind,
                m.ResolvedDate,
                m.Day.Title,
                JournalAutoFillRules.IsUpcoming(m.ResolvedDate, today)))
            .ToList();

        var stops = new List<JournalStopDto>();
        var seenCountries = new HashSet<string>(StringComparer.Ordinal);
        var countries = new List<JournalCountryDto>();

        foreach (var dayMeta in startedDayMetas)
        {
            var orderedStops = dayMeta.Day.Stops
                .OrderBy(s => s.SortOrder)
                .ThenBy(s => s.Id);

            foreach (var stop in orderedStops)
            {
                var normalizedCode = string.IsNullOrWhiteSpace(stop.CountryCode)
                    ? null
                    : stop.CountryCode.Trim().ToUpperInvariant();

                string? categoryName = stop.CategoryId.HasValue && categoryNameById.TryGetValue(stop.CategoryId.Value, out var name)
                    ? name
                    : null;

                stops.Add(new JournalStopDto(
                    stop.Id,
                    dayMeta.Day.Id,
                    dayMeta.DayNumber,
                    stop.Title,
                    categoryName,
                    normalizedCode,
                    stop.Latitude,
                    stop.Longitude,
                    stop.StartTime,
                    stop.EndTime));

                if (normalizedCode is not null && seenCountries.Add(normalizedCode))
                {
                    countries.Add(new JournalCountryDto(
                        normalizedCode,
                        AtlasCountryState.Scratched,
                        IsFirstVisit: false));
                }
            }
        }

        var orderedImages = trip.Attachments
            .Where(a => a.Kind == AttachmentKind.Image)
            .OrderByDescending(a => a.CreatedAt)
            .ThenByDescending(a => a.Id)
            .ToList();

        var visibleImages = new List<JournalImageDto>(orderedImages.Count);
        foreach (var img in orderedImages)
        {
            Guid? rawDayId = img.OwnerType switch
            {
                AttachmentOwnerType.Day => dayMetaById.ContainsKey(img.OwnerId) ? img.OwnerId : null,
                AttachmentOwnerType.Stop => stopDayById.TryGetValue(img.OwnerId, out var sid) ? sid : null,
                AttachmentOwnerType.Leg => legDayById.TryGetValue(img.OwnerId, out var lid) ? lid : null,
                _ => null
            };

            if (!isStarted)
            {
                continue;
            }

            if (isActive && rawDayId.HasValue && !startedDayIds.Contains(rawDayId.Value))
            {
                continue;
            }

            if (!ShareScopeRules.CanAccessAttachment(trip, share, img, now, resolvedDocumentJson, today))
            {
                continue;
            }

            Guid? effectiveDayId = rawDayId;
            if (rawDayId.HasValue && dayMetaById.TryGetValue(rawDayId.Value, out var imgDayMeta))
            {
                if (imgDayMeta.Day.Kind == TripDayKind.Outbound && firstDayId.HasValue)
                {
                    effectiveDayId = firstDayId.Value;
                }
                else if (imgDayMeta.Day.Kind == TripDayKind.Return && lastDayId.HasValue)
                {
                    effectiveDayId = lastDayId.Value;
                }
            }

            visibleImages.Add(new JournalImageDto(
                img.Id,
                img.Label,
                img.OwnerType,
                img.OwnerId,
                effectiveDayId,
                img.CreatedAt));
        }

        return new SharedJournalDto(
            trip.Id,
            trip.Title,
            trip.StartDate,
            trip.EndDate,
            isActive,
            currentDayNumber,
            dayDtos,
            countries,
            stops,
            visibleImages,
            schemaVersion,
            resolvedDocumentJson);
    }

    private async Task<IReadOnlyList<ShareLinkDto>> MapShareLinksWithCreatorsAsync(
        IReadOnlyList<ShareLink> links,
        string? baseOrigin,
        CancellationToken cancellationToken)
    {
        if (links.Count == 0)
        {
            return [];
        }

        var creatorIds = links
            .Select(l => l.CreatedByUserId)
            .Distinct()
            .ToList();

        var displayNamesByUserId = await db.Users
            .AsNoTracking()
            .Where(u => creatorIds.Contains(u.Id))
            .ToDictionaryAsync(u => u.Id, u => u.DisplayName, cancellationToken);

        return links
            .Select(l => DtoMapper.ToDto(
                l,
                baseOrigin,
                displayNamesByUserId.TryGetValue(l.CreatedByUserId, out var name) ? name : null))
            .ToList();
    }
}
