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
    TimeProvider timeProvider)
{
    public const int MaxStrokesUtf8Bytes = 32_768;
    public const int MaxJournalNoteLength = 2000;
    private const int MaxSaveAttempts = 3;

    public async Task<AtlasResponseDto> GetAtlasAsync(Guid userId, CancellationToken cancellationToken = default)
    {
        var rows = await (
            from m in db.TripMembers.AsNoTracking()
            where m.UserId == userId
            join t in db.Trips.AsNoTracking() on m.TripId equals t.Id
            where t.StartDate != null || t.EndDate != null
            join d in db.TripDays.AsNoTracking() on t.Id equals d.TripId
            join s in db.TripStops.AsNoTracking() on d.Id equals s.TripDayId
            where s.CountryCode != null
            select new AtlasStopRow(
                t.Id,
                t.Title,
                t.StartDate,
                t.EndDate,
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
            .Select(r => new AtlasTripStopFact(r.TripId, r.TripTitle, r.StartDate, r.EndDate, r.CountryCode))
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

        var routes = BuildOverTripRoutes(rows, today);

        return new AtlasResponseDto(
            countries,
            eval.ScratchedCount,
            eval.UnderFoilCount,
            eval.PlannedCount,
            routes);
    }

    public async Task<int> GetWaitingCountAsync(Guid userId, CancellationToken cancellationToken = default)
    {
        var stops = await (
            from m in db.TripMembers.AsNoTracking()
            where m.UserId == userId
            join t in db.Trips.AsNoTracking() on m.TripId equals t.Id
            where t.StartDate != null || t.EndDate != null
            join d in db.TripDays.AsNoTracking() on t.Id equals d.TripId
            join s in db.TripStops.AsNoTracking() on d.Id equals s.TripDayId
            where s.CountryCode != null
            select new AtlasTripStopFact(t.Id, t.Title, t.StartDate, t.EndDate, s.CountryCode!)
        ).ToListAsync(cancellationToken);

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
        var rows = await (
            from m in db.TripMembers.AsNoTracking()
            where m.UserId == userId
            join t in db.Trips.AsNoTracking() on m.TripId equals t.Id
            where t.StartDate != null || t.EndDate != null
            join d in db.TripDays.AsNoTracking() on t.Id equals d.TripId
            join s in db.TripStops.AsNoTracking() on d.Id equals s.TripDayId
            select new JournalStopRow(
                t.Id,
                t.Title,
                t.StartDate,
                t.EndDate,
                m.Role,
                d.SortOrder,
                d.Id,
                s.SortOrder,
                s.Id,
                s.Title,
                s.CountryCode,
                s.Latitude,
                s.Longitude)
        ).ToListAsync(cancellationToken);

        var scratches = await LoadUserScratchesAsync(userId, cancellationToken);
        var today = GetServerToday();

        var facts = rows
            .Where(r => !string.IsNullOrWhiteSpace(r.CountryCode))
            .Select(r => new AtlasTripStopFact(r.TripId, r.TripTitle, r.StartDate, r.EndDate, r.CountryCode!))
            .ToList();
        var eval = AtlasRules.Evaluate(facts, scratches, today);
        var countryEvalByCode = eval.Countries.ToDictionary(c => c.Code, StringComparer.Ordinal);

        var overByTrip = new Dictionary<Guid, List<JournalStopRow>>();
        foreach (var row in rows)
        {
            if (!AtlasRules.IsTripOver(row.StartDate, row.EndDate, today))
            {
                continue;
            }

            if (!overByTrip.TryGetValue(row.TripId, out var list))
            {
                list = [];
                overByTrip[row.TripId] = list;
            }

            list.Add(row);
        }

        var orderedTripLists = overByTrip.Values
            .Where(list => list.Any(s => !string.IsNullOrWhiteSpace(s.CountryCode)))
            .OrderBy(list => (list[0].StartDate ?? list[0].EndDate)!.Value)
            .ThenBy(list => (list[0].EndDate ?? list[0].StartDate)!.Value)
            .ThenBy(list => list[0].TripId)
            .ToList();

        if (orderedTripLists.Count == 0)
        {
            return new JournalResponseDto(Array.Empty<JournalTripDto>(), eval.ScratchedCount, eval.UnderFoilCount);
        }

        var qualifyingTripIds = orderedTripLists.Select(list => list[0].TripId).ToList();

        var notesByTrip = await db.JournalNotes
            .AsNoTracking()
            .Where(n => n.UserId == userId && qualifyingTripIds.Contains(n.TripId))
            .ToDictionaryAsync(n => n.TripId, n => n.Text, cancellationToken);

        var imageRows = await db.Attachments
            .AsNoTracking()
            .Where(a => qualifyingTripIds.Contains(a.TripId) && a.Kind == AttachmentKind.Image)
            .Select(a => new JournalImageRow(a.TripId, a.Id, a.Label, a.CreatedAt))
            .ToListAsync(cancellationToken);

        var imagesByTrip = imageRows
            .GroupBy(i => i.TripId)
            .ToDictionary(
                g => g.Key,
                g => g.OrderByDescending(i => i.CreatedAt)
                    .ThenByDescending(i => i.Id)
                    .ToList());

        var trips = new List<JournalTripDto>(orderedTripLists.Count);
        foreach (var tripRows in orderedTripLists)
        {
            var first = tripRows[0];
            var orderedStops = tripRows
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
                stops.Add(new JournalStopDto(stop.StopTitle, normalizedCode, stop.Latitude, stop.Longitude));

                if (normalizedCode is not null && seenCountries.Add(normalizedCode) &&
                    countryEvalByCode.TryGetValue(normalizedCode, out var evalCountry))
                {
                    countries.Add(new JournalCountryDto(
                        normalizedCode,
                        evalCountry.State,
                        evalCountry.FirstVisit?.TripId == first.TripId));
                }
            }

            var note = notesByTrip.TryGetValue(first.TripId, out var noteText)
                ? noteText
                : string.Empty;

            IReadOnlyList<Guid> imageAttachmentIds;
            IReadOnlyList<JournalImageDto> images;
            if (imagesByTrip.TryGetValue(first.TripId, out var tripImages) && tripImages.Count > 0)
            {
                imageAttachmentIds = tripImages.Select(i => i.Id).ToList();
                images = tripImages.Select(i => new JournalImageDto(i.Id, i.Label)).ToList();
            }
            else
            {
                imageAttachmentIds = Array.Empty<Guid>();
                images = Array.Empty<JournalImageDto>();
            }

            var canUploadPhotos = first.Role is TripRole.Owner or TripRole.Editor;

            trips.Add(new JournalTripDto(
                first.TripId,
                first.TripTitle,
                first.StartDate,
                first.EndDate,
                countries,
                stops,
                note,
                imageAttachmentIds,
                images,
                canUploadPhotos));
        }

        return new JournalResponseDto(trips, eval.ScratchedCount, eval.UnderFoilCount);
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

    private sealed record JournalStopRow(
        Guid TripId,
        string TripTitle,
        DateOnly? StartDate,
        DateOnly? EndDate,
        TripRole Role,
        int DaySortOrder,
        Guid DayId,
        int StopSortOrder,
        Guid StopId,
        string StopTitle,
        string? CountryCode,
        double? Latitude,
        double? Longitude);

    private sealed record JournalImageRow(
        Guid TripId,
        Guid Id,
        string Label,
        DateTimeOffset CreatedAt);

    private static string? NormalizeOptionalCode(string? rawCode) =>
        string.IsNullOrWhiteSpace(rawCode) ? null : rawCode.Trim().ToUpperInvariant();

    private sealed record AtlasStopRow(
        Guid TripId,
        string TripTitle,
        DateOnly? StartDate,
        DateOnly? EndDate,
        int DaySortOrder,
        Guid DayId,
        int StopSortOrder,
        Guid StopId,
        double? Latitude,
        double? Longitude,
        string CountryCode);

    private static IReadOnlyList<AtlasTripRouteDto> BuildOverTripRoutes(
        IReadOnlyList<AtlasStopRow> rows,
        DateOnly today)
    {
        var byTrip = new Dictionary<Guid, List<AtlasStopRow>>();
        foreach (var row in rows)
        {
            if (!AtlasRules.IsTripOver(row.StartDate, row.EndDate, today))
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
            .OrderBy(list => (list[0].StartDate ?? list[0].EndDate)!.Value)
            .ThenBy(list => (list[0].EndDate ?? list[0].StartDate)!.Value)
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
        var tripDates = await (
            from m in db.TripMembers.AsNoTracking()
            where m.UserId == userId
            join t in db.Trips.AsNoTracking() on m.TripId equals t.Id
            where t.StartDate != null || t.EndDate != null
            join d in db.TripDays.AsNoTracking() on t.Id equals d.TripId
            join s in db.TripStops.AsNoTracking() on d.Id equals s.TripDayId
            where s.CountryCode == code
            select new { t.StartDate, t.EndDate }
        ).Distinct().ToListAsync(cancellationToken);

        var today = GetServerToday();
        return tripDates.Any(t => AtlasRules.IsTripOver(t.StartDate, t.EndDate, today));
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
