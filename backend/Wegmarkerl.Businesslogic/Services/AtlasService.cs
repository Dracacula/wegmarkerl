using System.Text;
using Microsoft.EntityFrameworkCore;
using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Businesslogic.Services;

public sealed class AtlasService(
    IWegmarkerlDbContext db,
    CountryLookup countryLookup,
    ITripAuthorizationService auth,
    TimeProvider timeProvider,
    JournalService? journalService = null)
{
    public const int MaxStrokesUtf8Bytes = 32_768;
    public const int MaxJournalNoteLength = 2000;
    private const int MaxSaveAttempts = 3;

    private readonly JournalService _journalService = journalService ?? new JournalService(db, auth, timeProvider);

    public async Task<AtlasResponseDto> GetAtlasAsync(Guid userId, CancellationToken cancellationToken = default)
    {
        var datedTrips = await (
            from m in db.TripMembers.AsNoTracking()
            where m.UserId == userId
            join t in db.Trips.AsNoTracking() on m.TripId equals t.Id
            where t.StartDate != null || t.EndDate != null
            select new TripDateHeader(t.Id, t.Title, t.StartDate, t.EndDate)
        ).ToListAsync(cancellationToken);

        if (datedTrips.Count == 0)
        {
            return new AtlasResponseDto(
                Array.Empty<AtlasCountryDto>(),
                0,
                0,
                0,
                Array.Empty<AtlasTripRouteDto>());
        }

        var tripMap = datedTrips.ToDictionary(t => t.TripId);
        var tripIds = tripMap.Keys.ToList();
        var dayDateMap = await LoadResolvedDayDatesAsync(tripIds, tripMap, cancellationToken);

        var rows = await (
            from d in db.TripDays.AsNoTracking()
            where tripIds.Contains(d.TripId)
            join s in db.TripStops.AsNoTracking() on d.Id equals s.TripDayId
            where s.CountryCode != null
            select new AtlasStopRow(
                d.TripId,
                d.SortOrder,
                d.Id,
                s.SortOrder,
                s.Id,
                s.Latitude,
                s.Longitude,
                s.CountryCode!)
        ).ToListAsync(cancellationToken);

        var scratches = await LoadUserScratchesAsync(userId, cancellationToken);
        var today = GetServerToday();

        var facts = rows
            .Select(r =>
            {
                var t = tripMap[r.TripId];
                dayDateMap.TryGetValue(r.DayId, out var stopDate);
                return new AtlasTripStopFact(t.TripId, t.Title, t.StartDate, t.EndDate, r.CountryCode, stopDate);
            })
            .ToList();
        var eval = AtlasRules.Evaluate(facts, scratches, today);

        var countries = eval.Countries
            .Select(c => new AtlasCountryDto(
                c.Code,
                c.State,
                c.FirstVisit is { } fv
                    ? new AtlasFirstVisitDto(fv.TripId, fv.TripTitle, fv.StartDate, fv.EndDate)
                    : null,
                c.AvailableOn,
                c.Strokes))
            .ToList();

        var routes = BuildUnlockedTripRoutes(rows, tripMap, dayDateMap, today);

        return new AtlasResponseDto(
            countries,
            eval.ScratchedCount,
            eval.UnderFoilCount,
            eval.PlannedCount,
            routes);
    }

    public async Task<int> GetWaitingCountAsync(Guid userId, CancellationToken cancellationToken = default)
    {
        var datedTrips = await (
            from m in db.TripMembers.AsNoTracking()
            where m.UserId == userId
            join t in db.Trips.AsNoTracking() on m.TripId equals t.Id
            where t.StartDate != null || t.EndDate != null
            select new TripDateHeader(t.Id, t.Title, t.StartDate, t.EndDate)
        ).ToListAsync(cancellationToken);

        if (datedTrips.Count == 0)
        {
            return 0;
        }

        var tripMap = datedTrips.ToDictionary(t => t.TripId);
        var tripIds = tripMap.Keys.ToList();
        var dayDateMap = await LoadResolvedDayDatesAsync(tripIds, tripMap, cancellationToken);

        var rawStops = await (
            from d in db.TripDays.AsNoTracking()
            where tripIds.Contains(d.TripId)
            join s in db.TripStops.AsNoTracking() on d.Id equals s.TripDayId
            where s.CountryCode != null
            select new { d.TripId, DayId = d.Id, CountryCode = s.CountryCode! }
        ).ToListAsync(cancellationToken);

        var stops = rawStops
            .Select(r =>
            {
                var t = tripMap[r.TripId];
                dayDateMap.TryGetValue(r.DayId, out var stopDate);
                return new AtlasTripStopFact(t.TripId, t.Title, t.StartDate, t.EndDate, r.CountryCode, stopDate);
            })
            .ToList();

        var scratches = await LoadUserScratchesAsync(userId, cancellationToken);
        var eval = AtlasRules.Evaluate(stops, scratches, GetServerToday());
        return eval.UnderFoilCount;
    }

    public async Task SaveScratchAsync(
        Guid userId,
        string? rawCode,
        string? strokes,
        CancellationToken cancellationToken = default)
    {
        var code = NormalizeAndValidateCode(rawCode);

        if (strokes is null)
        {
            throw new ValidationException("Strokes payload is required.");
        }

        if (Encoding.UTF8.GetByteCount(strokes) > MaxStrokesUtf8Bytes)
        {
            throw new ValidationException($"Strokes payload must be at most {MaxStrokesUtf8Bytes} UTF-8 bytes.");
        }

        if (!await IsCountryEarnedAsync(userId, code, cancellationToken))
        {
            throw new NotFoundException("Country is not under foil.");
        }

        for (var attempt = 0; attempt < MaxSaveAttempts; attempt++)
        {
            var existing = await db.CountryScratches
                .FirstOrDefaultAsync(c => c.UserId == userId && c.CountryCode == code, cancellationToken);

            if (existing?.ScratchedAt is not null)
            {
                throw new NotFoundException("Country is already scratched.");
            }

            var now = timeProvider.GetUtcNow();
            CountryScratch tracked;
            if (existing is not null)
            {
                existing.Strokes = strokes;
                existing.UpdatedAt = now;
                tracked = existing;
            }
            else
            {
                tracked = new CountryScratch
                {
                    UserId = userId,
                    CountryCode = code,
                    Strokes = strokes,
                    ScratchedAt = null,
                    UpdatedAt = now
                };
                db.CountryScratches.Add(tracked);
            }

            try
            {
                await db.SaveChangesAsync(cancellationToken);
                return;
            }
            catch (DbUpdateException)
            {
                db.Entry(tracked).State = EntityState.Detached;

                if (attempt == MaxSaveAttempts - 1)
                {
                    throw;
                }
            }
        }
    }

    public async Task RevealAsync(
        Guid userId,
        string? rawCode,
        CancellationToken cancellationToken = default)
    {
        var code = NormalizeAndValidateCode(rawCode);

        if (!await IsCountryEarnedAsync(userId, code, cancellationToken))
        {
            throw new NotFoundException("Country is not earned.");
        }

        for (var attempt = 0; attempt < MaxSaveAttempts; attempt++)
        {
            var existing = await db.CountryScratches
                .FirstOrDefaultAsync(c => c.UserId == userId && c.CountryCode == code, cancellationToken);

            if (existing?.ScratchedAt is not null)
            {
                // Idempotent reveal: do not overwrite original ScratchedAt.
                return;
            }

            var now = timeProvider.GetUtcNow();
            CountryScratch tracked;
            if (existing is not null)
            {
                existing.ScratchedAt = now;
                existing.Strokes = null;
                existing.UpdatedAt = now;
                tracked = existing;
            }
            else
            {
                tracked = new CountryScratch
                {
                    UserId = userId,
                    CountryCode = code,
                    Strokes = null,
                    ScratchedAt = now,
                    UpdatedAt = now
                };
                db.CountryScratches.Add(tracked);
            }

            try
            {
                await db.SaveChangesAsync(cancellationToken);
                return;
            }
            catch (DbUpdateException)
            {
                db.Entry(tracked).State = EntityState.Detached;

                if (attempt == MaxSaveAttempts - 1)
                {
                    throw;
                }
            }
        }
    }

    public async Task<JournalResponseDto> GetJournalAsync(
        Guid userId,
        CancellationToken cancellationToken = default)
    {
        var memberTrips = await (
            from m in db.TripMembers.AsNoTracking()
            where m.UserId == userId
            join t in db.Trips.AsNoTracking() on m.TripId equals t.Id
            select new JournalTripMemberRow(
                t.Id,
                t.Title,
                t.StartDate,
                t.EndDate,
                t.SharedJournalEnabled,
                m.Role,
                m.UseSharedJournal)
        ).ToListAsync(cancellationToken);

        var scratches = await LoadUserScratchesAsync(userId, cancellationToken);
        var today = GetServerToday();

        if (memberTrips.Count == 0)
        {
            return new JournalResponseDto(Array.Empty<JournalTripDto>(), 0, 0, today);
        }

        var memberTripIds = memberTrips.Select(t => t.TripId).ToList();
        var tripHeaderMap = memberTrips.ToDictionary(
            t => t.TripId,
            t => new TripDateHeader(t.TripId, t.Title, t.StartDate, t.EndDate));

        var allDays = await db.TripDays
            .AsNoTracking()
            .Where(d => memberTripIds.Contains(d.TripId))
            .OrderBy(d => d.SortOrder)
            .ThenBy(d => d.Id)
            .Select(d => new JournalDayRow(d.Id, d.TripId, d.Kind, d.Date, d.Title, d.SortOrder))
            .ToListAsync(cancellationToken);

        var daysByTrip = allDays
            .GroupBy(d => d.TripId)
            .ToDictionary(g => g.Key, g => g.ToList());

        var dayMetaByDayId = new Dictionary<Guid, ResolvedDayMeta>(allDays.Count);
        foreach (var trip in memberTrips)
        {
            if (!daysByTrip.TryGetValue(trip.TripId, out var tripDays))
            {
                continue;
            }

            var ordinal = 0;
            foreach (var day in tripDays)
            {
                int? dayNumber = null;
                if (day.Kind == TripDayKind.Day)
                {
                    ordinal++;
                    dayNumber = ordinal;
                }

                var resolvedDate = AtlasRules.ResolveDayDate(trip.StartDate, trip.EndDate, day.Kind, day.Date, dayNumber);
                dayMetaByDayId[day.Id] = new ResolvedDayMeta(day, dayNumber, resolvedDate);
            }
        }

        // Undated trips never unlock a country, so AtlasRules.Evaluate skips their stops.
        var allCountryStops = await (
            from d in db.TripDays.AsNoTracking()
            where memberTripIds.Contains(d.TripId)
            join s in db.TripStops.AsNoTracking() on d.Id equals s.TripDayId
            where s.CountryCode != null
            select new { d.TripId, DayId = d.Id, CountryCode = s.CountryCode! }
        ).ToListAsync(cancellationToken);

        var atlasFacts = allCountryStops
            .Select(r =>
            {
                var header = tripHeaderMap[r.TripId];
                dayMetaByDayId.TryGetValue(r.DayId, out var meta);
                return new AtlasTripStopFact(header.TripId, header.Title, header.StartDate, header.EndDate, r.CountryCode, meta?.ResolvedDate);
            })
            .ToList();

        var eval = AtlasRules.Evaluate(atlasFacts, scratches, today);
        var countryEvalByCode = eval.Countries.ToDictionary(c => c.Code, StringComparer.Ordinal);

        // The server is the only chronological sorter: dated trips first, undated ones by title, then id.
        var orderedTrips = memberTrips
            .Where(t => t.StartDate.HasValue || t.EndDate.HasValue)
            .OrderBy(t => (t.StartDate ?? t.EndDate)!.Value)
            .ThenBy(t => (t.EndDate ?? t.StartDate)!.Value)
            .ThenBy(t => t.TripId)
            .Concat(memberTrips
                .Where(t => !t.StartDate.HasValue && !t.EndDate.HasValue)
                .OrderBy(t => t.Title, StringComparer.OrdinalIgnoreCase)
                .ThenBy(t => t.Title, StringComparer.Ordinal)
                .ThenBy(t => t.TripId))
            .ToList();

        var qualifyingTripIds = orderedTrips.Select(t => t.TripId).ToList();

        var stopRows = await (
            from d in db.TripDays.AsNoTracking()
            where qualifyingTripIds.Contains(d.TripId)
            join s in db.TripStops.AsNoTracking() on d.Id equals s.TripDayId
            join c in db.Categories.AsNoTracking() on s.CategoryId equals c.Id into catGroup
            from cat in catGroup.DefaultIfEmpty()
            select new JournalStopRow(
                d.TripId,
                d.SortOrder,
                d.Id,
                s.SortOrder,
                s.Id,
                s.Title,
                cat != null ? cat.Name : null,
                s.CountryCode,
                s.Latitude,
                s.Longitude,
                s.StartTime,
                s.EndTime)
        ).ToListAsync(cancellationToken);

        var stopsByTrip = stopRows
            .GroupBy(s => s.TripId)
            .ToDictionary(g => g.Key, g => g.ToList());

        var legRows = await (
            from d in db.TripDays.AsNoTracking()
            where qualifyingTripIds.Contains(d.TripId)
            join l in db.TravelLegs.AsNoTracking() on d.Id equals l.TripDayId
            select new
            {
                d.TripId,
                l.TripDayId,
                Leg = new JournalLegSource(
                    l.Id, l.Mode, l.Carrier, l.LineOrFlightNumber, l.DepartureTime, l.FromStopId, l.ToStopId)
            }
        ).ToListAsync(cancellationToken);

        var legSourcesByTrip = legRows
            .GroupBy(l => l.TripId)
            .ToDictionary(g => g.Key, g => g.ToDictionary(l => l.Leg.Id, l => l.Leg));

        var legDayByTrip = legRows
            .GroupBy(l => l.TripId)
            .ToDictionary(g => g.Key, g => g.ToDictionary(l => l.Leg.Id, l => l.TripDayId));

        var notesByTrip = await db.JournalNotes
            .AsNoTracking()
            .Where(n => n.UserId == userId && qualifyingTripIds.Contains(n.TripId))
            .ToDictionaryAsync(n => n.TripId, n => n.Text, cancellationToken);

        var imageRows = await db.Attachments
            .AsNoTracking()
            .Where(a => qualifyingTripIds.Contains(a.TripId) && a.Kind == AttachmentKind.Image)
            .Select(a => new JournalImageRow(a.TripId, a.Id, a.Label, a.OwnerType, a.OwnerId, a.CreatedAt))
            .ToListAsync(cancellationToken);

        var imagesByTrip = imageRows
            .GroupBy(i => i.TripId)
            .ToDictionary(
                g => g.Key,
                g => g.OrderByDescending(i => i.CreatedAt)
                    .ThenByDescending(i => i.Id)
                    .ToList());

        var ticketRows = await db.Attachments
            .AsNoTracking()
            .Where(a => qualifyingTripIds.Contains(a.TripId)
                && (a.Kind == AttachmentKind.TicketPdf || a.Kind == AttachmentKind.TicketImage))
            .Select(a => new { a.TripId, Ref = new JournalAttachmentRef(a.Id, a.OwnerType, a.OwnerId, a.CreatedAt) })
            .ToListAsync(cancellationToken);

        var ticketsByTrip = ticketRows
            .GroupBy(t => t.TripId)
            .ToDictionary(g => g.Key, g => g.Select(t => t.Ref).ToList());

        var weatherRows = await (
            from d in db.TripDays.AsNoTracking()
            where qualifyingTripIds.Contains(d.TripId)
            join w in db.TripDayWeather.AsNoTracking() on d.Id equals w.TripDayId
            select new
            {
                d.TripId,
                Fact = new JournalFactWeather(w.TripDayId, w.Date, w.Condition, w.TempMinC, w.TempMaxC, w.LocationLabel)
            }
        ).ToListAsync(cancellationToken);

        var weatherByTrip = weatherRows
            .GroupBy(w => w.TripId)
            .ToDictionary(g => g.Key, g => g.Select(w => w.Fact).ToList());

        var memberDisplayRows = await (
            from m in db.TripMembers.AsNoTracking()
            where qualifyingTripIds.Contains(m.TripId)
            join u in db.Users.AsNoTracking() on m.UserId equals u.Id
            select new { m.TripId, m.UserId, m.Role, u.DisplayName }
        ).ToListAsync(cancellationToken);

        var ownerDisplayNameByTrip = new Dictionary<Guid, string>();
        var displayNamesByUserId = new Dictionary<Guid, string>();
        foreach (var row in memberDisplayRows)
        {
            displayNamesByUserId[row.UserId] = row.DisplayName;
            if (row.Role == TripRole.Owner && !ownerDisplayNameByTrip.ContainsKey(row.TripId))
            {
                ownerDisplayNameByTrip[row.TripId] = row.DisplayName;
            }
        }

        var trips = new List<JournalTripDto>(orderedTrips.Count);
        foreach (var trip in orderedTrips)
        {
            var isStarted = AtlasRules.IsTripStarted(trip.StartDate, trip.EndDate, today);
            var isTripOver = AtlasRules.IsTripOver(trip.StartDate, trip.EndDate, today);
            var isUpcoming = !isStarted;
            var isActive = isStarted && !isTripOver;

            var tripDayRows = daysByTrip.TryGetValue(trip.TripId, out var dList) ? dList : [];
            var tripDayMetas = tripDayRows.Select(d => dayMetaByDayId[d.Id]).ToList();
            var dayKindMetas = tripDayMetas.Where(m => m.Day.Kind == TripDayKind.Day).ToList();
            Guid? firstDayId = dayKindMetas.FirstOrDefault()?.Day.Id;
            Guid? lastDayId = dayKindMetas.LastOrDefault()?.Day.Id;

            int? currentDayNumber = null;
            if (isActive && dayKindMetas.Count > 0)
            {
                var exactToday = dayKindMetas.FirstOrDefault(m => m.ResolvedDate == today);
                if (exactToday is not null)
                {
                    currentDayNumber = exactToday.DayNumber;
                }
                else
                {
                    var latestStarted = dayKindMetas
                        .Where(m => m.ResolvedDate.HasValue && m.ResolvedDate.Value <= today)
                        .LastOrDefault();
                    currentDayNumber = latestStarted?.DayNumber;
                }
            }

            // Photos of days that have not arrived stay hidden; days and stops of the plan are always listed.
            var startedDayIds = tripDayMetas
                .Where(m => isTripOver || isUpcoming || (m.ResolvedDate.HasValue && m.ResolvedDate.Value <= today))
                .Select(m => m.Day.Id)
                .ToHashSet();

            var tripStopRows = stopsByTrip.TryGetValue(trip.TripId, out var sList) ? sList : [];
            var stopDayByStopId = tripStopRows.ToDictionary(s => s.StopId, s => s.DayId);
            var legDayByLegId = legDayByTrip.TryGetValue(trip.TripId, out var lMap)
                ? lMap
                : new Dictionary<Guid, Guid>();

            var orderedStops = tripStopRows
                .OrderBy(s => s.DaySortOrder)
                .ThenBy(s => s.DayId)
                .ThenBy(s => s.StopSortOrder)
                .ThenBy(s => s.StopId)
                .ToList();

            var stops = new List<JournalStopDto>(orderedStops.Count);
            var seenCountries = new HashSet<string>(StringComparer.Ordinal);
            var countries = new List<JournalCountryDto>();

            foreach (var stop in orderedStops)
            {
                var normalizedCode = NormalizeOptionalCode(stop.CountryCode);
                dayMetaByDayId.TryGetValue(stop.DayId, out var stopDayMeta);
                stops.Add(new JournalStopDto(
                    stop.StopId,
                    stop.DayId,
                    stopDayMeta?.DayNumber,
                    stop.StopTitle,
                    stop.CategoryName,
                    normalizedCode,
                    stop.Latitude,
                    stop.Longitude,
                    stop.StartTime,
                    stop.EndTime));

                if (normalizedCode is not null && seenCountries.Add(normalizedCode) &&
                    countryEvalByCode.TryGetValue(normalizedCode, out var evalCountry))
                {
                    countries.Add(new JournalCountryDto(
                        normalizedCode,
                        evalCountry.State,
                        evalCountry.FirstVisit?.TripId == trip.TripId));
                }
            }

            var rawTripImages = imagesByTrip.TryGetValue(trip.TripId, out var imgList) ? imgList : [];
            var visibleImages = new List<JournalImageDto>(rawTripImages.Count);
            var visibleImageIds = new List<Guid>(rawTripImages.Count);

            foreach (var img in rawTripImages)
            {
                Guid? rawDayId = img.OwnerType switch
                {
                    AttachmentOwnerType.Day => dayMetaByDayId.ContainsKey(img.OwnerId) ? img.OwnerId : null,
                    AttachmentOwnerType.Stop => stopDayByStopId.TryGetValue(img.OwnerId, out var sid) ? sid : null,
                    AttachmentOwnerType.Leg => legDayByLegId.TryGetValue(img.OwnerId, out var lid) ? lid : null,
                    _ => null
                };

                if (isActive && rawDayId.HasValue && !startedDayIds.Contains(rawDayId.Value))
                {
                    continue;
                }

                Guid? effectiveDayId = rawDayId;
                if (rawDayId.HasValue && dayMetaByDayId.TryGetValue(rawDayId.Value, out var imgDayMeta))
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

                visibleImageIds.Add(img.Id);
                visibleImages.Add(new JournalImageDto(
                    img.Id,
                    img.Label,
                    img.OwnerType,
                    img.OwnerId,
                    effectiveDayId,
                    img.CreatedAt));
            }

            notesByTrip.TryGetValue(trip.TripId, out var legacyNoteText);

            var legSources = legSourcesByTrip.TryGetValue(trip.TripId, out var legSourceMap)
                ? legSourceMap
                : new Dictionary<Guid, JournalLegSource>();
            var autoFillContext = JournalDayFactBuilder.Build(
                new JournalTripFacts(
                    trip.TripId,
                    trip.StartDate,
                    trip.EndDate,
                    today,
                    tripDayRows.Select(d => new JournalFactDay(d.Id, d.Kind, d.Date, d.SortOrder)).ToList(),
                    tripStopRows
                        .Select(s => new JournalFactStop(s.StopId, s.DayId, s.StopTitle, s.CountryCode, s.StopSortOrder))
                        .ToList(),
                    legSources.Values.Select(l => new JournalFactLeg(l, legDayByLegId[l.Id])).ToList(),
                    rawTripImages.Select(i => new JournalAttachmentRef(i.Id, i.OwnerType, i.OwnerId, i.CreatedAt)).ToList(),
                    ticketsByTrip.TryGetValue(trip.TripId, out var ticketList) ? ticketList : [],
                    weatherByTrip.TryGetValue(trip.TripId, out var weatherList) ? weatherList : []),
                legacyNoteText,
                countries.Where(c => c.State != AtlasCountryState.Planned).Select(c => c.Code).ToList()).Context;

            var weatherByDayId = autoFillContext.Days.ToDictionary(d => d.DayId, d => d.Weather);
            var ticketDayIds = autoFillContext.Days.Where(d => d.HasTicket).Select(d => d.DayId).ToHashSet();
            var dayDtos = tripDayMetas
                .Select(m =>
                {
                    var isDayUpcoming = JournalAutoFillRules.IsUpcoming(m.ResolvedDate, today);
                    var weather = !isDayUpcoming && m.ResolvedDate is { } date && weatherByDayId.GetValueOrDefault(m.Day.Id) is { } fact
                        ? new JournalDayWeatherDto(fact.Condition, fact.TempMinC, fact.TempMaxC, fact.LocationLabel, date)
                        : null;
                    return new JournalDayDto(m.Day.Id, m.DayNumber, m.Day.Kind, m.ResolvedDate, m.Day.Title, isDayUpcoming, weather, ticketDayIds.Contains(m.Day.Id));
                })
                .ToList();

            var (activeChapter, activeDoc) = await _journalService.EnsureAndGetActiveChapterAsync(
                trip.TripId,
                userId,
                trip.Role,
                trip.SharedJournalEnabled,
                trip.UseSharedJournal,
                autoFillContext,
                displayNamesByUserId,
                cancellationToken);

            var note = activeChapter.Revision == 1 && !string.IsNullOrEmpty(legacyNoteText)
                ? legacyNoteText
                : JournalAutoFillRules.ExtractPrimaryNoteText(activeDoc);

            var canUploadPhotos = trip.Role is TripRole.Owner or TripRole.Editor;
            ownerDisplayNameByTrip.TryGetValue(trip.TripId, out var ownerDisplayName);

            trips.Add(new JournalTripDto(
                trip.TripId,
                trip.Title,
                trip.StartDate,
                trip.EndDate,
                countries,
                stops,
                note,
                visibleImageIds,
                visibleImages,
                canUploadPhotos,
                IsActive: isActive,
                CurrentDayNumber: currentDayNumber,
                Days: dayDtos,
                Role: trip.Role,
                SharedJournalEnabled: trip.SharedJournalEnabled,
                UseSharedJournal: trip.UseSharedJournal,
                OwnerDisplayName: ownerDisplayName,
                ActiveChapter: activeChapter,
                IsUpcoming: isUpcoming));
        }

        return new JournalResponseDto(trips, eval.ScratchedCount, eval.UnderFoilCount, today);
    }

    public async Task SaveJournalNoteAsync(
        Guid tripId,
        Guid userId,
        string? text,
        CancellationToken cancellationToken = default)
    {
        await auth.EnsureCanReadAsync(tripId, userId, cancellationToken);

        var normalized = text ?? string.Empty;
        if (normalized.Length > MaxJournalNoteLength)
        {
            throw new ValidationException($"Journal note must be at most {MaxJournalNoteLength} characters.");
        }

        if (normalized.Contains('\0'))
        {
            throw new ValidationException("Journal note contains invalid characters.");
        }

        for (var attempt = 0; attempt < MaxSaveAttempts; attempt++)
        {
            var existing = await db.JournalNotes
                .FirstOrDefaultAsync(n => n.TripId == tripId && n.UserId == userId, cancellationToken);

            JournalNote? tracked = existing;
            if (normalized.Length == 0)
            {
                if (existing is null)
                {
                    await _journalService.SyncLegacyNoteToExistingChapterAsync(tripId, userId, normalized, cancellationToken);
                    return;
                }

                db.JournalNotes.Remove(existing);
            }
            else if (existing is not null)
            {
                existing.Text = normalized;
                existing.UpdatedAt = timeProvider.GetUtcNow();
            }
            else
            {
                tracked = new JournalNote
                {
                    TripId = tripId,
                    UserId = userId,
                    Text = normalized,
                    UpdatedAt = timeProvider.GetUtcNow()
                };
                db.JournalNotes.Add(tracked);
            }

            try
            {
                await db.SaveChangesAsync(cancellationToken);
                await _journalService.SyncLegacyNoteToExistingChapterAsync(tripId, userId, normalized, cancellationToken);
                return;
            }
            catch (DbUpdateException)
            {
                if (tracked is not null)
                {
                    db.Entry(tracked).State = EntityState.Detached;
                }

                await auth.EnsureCanReadAsync(tripId, userId, cancellationToken);

                if (attempt == MaxSaveAttempts - 1)
                {
                    throw;
                }
            }
        }
    }

    private sealed record TripDateHeader(
        Guid TripId,
        string Title,
        DateOnly? StartDate,
        DateOnly? EndDate);

    private sealed record JournalTripMemberRow(
        Guid TripId,
        string Title,
        DateOnly? StartDate,
        DateOnly? EndDate,
        bool SharedJournalEnabled,
        TripRole Role,
        bool? UseSharedJournal);

    private sealed record JournalDayRow(
        Guid Id,
        Guid TripId,
        TripDayKind Kind,
        DateOnly? Date,
        string Title,
        int SortOrder);

    private sealed record ResolvedDayMeta(
        JournalDayRow Day,
        int? DayNumber,
        DateOnly? ResolvedDate);

    private sealed record JournalStopRow(
        Guid TripId,
        int DaySortOrder,
        Guid DayId,
        int StopSortOrder,
        Guid StopId,
        string StopTitle,
        string? CategoryName,
        string? CountryCode,
        double? Latitude,
        double? Longitude,
        TimeOnly? StartTime,
        TimeOnly? EndTime);

    private sealed record JournalImageRow(
        Guid TripId,
        Guid Id,
        string Label,
        AttachmentOwnerType OwnerType,
        Guid OwnerId,
        DateTimeOffset CreatedAt);

    private static string? NormalizeOptionalCode(string? rawCode) =>
        string.IsNullOrWhiteSpace(rawCode) ? null : rawCode.Trim().ToUpperInvariant();

    private sealed record AtlasStopRow(
        Guid TripId,
        int DaySortOrder,
        Guid DayId,
        int StopSortOrder,
        Guid StopId,
        double? Latitude,
        double? Longitude,
        string CountryCode);

    private async Task<Dictionary<Guid, DateOnly?>> LoadResolvedDayDatesAsync(
        IReadOnlyList<Guid> tripIds,
        IReadOnlyDictionary<Guid, TripDateHeader> tripMap,
        CancellationToken cancellationToken)
    {
        var days = await db.TripDays
            .AsNoTracking()
            .Where(d => tripIds.Contains(d.TripId))
            .OrderBy(d => d.SortOrder)
            .ThenBy(d => d.Id)
            .Select(d => new { d.Id, d.TripId, d.Kind, d.Date })
            .ToListAsync(cancellationToken);

        var result = new Dictionary<Guid, DateOnly?>(days.Count);
        foreach (var group in days.GroupBy(d => d.TripId))
        {
            var trip = tripMap[group.Key];
            var ordinal = 0;
            foreach (var day in group)
            {
                int? dayNumber = null;
                if (day.Kind == TripDayKind.Day)
                {
                    ordinal++;
                    dayNumber = ordinal;
                }

                result[day.Id] = AtlasRules.ResolveDayDate(trip.StartDate, trip.EndDate, day.Kind, day.Date, dayNumber);
            }
        }

        return result;
    }

    private static IReadOnlyList<AtlasTripRouteDto> BuildUnlockedTripRoutes(
        IReadOnlyList<AtlasStopRow> rows,
        IReadOnlyDictionary<Guid, TripDateHeader> tripMap,
        IReadOnlyDictionary<Guid, DateOnly?> dayDateMap,
        DateOnly today)
    {
        var byTrip = new Dictionary<Guid, List<AtlasStopRow>>();
        foreach (var row in rows)
        {
            var trip = tripMap[row.TripId];
            if (!AtlasRules.IsTripStarted(trip.StartDate, trip.EndDate, today))
            {
                continue;
            }

            dayDateMap.TryGetValue(row.DayId, out var stopDate);
            if (!AtlasRules.IsStopUnlocked(trip.StartDate, trip.EndDate, stopDate, today))
            {
                continue;
            }

            if (row.Latitude is not { } lat || row.Longitude is not { } lon ||
                !double.IsFinite(lat) || !double.IsFinite(lon))
            {
                continue;
            }

            if (string.IsNullOrWhiteSpace(row.CountryCode))
            {
                continue;
            }

            if (!byTrip.TryGetValue(row.TripId, out var list))
            {
                list = [];
                byTrip[row.TripId] = list;
            }

            list.Add(row);
        }

        if (byTrip.Count == 0)
        {
            return Array.Empty<AtlasTripRouteDto>();
        }

        var orderedTrips = byTrip.Values
            .OrderBy(list =>
            {
                var t = tripMap[list[0].TripId];
                return (t.StartDate ?? t.EndDate)!.Value;
            })
            .ThenBy(list =>
            {
                var t = tripMap[list[0].TripId];
                return (t.EndDate ?? t.StartDate)!.Value;
            })
            .ThenBy(list => list[0].TripId);

        var routes = new List<AtlasTripRouteDto>(byTrip.Count);
        foreach (var tripStops in orderedTrips)
        {
            var stops = tripStops
                .OrderBy(s => s.DaySortOrder)
                .ThenBy(s => s.DayId)
                .ThenBy(s => s.StopSortOrder)
                .ThenBy(s => s.StopId)
                .Select(s => new AtlasRouteStopDto(
                    s.Latitude!.Value,
                    s.Longitude!.Value,
                    s.CountryCode.Trim().ToUpperInvariant()))
                .ToList();

            if (stops.Count > 0)
            {
                routes.Add(new AtlasTripRouteDto(tripStops[0].TripId, stops));
            }
        }

        return routes;
    }

    private Task<Dictionary<string, AtlasScratchFact>> LoadUserScratchesAsync(
        Guid userId,
        CancellationToken cancellationToken) =>
        db.CountryScratches
            .AsNoTracking()
            .Where(c => c.UserId == userId)
            .Select(c => new AtlasScratchFact(c.CountryCode, c.Strokes, c.ScratchedAt))
            .ToDictionaryAsync(c => c.CountryCode, StringComparer.Ordinal, cancellationToken);

    private async Task<bool> IsCountryEarnedAsync(Guid userId, string code, CancellationToken cancellationToken)
    {
        var matchingStops = await (
            from m in db.TripMembers.AsNoTracking()
            where m.UserId == userId
            join t in db.Trips.AsNoTracking() on m.TripId equals t.Id
            where t.StartDate != null || t.EndDate != null
            join d in db.TripDays.AsNoTracking() on t.Id equals d.TripId
            join s in db.TripStops.AsNoTracking() on d.Id equals s.TripDayId
            where s.CountryCode == code
            select new { t.Id, t.Title, t.StartDate, t.EndDate, DayId = d.Id }
        ).Distinct().ToListAsync(cancellationToken);

        if (matchingStops.Count == 0)
        {
            return false;
        }

        var tripMap = matchingStops
            .GroupBy(x => x.Id)
            .ToDictionary(
                g => g.Key,
                g => new TripDateHeader(g.Key, g.First().Title, g.First().StartDate, g.First().EndDate));
        var dayDateMap = await LoadResolvedDayDatesAsync(tripMap.Keys.ToList(), tripMap, cancellationToken);

        var today = GetServerToday();
        return matchingStops.Any(x =>
        {
            dayDateMap.TryGetValue(x.DayId, out var stopDate);
            return AtlasRules.IsStopUnlocked(x.StartDate, x.EndDate, stopDate, today);
        });
    }

    private DateOnly GetServerToday() =>
        DateOnly.FromDateTime(timeProvider.GetLocalNow().DateTime);

    private string NormalizeAndValidateCode(string? rawCode)
    {
        if (string.IsNullOrWhiteSpace(rawCode))
        {
            throw new ValidationException("Invalid country code.");
        }

        var code = rawCode.Trim().ToUpperInvariant();
        if (!countryLookup.IsKnownCode(code))
        {
            throw new ValidationException("Invalid country code.");
        }

        return code;
    }
}
