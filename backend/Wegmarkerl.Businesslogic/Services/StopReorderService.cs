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

public sealed class StopReorderService(
    IWegmarkerlDbContext db,
    ITripAuthorizationService auth,
    RoutingService routingService,
    AttachmentService attachmentService,
    CountryLookup countryLookup,
    IRouteCalculationQueue? routeQueue = null)
{
    public async Task<StopMutationResponse> CreateStopAsync(
        Guid tripId,
        Guid dayId,
        Guid userId,
        CreateStopRequest request,
        CancellationToken cancellationToken = default)
    {
        await auth.EnsureCanEditAsync(tripId, userId, cancellationToken);

        if (string.IsNullOrWhiteSpace(request.Title))
        {
            throw new ValidationException("Stop title is required.");
        }

        ValidateCoordinates(request.Latitude, request.Longitude);

        if (request.IsTimeFixed && request.StartTime is null)
        {
            throw new ValidationException("A fixed-time stop requires a start time.");
        }

        if (request.CategoryId.HasValue)
        {
            await EnsureValidCategoryAsync(tripId, request.CategoryId.Value, cancellationToken);
        }

        var day = await db.TripDays
            .Include(d => d.Stops)
            .Include(d => d.Legs)
            .FirstOrDefaultAsync(d => d.Id == dayId && d.TripId == tripId, cancellationToken)
            ?? throw new NotFoundException("Day not found.");

        var orderedStops = day.Stops.OrderBy(s => s.SortOrder).ToList();

        var stop = new TripStop
        {
            Id = Guid.NewGuid(),
            TripDayId = dayId,
            CategoryId = request.CategoryId,
            Title = request.Title.Trim(),
            StartTime = request.StartTime,
            EndTime = request.EndTime,
            IsTimeFixed = request.IsTimeFixed,
            Latitude = request.Latitude,
            Longitude = request.Longitude,
            CountryCode = request.Latitude.HasValue && request.Longitude.HasValue
                ? countryLookup.Lookup(request.Latitude.Value, request.Longitude.Value)
                : null,
            Address = request.Address,
            WebsiteUrl = request.WebsiteUrl,
            BookingRef = request.BookingRef,
            MetadataJson = request.MetadataJson,
            Notes = request.Notes,
            IsPrivateNotes = request.IsPrivateNotes,
            RowVersion = 1
        };

        var insertIndex = request.InsertAtIndex.HasValue
            ? Math.Clamp(request.InsertAtIndex.Value, 0, orderedStops.Count)
            : orderedStops.Count;

        orderedStops.Insert(insertIndex, stop);
        StopOrderingRules.RebalanceSortOrders(orderedStops);
        db.TripStops.Add(stop);

        var (createdLegs, removedLegIds, pendingJobs) = await ReconcileDayLegsAsync(day, orderedStops, userId, cancellationToken);
        await TouchTripAsync(tripId, cancellationToken);
        await db.SaveChangesAsync(cancellationToken);

        if (removedLegIds.Count > 0)
        {
            routeQueue?.CancelMany(removedLegIds);
            await attachmentService.ReassignLegAttachmentsToTripAsync(tripId, removedLegIds, cancellationToken);
        }

        foreach (var job in pendingJobs)
        {
            routeQueue?.Enqueue(job);
        }

        return new StopMutationResponse(
            DtoMapper.ToDto(stop, []),
            null,
            createdLegs.Select(l => DtoMapper.ToDto(l)).ToList());
    }

    public async Task<StopMutationResponse> UpdateStopAsync(
        Guid tripId,
        Guid stopId,
        Guid userId,
        UpdateStopRequest request,
        CancellationToken cancellationToken = default)
    {
        await auth.EnsureCanEditAsync(tripId, userId, cancellationToken);

        ValidateCoordinates(
            request.Latitude.IsSpecified ? request.Latitude.Value : null,
            request.Longitude.IsSpecified ? request.Longitude.Value : null);

        var stop = await db.TripStops
            .Include(s => s.TripDay)
                .ThenInclude(d => d!.Stops)
            .Include(s => s.TripDay)
                .ThenInclude(d => d!.Legs)
            .FirstOrDefaultAsync(s => s.Id == stopId && s.TripDay != null && s.TripDay.TripId == tripId, cancellationToken)
            ?? throw new NotFoundException("Stop not found.");

        var coordsChanged =
            (request.Latitude.IsSpecified && request.Latitude.Value != stop.Latitude) ||
            (request.Longitude.IsSpecified && request.Longitude.Value != stop.Longitude);

        if (request.Title is not null)
        {
            if (string.IsNullOrWhiteSpace(request.Title))
            {
                throw new ValidationException("Stop title cannot be empty.");
            }
            stop.Title = request.Title.Trim();
        }
        if (request.CategoryId.IsSpecified)
        {
            if (request.CategoryId.Value.HasValue)
            {
                await EnsureValidCategoryAsync(tripId, request.CategoryId.Value.Value, cancellationToken);
            }
            stop.CategoryId = request.CategoryId.Value;
        }
        if (request.StartTime.IsSpecified) stop.StartTime = request.StartTime.Value;
        if (request.EndTime.IsSpecified) stop.EndTime = request.EndTime.Value;
        if (request.IsTimeFixed.HasValue)
        {
            stop.IsTimeFixed = request.IsTimeFixed.Value;
        }
        else if (request.StartTime.IsSpecified && stop.StartTime is null)
        {
            stop.IsTimeFixed = false;
        }

        if (stop.IsTimeFixed && stop.StartTime is null)
        {
            throw new ValidationException("A fixed-time stop requires a start time.");
        }
        if (request.Latitude.IsSpecified) stop.Latitude = request.Latitude.Value;
        if (request.Longitude.IsSpecified) stop.Longitude = request.Longitude.Value;
        if (request.Latitude.IsSpecified || request.Longitude.IsSpecified)
        {
            stop.CountryCode = stop.Latitude.HasValue && stop.Longitude.HasValue
                ? countryLookup.Lookup(stop.Latitude.Value, stop.Longitude.Value)
                : null;
        }
        if (request.Address.IsSpecified) stop.Address = NormalizeOptionalText(request.Address.Value);
        if (request.WebsiteUrl.IsSpecified) stop.WebsiteUrl = NormalizeOptionalText(request.WebsiteUrl.Value);
        if (request.BookingRef.IsSpecified) stop.BookingRef = NormalizeOptionalText(request.BookingRef.Value);
        if (request.MetadataJson.IsSpecified) stop.MetadataJson = NormalizeOptionalText(request.MetadataJson.Value);
        if (request.Notes.IsSpecified) stop.Notes = NormalizeOptionalText(request.Notes.Value);
        if (request.IsPrivateNotes.HasValue) stop.IsPrivateNotes = request.IsPrivateNotes.Value;
        stop.RowVersion++;

        var day = stop.TripDay!;
        var orderedStops = day.Stops.OrderBy(s => s.SortOrder).ToList();

        IReadOnlyList<TripStop>? shiftedStops = null;
        if (request.RippleDeltaMinutes.HasValue && request.RippleDeltaMinutes.Value != 0)
        {
            shiftedStops = RippleTimeCalculator.ShiftFollowingStops(orderedStops, stop.Id, request.RippleDeltaMinutes.Value);
        }

        var recalculatedLegs = new List<TravelLeg>();
        var pendingJobs = new List<RouteCalculationJob>();
        var legsToCancel = new List<Guid>();
        if (coordsChanged)
        {
            var stopsById = orderedStops.ToDictionary(s => s.Id);
            foreach (var leg in day.Legs.Where(l => l.FromStopId == stop.Id || l.ToStopId == stop.Id))
            {
                if (leg.IsManualOverride)
                {
                    if (leg.RouteGeoJson is not null || leg.RouteComputedAt is not null)
                    {
                        leg.RouteGeoJson = null;
                        leg.RouteComputedAt = null;
                        leg.RouteVersion++;
                        recalculatedLegs.Add(leg);
                    }
                    continue;
                }

                if (stopsById.TryGetValue(leg.FromStopId, out var fromStop) &&
                    stopsById.TryGetValue(leg.ToStopId, out var toStop))
                {
                    var job = await routingService.PrepareLegForRouteAsync(
                        leg, fromStop, toStop, cancellationToken, budgetUserId: userId, dayDate: day.Date);
                    if (job is not null)
                    {
                        pendingJobs.Add(job);
                    }
                    else
                    {
                        legsToCancel.Add(leg.Id);
                    }
                    recalculatedLegs.Add(leg);
                }
            }
        }

        await TouchTripAsync(tripId, cancellationToken);
        await db.SaveChangesAsync(cancellationToken);

        if (legsToCancel.Count > 0)
        {
            routeQueue?.CancelMany(legsToCancel);
        }

        foreach (var job in pendingJobs)
        {
            routeQueue?.Enqueue(job);
        }

        var stopAttachments = await db.Attachments
            .AsNoTracking()
            .Where(a => a.TripId == tripId && a.OwnerType == AttachmentOwnerType.Stop)
            .ToListAsync(cancellationToken);

        var byStop = stopAttachments.GroupBy(a => a.OwnerId).ToDictionary(g => g.Key, g => (IEnumerable<Attachment>)g);

        return new StopMutationResponse(
            DtoMapper.ToDto(stop, byStop.TryGetValue(stop.Id, out var att) ? att : []),
            shiftedStops?.Select(s => DtoMapper.ToDto(s, byStop.TryGetValue(s.Id, out var a) ? a : [])).ToList(),
            recalculatedLegs.Select(l => DtoMapper.ToDto(l)).ToList());
    }

    public async Task<ReorderStopResponse> ReorderOrMoveStopAsync(
        Guid tripId,
        Guid userId,
        ReorderStopRequest request,
        CancellationToken cancellationToken = default)
    {
        await auth.EnsureCanEditAsync(tripId, userId, cancellationToken);

        var stop = await db.TripStops
            .Include(s => s.TripDay)
            .FirstOrDefaultAsync(s => s.Id == request.StopId && s.TripDay != null && s.TripDay.TripId == tripId, cancellationToken)
            ?? throw new NotFoundException("Stop not found.");

        var sourceDayId = stop.TripDayId;
        var targetDayId = request.TargetDayId;

        var affectedDayIds = sourceDayId == targetDayId
            ? new[] { sourceDayId }
            : new[] { sourceDayId, targetDayId };

        var days = await db.TripDays
            .Include(d => d.Stops)
            .Include(d => d.Legs)
            .Where(d => d.TripId == tripId && affectedDayIds.Contains(d.Id))
            .ToListAsync(cancellationToken);

        var sourceDay = days.FirstOrDefault(d => d.Id == sourceDayId)
            ?? throw new NotFoundException("Source day not found.");
        var targetDay = days.FirstOrDefault(d => d.Id == targetDayId)
            ?? throw new NotFoundException("Target day not found.");

        var sourceOrdered = sourceDay.Stops.OrderBy(s => s.SortOrder).ToList();
        var targetOrdered = sourceDayId == targetDayId
            ? sourceOrdered
            : targetDay.Stops.OrderBy(s => s.SortOrder).ToList();

        var trackedStop = sourceOrdered.First(s => s.Id == stop.Id);
        StopOrderingRules.MoveStop(trackedStop, sourceOrdered, targetOrdered, targetDayId, request.TargetIndex);
        trackedStop.RowVersion++;

        var removedLegIds = new List<Guid>();
        var pendingJobs = new List<RouteCalculationJob>();
        var (_, sourceRemoved, sourceJobs) = await ReconcileDayLegsAsync(sourceDay, sourceOrdered, userId, cancellationToken);
        removedLegIds.AddRange(sourceRemoved);
        pendingJobs.AddRange(sourceJobs);
        if (sourceDayId != targetDayId)
        {
            var (_, targetRemoved, targetJobs) = await ReconcileDayLegsAsync(targetDay, targetOrdered, userId, cancellationToken);
            removedLegIds.AddRange(targetRemoved);
            pendingJobs.AddRange(targetJobs);
        }

        await TouchTripAsync(tripId, cancellationToken);
        await db.SaveChangesAsync(cancellationToken);

        if (removedLegIds.Count > 0)
        {
            routeQueue?.CancelMany(removedLegIds);
            await attachmentService.ReassignLegAttachmentsToTripAsync(tripId, removedLegIds, cancellationToken);
        }

        foreach (var job in pendingJobs)
        {
            routeQueue?.Enqueue(job);
        }

        var attachments = await db.Attachments.AsNoTracking().Where(a => a.TripId == tripId).ToListAsync(cancellationToken);
        var affectedDtos = days
            .OrderBy(d => d.SortOrder)
            .Select(d => DtoMapper.ToDto(d, attachments))
            .ToList();

        return new ReorderStopResponse(affectedDtos);
    }

    public async Task<DeleteStopResponse> DeleteStopAsync(
        Guid tripId,
        Guid stopId,
        Guid userId,
        CancellationToken cancellationToken = default)
    {
        await auth.EnsureCanEditAsync(tripId, userId, cancellationToken);

        var stop = await db.TripStops
            .Include(s => s.TripDay)
                .ThenInclude(d => d!.Stops)
            .Include(s => s.TripDay)
                .ThenInclude(d => d!.Legs)
            .FirstOrDefaultAsync(s => s.Id == stopId && s.TripDay != null && s.TripDay.TripId == tripId, cancellationToken)
            ?? throw new NotFoundException("Stop not found.");

        var day = stop.TripDay!;
        var orderedStops = day.Stops.OrderBy(s => s.SortOrder).ToList();
        orderedStops.Remove(stop);
        day.Stops.Remove(stop);
        db.TripStops.Remove(stop);

        StopOrderingRules.RebalanceSortOrders(orderedStops);
        var (_, removedLegIds, pendingJobs) = await ReconcileDayLegsAsync(day, orderedStops, userId, cancellationToken);

        await TouchTripAsync(tripId, cancellationToken);
        await db.SaveChangesAsync(cancellationToken);

        if (removedLegIds.Count > 0)
        {
            routeQueue?.CancelMany(removedLegIds);
        }

        foreach (var job in pendingJobs)
        {
            routeQueue?.Enqueue(job);
        }

        await attachmentService.DeleteAttachmentsForStopAsync(tripId, stopId, removedLegIds, cancellationToken);

        var attachments = await db.Attachments.AsNoTracking().Where(a => a.TripId == tripId).ToListAsync(cancellationToken);
        return new DeleteStopResponse(DtoMapper.ToDto(day, attachments));
    }

    public async Task<TripDayDto> BatchUpdateDayTimesAsync(
        Guid tripId,
        Guid dayId,
        Guid userId,
        BatchUpdateDayTimesRequest request,
        CancellationToken cancellationToken = default)
    {
        await auth.EnsureCanEditAsync(tripId, userId, cancellationToken);

        if (request.ExpectedStopIds is null)
        {
            throw new ValidationException("Expected stop IDs are required.");
        }

        var updates = request.Updates ?? [];
        if (request.Anchor is null && updates.Count == 0)
        {
            throw new ValidationException("At least an anchor edit or one stop time update is required.");
        }

        var seenUpdateIds = new HashSet<Guid>();
        foreach (var item in updates)
        {
            if (!seenUpdateIds.Add(item.StopId))
            {
                throw new ValidationException("Duplicate stop ID in updates.");
            }
        }

        if (request.Anchor is not null && seenUpdateIds.Contains(request.Anchor.StopId))
        {
            throw new ValidationException("Anchor stop cannot also appear in updates.");
        }

        if (request.Anchor is { IsTimeFixed: true, StartTime: null })
        {
            throw new ValidationException("A fixed-time stop requires a start time.");
        }

        var day = await db.TripDays
            .Include(d => d.Stops)
            .Include(d => d.Legs)
            .FirstOrDefaultAsync(d => d.Id == dayId && d.TripId == tripId, cancellationToken)
            ?? throw new NotFoundException("Day not found.");

        var orderedStops = day.Stops.OrderBy(s => s.SortOrder).ToList();
        if (!orderedStops.Select(s => s.Id).SequenceEqual(request.ExpectedStopIds))
        {
            throw new ConflictException("The stops in this day have changed. Refresh and try again.");
        }

        var stopsById = orderedStops.ToDictionary(s => s.Id);

        TripStop? anchorStop = null;
        if (request.Anchor is not null)
        {
            if (!stopsById.TryGetValue(request.Anchor.StopId, out anchorStop))
            {
                throw new ValidationException("Anchor stop does not belong to this day.");
            }

            if (anchorStop.RowVersion != request.Anchor.ExpectedRowVersion)
            {
                throw new ConflictException("A stop was modified concurrently. Refresh and try again.");
            }
        }

        var resolvedUpdates = new List<(TripStop Stop, StopTimeUpdateItem Item)>(updates.Count);
        foreach (var item in updates)
        {
            if (!stopsById.TryGetValue(item.StopId, out var targetStop))
            {
                throw new ValidationException("One or more stops do not belong to this day.");
            }

            if (targetStop.RowVersion != item.ExpectedRowVersion)
            {
                throw new ConflictException("A stop was modified concurrently. Refresh and try again.");
            }

            if (targetStop.IsTimeFixed)
            {
                throw new ValidationException("Fixed-time stops cannot be automatically shifted.");
            }

            resolvedUpdates.Add((targetStop, item));
        }

        if (anchorStop is not null && request.Anchor is not null)
        {
            anchorStop.StartTime = request.Anchor.StartTime;
            anchorStop.EndTime = request.Anchor.EndTime;
            anchorStop.IsTimeFixed = request.Anchor.IsTimeFixed;
            anchorStop.RowVersion++;
        }

        foreach (var (targetStop, item) in resolvedUpdates)
        {
            targetStop.StartTime = item.StartTime;
            targetStop.EndTime = item.EndTime;
            targetStop.RowVersion++;
        }

        await TouchTripAsync(tripId, cancellationToken);
        await db.SaveChangesAsync(cancellationToken);

        var attachments = await db.Attachments
            .AsNoTracking()
            .Where(a => a.TripId == tripId)
            .ToListAsync(cancellationToken);

        return DtoMapper.ToDto(day, attachments);
    }

    private async Task<(
        IReadOnlyList<TravelLeg> Created,
        IReadOnlyList<Guid> RemovedLegIds,
        IReadOnlyList<RouteCalculationJob> PendingJobs)> ReconcileDayLegsAsync(
        TripDay day,
        IReadOnlyList<TripStop> orderedStops,
        Guid userId,
        CancellationToken cancellationToken)
    {
        var diff = StopOrderingRules.ComputeLegDiff(orderedStops, day.Legs.ToList());
        var removedLegIds = new List<Guid>(diff.LegsToRemove.Count);

        foreach (var removed in diff.LegsToRemove)
        {
            removedLegIds.Add(removed.Id);
            day.Legs.Remove(removed);
            db.TravelLegs.Remove(removed);
        }

        var stopsById = orderedStops.ToDictionary(s => s.Id);
        var created = new List<TravelLeg>();
        var pendingJobs = new List<RouteCalculationJob>();

        foreach (var pair in diff.PairsToCreate)
        {
            var hasFrom = stopsById.TryGetValue(pair.FromStopId, out var fromStop);
            var hasTo = stopsById.TryGetValue(pair.ToStopId, out var toStop);
            var leg = new TravelLeg
            {
                Id = Guid.NewGuid(),
                TripDayId = day.Id,
                FromStopId = pair.FromStopId,
                ToStopId = pair.ToStopId,
                Mode = RoutingService.InferDefaultMode(fromStop, toStop),
                IsManualOverride = false,
                RoutingStatus = RouteCalculationStatus.None,
                RouteVersion = 0
            };

            if (hasFrom && hasTo)
            {
                var job = await routingService.PrepareLegForRouteAsync(
                    leg, fromStop!, toStop!, cancellationToken, budgetUserId: userId, dayDate: day.Date);
                if (job is not null)
                {
                    pendingJobs.Add(job);
                }
            }

            day.Legs.Add(leg);
            db.TravelLegs.Add(leg);
            created.Add(leg);
        }

        return (created, removedLegIds, pendingJobs);
    }

    private static void ValidateCoordinates(double? latitude, double? longitude)
    {
        if (latitude.HasValue && (!double.IsFinite(latitude.Value) || latitude.Value is < -90 or > 90))
        {
            throw new ValidationException("Latitude must be a finite number between -90 and 90.");
        }

        if (longitude.HasValue && (!double.IsFinite(longitude.Value) || longitude.Value is < -180 or > 180))
        {
            throw new ValidationException("Longitude must be a finite number between -180 and 180.");
        }
    }

    private async Task EnsureValidCategoryAsync(Guid tripId, Guid categoryId, CancellationToken cancellationToken)
    {
        var exists = await db.Categories.AnyAsync(
            c => c.Id == categoryId && (c.TripId == null || c.TripId == tripId),
            cancellationToken);
        if (!exists)
        {
            throw new ValidationException("Category does not exist or does not belong to this trip.");
        }
    }

    private static string? NormalizeOptionalText(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private async Task TouchTripAsync(Guid tripId, CancellationToken cancellationToken)
    {
        var trip = await db.Trips.FirstOrDefaultAsync(t => t.Id == tripId, cancellationToken);
        if (trip is not null)
        {
            trip.UpdatedAt = DateTimeOffset.UtcNow;
            trip.RowVersion++;
        }
    }
}
