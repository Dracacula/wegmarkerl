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
    JournalService journalService,
    JournalReadService journalReads)
{
    public const int MaxStrokesUtf8Bytes = 32_768;
    public const int MaxJournalNoteLength = 2000;
    private const int MaxSaveAttempts = 3;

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

        var scratches = await db.LoadUserScratchesAsync(userId, cancellationToken);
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

        var scratches = await db.LoadUserScratchesAsync(userId, cancellationToken);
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

    public Task<JournalResponseDto> GetJournalAsync(
        Guid userId,
        CancellationToken cancellationToken = default) =>
        journalReads.GetJournalAsync(userId, cancellationToken);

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
                    await journalService.SyncLegacyNoteToExistingChapterAsync(tripId, userId, normalized, cancellationToken);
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
                await journalService.SyncLegacyNoteToExistingChapterAsync(tripId, userId, normalized, cancellationToken);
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
            foreach (var (day, _, date) in TripDayCalendar.Number(group, d => d.Kind, d => d.Date, trip.StartDate, trip.EndDate))
            {
                result[day.Id] = date;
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
        timeProvider.LocalToday();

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
