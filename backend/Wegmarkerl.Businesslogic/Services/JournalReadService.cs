using Microsoft.EntityFrameworkCore;
using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Businesslogic.Services;

public sealed class JournalReadService(
    IWegmarkerlDbContext db,
    TimeProvider timeProvider,
    JournalService journalService)
{
    public async Task<JournalResponseDto> GetJournalAsync(
        Guid userId,
        CancellationToken cancellationToken = default)
    {
        var memberTrips = await (
            from m in db.TripMembers.AsNoTracking()
            where m.UserId == userId
            join t in db.Trips.AsNoTracking() on m.TripId equals t.Id
            select new MemberTrip(
                t.Id,
                t.Title,
                t.StartDate,
                t.EndDate,
                t.SharedJournalEnabled,
                m.Role,
                m.UseSharedJournal)
        ).ToListAsync(cancellationToken);

        var scratches = await db.LoadUserScratchesAsync(userId, cancellationToken);
        var today = timeProvider.LocalToday();

        if (memberTrips.Count == 0)
        {
            return new JournalResponseDto(Array.Empty<JournalTripDto>(), 0, 0, today);
        }

        var tripIds = memberTrips.Select(t => t.TripId).ToList();
        var rowsByTrip = await JournalTripFactsLoader.LoadAsync(db, tripIds, cancellationToken);
        var dayMetaByDayId = NumberDays(memberTrips, rowsByTrip);
        var eval = await EvaluateCountriesAsync(memberTrips, tripIds, dayMetaByDayId, scratches, today, cancellationToken);
        var countryEvalByCode = eval.Countries.ToDictionary(c => c.Code, StringComparer.Ordinal);

        var notesByTrip = await db.JournalNotes
            .AsNoTracking()
            .Where(n => n.UserId == userId && tripIds.Contains(n.TripId))
            .ToDictionaryAsync(n => n.TripId, n => n.Text, cancellationToken);

        var (ownerDisplayNameByTrip, displayNamesByUserId) = await LoadDisplayNamesAsync(tripIds, cancellationToken);

        var orderedTrips = OrderChronologically(memberTrips);
        var trips = new List<JournalTripDto>(orderedTrips.Count);
        foreach (var trip in orderedTrips)
        {
            notesByTrip.TryGetValue(trip.TripId, out var legacyNoteText);
            ownerDisplayNameByTrip.TryGetValue(trip.TripId, out var ownerDisplayName);
            trips.Add(await BuildTripDtoAsync(
                trip,
                userId,
                rowsByTrip[trip.TripId],
                dayMetaByDayId,
                countryEvalByCode,
                today,
                legacyNoteText,
                ownerDisplayName,
                displayNamesByUserId,
                cancellationToken));
        }

        return new JournalResponseDto(trips, eval.ScratchedCount, eval.UnderFoilCount, today);
    }

    private static Dictionary<Guid, DayMeta> NumberDays(
        IReadOnlyList<MemberTrip> memberTrips,
        IReadOnlyDictionary<Guid, JournalTripRows> rowsByTrip)
    {
        var dayMetaByDayId = new Dictionary<Guid, DayMeta>();
        foreach (var trip in memberTrips)
        {
            foreach (var (day, dayNumber, resolvedDate) in TripDayCalendar.Number(
                rowsByTrip[trip.TripId].Days, d => d.Kind, d => d.Date, trip.StartDate, trip.EndDate))
            {
                dayMetaByDayId[day.Id] = new DayMeta(day, dayNumber, resolvedDate);
            }
        }

        return dayMetaByDayId;
    }

    private async Task<AtlasEvaluation> EvaluateCountriesAsync(
        IReadOnlyList<MemberTrip> memberTrips,
        IReadOnlyList<Guid> tripIds,
        IReadOnlyDictionary<Guid, DayMeta> dayMetaByDayId,
        IReadOnlyDictionary<string, AtlasScratchFact> scratches,
        DateOnly today,
        CancellationToken cancellationToken)
    {
        var countryStops = await (
            from d in db.TripDays.AsNoTracking()
            where tripIds.Contains(d.TripId)
            join s in db.TripStops.AsNoTracking() on d.Id equals s.TripDayId
            where s.CountryCode != null
            select new { d.TripId, DayId = d.Id, CountryCode = s.CountryCode! }
        ).ToListAsync(cancellationToken);

        var tripById = memberTrips.ToDictionary(t => t.TripId);
        var facts = countryStops
            .Select(r =>
            {
                var trip = tripById[r.TripId];
                dayMetaByDayId.TryGetValue(r.DayId, out var meta);
                return new AtlasTripStopFact(trip.TripId, trip.Title, trip.StartDate, trip.EndDate, r.CountryCode, meta?.ResolvedDate);
            })
            .ToList();

        return AtlasRules.Evaluate(facts, scratches, today);
    }

    private async Task<(Dictionary<Guid, string> OwnerByTrip, Dictionary<Guid, string> ByUserId)> LoadDisplayNamesAsync(
        IReadOnlyList<Guid> tripIds,
        CancellationToken cancellationToken)
    {
        var rows = await (
            from m in db.TripMembers.AsNoTracking()
            where tripIds.Contains(m.TripId)
            join u in db.Users.AsNoTracking() on m.UserId equals u.Id
            select new { m.TripId, m.UserId, m.Role, u.DisplayName }
        ).ToListAsync(cancellationToken);

        var ownerByTrip = new Dictionary<Guid, string>();
        var byUserId = new Dictionary<Guid, string>();
        foreach (var row in rows)
        {
            byUserId[row.UserId] = row.DisplayName;
            if (row.Role == TripRole.Owner)
            {
                ownerByTrip.TryAdd(row.TripId, row.DisplayName);
            }
        }

        return (ownerByTrip, byUserId);
    }

    private static List<MemberTrip> OrderChronologically(IReadOnlyList<MemberTrip> memberTrips) =>
        memberTrips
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

    private async Task<JournalTripDto> BuildTripDtoAsync(
        MemberTrip trip,
        Guid userId,
        JournalTripRows rows,
        IReadOnlyDictionary<Guid, DayMeta> dayMetaByDayId,
        IReadOnlyDictionary<string, AtlasCountryEvaluation> countryEvalByCode,
        DateOnly today,
        string? legacyNoteText,
        string? ownerDisplayName,
        IReadOnlyDictionary<Guid, string> displayNamesByUserId,
        CancellationToken cancellationToken)
    {
        var isStarted = AtlasRules.IsTripStarted(trip.StartDate, trip.EndDate, today);
        var isTripOver = AtlasRules.IsTripOver(trip.StartDate, trip.EndDate, today);
        var isUpcoming = !isStarted;
        var isActive = isStarted && !isTripOver;

        var dayMetas = rows.Days.Select(d => dayMetaByDayId[d.Id]).ToList();
        var numberedDays = dayMetas.Where(m => m.Day.Kind == TripDayKind.Day).ToList();
        var currentDayNumber = isActive
            ? TripDayCalendar.CurrentDayNumber(numberedDays.Select(m => (m.DayNumber, m.ResolvedDate)), today)
            : null;

        var (stops, countries) = BuildStops(trip.TripId, rows.Stops, dayMetaByDayId, countryEvalByCode);
        var visibleImages = BuildVisibleImages(
            rows, dayMetas, dayMetaByDayId, numberedDays.Select(m => m.Day.Id).ToList(), today, isTripOver, isUpcoming, isActive);

        var autoFillContext = JournalDayFactBuilder.Build(
            rows.ToFacts(trip.TripId, trip.StartDate, trip.EndDate, today),
            legacyNoteText,
            countries.Where(c => c.State != AtlasCountryState.Planned).Select(c => c.Code).ToList()).Context;
        var dayDtos = BuildDayDtos(dayMetas, autoFillContext, today);

        var (activeChapter, activeDoc) = await journalService.EnsureAndGetActiveChapterAsync(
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

        return new JournalTripDto(
            trip.TripId,
            trip.Title,
            trip.StartDate,
            trip.EndDate,
            countries,
            stops,
            note,
            visibleImages.Select(i => i.Id).ToList(),
            visibleImages,
            trip.Role is TripRole.Owner or TripRole.Editor,
            IsActive: isActive,
            CurrentDayNumber: currentDayNumber,
            Days: dayDtos,
            Role: trip.Role,
            SharedJournalEnabled: trip.SharedJournalEnabled,
            UseSharedJournal: trip.UseSharedJournal,
            OwnerDisplayName: ownerDisplayName,
            ActiveChapter: activeChapter,
            IsUpcoming: isUpcoming);
    }

    private static (List<JournalStopDto> Stops, List<JournalCountryDto> Countries) BuildStops(
        Guid tripId,
        IReadOnlyList<JournalStopRow> rows,
        IReadOnlyDictionary<Guid, DayMeta> dayMetaByDayId,
        IReadOnlyDictionary<string, AtlasCountryEvaluation> countryEvalByCode)
    {
        var stops = new List<JournalStopDto>(rows.Count);
        var seenCountries = new HashSet<string>(StringComparer.Ordinal);
        var countries = new List<JournalCountryDto>();

        foreach (var stop in rows
            .OrderBy(s => s.DaySortOrder)
            .ThenBy(s => s.DayId)
            .ThenBy(s => s.StopSortOrder)
            .ThenBy(s => s.StopId))
        {
            var normalizedCode = CountryCode.Normalize(stop.CountryCode);
            dayMetaByDayId.TryGetValue(stop.DayId, out var dayMeta);
            stops.Add(new JournalStopDto(
                stop.StopId,
                stop.DayId,
                dayMeta?.DayNumber,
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
                    evalCountry.FirstVisit?.TripId == tripId));
            }
        }

        return (stops, countries);
    }

    private static List<JournalImageDto> BuildVisibleImages(
        JournalTripRows rows,
        IReadOnlyList<DayMeta> dayMetas,
        IReadOnlyDictionary<Guid, DayMeta> dayMetaByDayId,
        IReadOnlyList<Guid> numberedDayIds,
        DateOnly today,
        bool isTripOver,
        bool isUpcoming,
        bool isActive)
    {
        // Photos of days that have not arrived stay hidden; days and stops of the plan are always listed.
        var startedDayIds = dayMetas
            .Where(m => isTripOver || isUpcoming || (m.ResolvedDate.HasValue && m.ResolvedDate.Value <= today))
            .Select(m => m.Day.Id)
            .ToHashSet();
        var stopDayByStopId = rows.Stops.ToDictionary(s => s.StopId, s => s.DayId);
        var legDayByLegId = rows.Legs.ToDictionary(l => l.Source.Id, l => l.DayId);

        var visibleImages = new List<JournalImageDto>(rows.Images.Count);
        foreach (var img in rows.Images.OrderByDescending(i => i.CreatedAt).ThenByDescending(i => i.Id))
        {
            var rawDayId = JournalDayAttachmentRules.DayOf(
                img.OwnerType, img.OwnerId, dayMetaByDayId.ContainsKey, stopDayByStopId, legDayByLegId);

            if (isActive && rawDayId.HasValue && !startedDayIds.Contains(rawDayId.Value))
            {
                continue;
            }

            var effectiveDayId = rawDayId.HasValue && dayMetaByDayId.TryGetValue(rawDayId.Value, out var dayMeta)
                ? TripDayCalendar.Fold(dayMeta.Day.Kind, rawDayId.Value, numberedDayIds)
                : rawDayId;

            visibleImages.Add(new JournalImageDto(
                img.Id,
                img.Label,
                img.OwnerType,
                img.OwnerId,
                effectiveDayId,
                img.CreatedAt));
        }

        return visibleImages;
    }

    private static List<JournalDayDto> BuildDayDtos(
        IReadOnlyList<DayMeta> dayMetas,
        JournalAutoFillContext autoFillContext,
        DateOnly today)
    {
        var weatherByDayId = autoFillContext.Days.ToDictionary(d => d.DayId, d => d.Weather);
        var ticketDayIds = autoFillContext.Days.Where(d => d.HasTicket).Select(d => d.DayId).ToHashSet();
        return dayMetas
            .Select(m =>
            {
                var isDayUpcoming = JournalAutoFillRules.IsUpcoming(m.ResolvedDate, today);
                var weather = !isDayUpcoming && m.ResolvedDate is { } date && weatherByDayId.GetValueOrDefault(m.Day.Id) is { } fact
                    ? new JournalDayWeatherDto(fact.Condition, fact.TempMinC, fact.TempMaxC, fact.LocationLabel, date)
                    : null;
                return new JournalDayDto(m.Day.Id, m.DayNumber, m.Day.Kind, m.ResolvedDate, m.Day.Title, isDayUpcoming, weather, ticketDayIds.Contains(m.Day.Id));
            })
            .ToList();
    }

    private sealed record MemberTrip(
        Guid TripId,
        string Title,
        DateOnly? StartDate,
        DateOnly? EndDate,
        bool SharedJournalEnabled,
        TripRole Role,
        bool? UseSharedJournal);

    private sealed record DayMeta(
        JournalDayRow Day,
        int? DayNumber,
        DateOnly? ResolvedDate);
}
