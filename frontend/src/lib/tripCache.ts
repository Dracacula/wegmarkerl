import { parseClockMinutes } from './schedule';
import type {
  CreateStopRequest,
  TravelLegDto,
  TripDayDto,
  TripDetailDto,
  TripStopDto,
  UpdateStopRequest,
} from './types';

export const TEMP_STOP_PREFIX = 'temp-stop-';

export function isTempStopId(id: string): boolean {
  return id.startsWith(TEMP_STOP_PREFIX);
}

export function hasPendingLegs(trip: TripDetailDto | undefined): boolean {
  if (!trip) return false;
  for (const day of trip.days) {
    for (const leg of day.legs) {
      if (leg.routingStatus === 'Pending') {
        return true;
      }
    }
  }
  return false;
}

function rebalanceSortOrder(stops: TripStopDto[]): TripStopDto[] {
  return stops.map((s, idx) =>
    s.sortOrder === idx ? s : { ...s, sortOrder: idx }
  );
}

function keepAdjacentLegs(stops: TripStopDto[], legs: TravelLegDto[]): TravelLegDto[] {
  const validPairs = new Set<string>();
  for (let i = 0; i < stops.length - 1; i++) {
    validPairs.add(`${stops[i].id}->${stops[i + 1].id}`);
  }
  return legs.filter((l) => validPairs.has(`${l.fromStopId}->${l.toStopId}`));
}

function mergeDayLegs(
  stops: TripStopDto[],
  existingLegs: TravelLegDto[],
  incomingLegs: TravelLegDto[]
): TravelLegDto[] {
  const byId = new Map<string, TravelLegDto>();
  for (const leg of keepAdjacentLegs(stops, existingLegs)) {
    byId.set(leg.id, leg);
  }
  for (const leg of incomingLegs) {
    byId.set(leg.id, leg);
  }
  const stopIndex = new Map(stops.map((s, idx) => [s.id, idx]));
  return keepAdjacentLegs(stops, Array.from(byId.values())).sort(
    (a, b) =>
      (stopIndex.get(a.fromStopId) ?? Number.MAX_SAFE_INTEGER) -
      (stopIndex.get(b.fromStopId) ?? Number.MAX_SAFE_INTEGER)
  );
}

export function optimisticCreateStop(
  trip: TripDetailDto,
  dayId: string,
  body: CreateStopRequest,
  tempId: string
): TripDetailDto {
  return {
    ...trip,
    days: trip.days.map((day) => {
      if (day.id !== dayId) return day;
      const ordered = [...day.stops].sort((a, b) => a.sortOrder - b.sortOrder);
      const insertIdx =
        body.insertAtIndex !== undefined && body.insertAtIndex !== null
          ? Math.max(0, Math.min(body.insertAtIndex, ordered.length))
          : ordered.length;

      const tempStop: TripStopDto = {
        id: tempId,
        tripDayId: dayId,
        categoryId: body.categoryId ?? null,
        sortOrder: insertIdx,
        title: body.title.trim(),
        startTime: body.startTime ?? null,
        endTime: body.endTime ?? null,
        isTimeFixed: Boolean(body.startTime && body.isTimeFixed),
        latitude: body.latitude ?? null,
        longitude: body.longitude ?? null,
        address: body.address ?? null,
        websiteUrl: body.websiteUrl ?? null,
        bookingRef: body.bookingRef ?? null,
        metadataJson: body.metadataJson ?? null,
        notes: body.notes ?? null,
        isPrivateNotes: body.isPrivateNotes ?? false,
        rowVersion: 1,
        attachments: [],
      };

      ordered.splice(insertIdx, 0, tempStop);
      const nextStops = rebalanceSortOrder(ordered);
      return {
        ...day,
        stops: nextStops,
        legs: keepAdjacentLegs(nextStops, day.legs),
      };
    }),
  };
}

export function applyStopCreated(
  trip: TripDetailDto,
  dayId: string,
  tempId: string | undefined,
  stop: TripStopDto,
  recalculatedLegs: TravelLegDto[]
): TripDetailDto {
  return {
    ...trip,
    days: trip.days.map((day) => {
      if (day.id !== dayId) return day;
      const withoutTemp = day.stops.filter(
        (s) => s.id !== stop.id && (tempId === undefined || s.id !== tempId)
      );
      const ordered = [...withoutTemp].sort((a, b) => a.sortOrder - b.sortOrder);
      const targetIdx = Math.max(0, Math.min(stop.sortOrder, ordered.length));
      ordered.splice(targetIdx, 0, stop);
      const nextStops = rebalanceSortOrder(ordered);
      return {
        ...day,
        stops: nextStops,
        legs: mergeDayLegs(nextStops, day.legs, recalculatedLegs),
      };
    }),
  };
}

export function optimisticUpdateStop(
  trip: TripDetailDto,
  stopId: string,
  body: UpdateStopRequest
): TripDetailDto {
  return {
    ...trip,
    days: trip.days.map((day) => {
      if (!day.stops.some((s) => s.id === stopId)) return day;
      return {
        ...day,
        stops: day.stops.map((s) => {
          if (s.id !== stopId) return s;
          const nextIsTimeFixed =
            body.startTime === null && body.isTimeFixed !== true
              ? false
              : body.isTimeFixed !== undefined
                ? body.isTimeFixed
                : s.isTimeFixed;
          return {
            ...s,
            title: body.title !== undefined ? body.title.trim() || s.title : s.title,
            categoryId:
              body.categoryId !== undefined ? body.categoryId : s.categoryId,
            startTime:
              body.startTime !== undefined ? body.startTime : s.startTime,
            endTime: body.endTime !== undefined ? body.endTime : s.endTime,
            isTimeFixed: nextIsTimeFixed,
            latitude: body.latitude !== undefined ? body.latitude : s.latitude,
            longitude:
              body.longitude !== undefined ? body.longitude : s.longitude,
            address: body.address !== undefined ? body.address : s.address,
            websiteUrl:
              body.websiteUrl !== undefined ? body.websiteUrl : s.websiteUrl,
            bookingRef:
              body.bookingRef !== undefined ? body.bookingRef : s.bookingRef,
            metadataJson:
              body.metadataJson !== undefined
                ? body.metadataJson
                : s.metadataJson,
            notes: body.notes !== undefined ? body.notes : s.notes,
            isPrivateNotes:
              body.isPrivateNotes !== undefined
                ? body.isPrivateNotes
                : s.isPrivateNotes,
          };
        }),
      };
    }),
  };
}

export function applyStopUpdated(
  trip: TripDetailDto,
  stop: TripStopDto,
  updatedStops: TripStopDto[] | undefined,
  recalculatedLegs: TravelLegDto[]
): TripDetailDto {
  const updatedById = new Map<string, TripStopDto>([[stop.id, stop]]);
  if (updatedStops) {
    for (const s of updatedStops) {
      updatedById.set(s.id, s);
    }
  }

  return {
    ...trip,
    days: trip.days.map((day) => {
      if (day.id !== stop.tripDayId) return day;
      const nextStops = day.stops.map((s) => updatedById.get(s.id) ?? s);
      const nextLegs =
        recalculatedLegs.length > 0
          ? mergeDayLegs(nextStops, day.legs, recalculatedLegs)
          : day.legs;
      return {
        ...day,
        stops: nextStops,
        legs: nextLegs,
      };
    }),
  };
}

export function optimisticReorderStop(
  trip: TripDetailDto,
  stopId: string,
  targetDayId: string,
  targetIndex: number
): TripDetailDto {
  let movingStop: TripStopDto | null = null;
  let sourceDayId: string | null = null;

  for (const day of trip.days) {
    const found = day.stops.find((s) => s.id === stopId);
    if (found) {
      movingStop = found;
      sourceDayId = day.id;
      break;
    }
  }

  if (!movingStop || !sourceDayId) return trip;

  const movedStop: TripStopDto = { ...movingStop, tripDayId: targetDayId };

  return {
    ...trip,
    days: trip.days.map((day) => {
      if (day.id === sourceDayId && day.id === targetDayId) {
        const ordered = [...day.stops]
          .sort((a, b) => a.sortOrder - b.sortOrder)
          .filter((s) => s.id !== stopId);
        const clamped = Math.max(0, Math.min(targetIndex, ordered.length));
        ordered.splice(clamped, 0, movedStop);
        const nextStops = rebalanceSortOrder(ordered);
        return {
          ...day,
          stops: nextStops,
          legs: keepAdjacentLegs(nextStops, day.legs),
        };
      }

      if (day.id === sourceDayId) {
        const nextStops = rebalanceSortOrder(
          [...day.stops]
            .sort((a, b) => a.sortOrder - b.sortOrder)
            .filter((s) => s.id !== stopId)
        );
        return {
          ...day,
          stops: nextStops,
          legs: keepAdjacentLegs(nextStops, day.legs),
        };
      }

      if (day.id === targetDayId) {
        const ordered = [...day.stops].sort((a, b) => a.sortOrder - b.sortOrder);
        const clamped = Math.max(0, Math.min(targetIndex, ordered.length));
        ordered.splice(clamped, 0, movedStop);
        const nextStops = rebalanceSortOrder(ordered);
        return {
          ...day,
          stops: nextStops,
          legs: keepAdjacentLegs(nextStops, day.legs),
        };
      }

      return day;
    }),
  };
}

export function optimisticDeleteStop(
  trip: TripDetailDto,
  stopId: string
): TripDetailDto {
  return {
    ...trip,
    days: trip.days.map((day) => {
      if (!day.stops.some((s) => s.id === stopId)) return day;
      const nextStops = rebalanceSortOrder(
        [...day.stops]
          .sort((a, b) => a.sortOrder - b.sortOrder)
          .filter((s) => s.id !== stopId)
      );
      return {
        ...day,
        stops: nextStops,
        legs: keepAdjacentLegs(nextStops, day.legs),
      };
    }),
  };
}

export function applyAffectedDays(
  trip: TripDetailDto,
  affectedDays: TripDayDto[]
): TripDetailDto {
  const byId = new Map(affectedDays.map((d) => [d.id, d]));
  return {
    ...trip,
    days: trip.days.map((day) => byId.get(day.id) ?? day),
  };
}

export function applyLegUpdated(
  trip: TripDetailDto,
  leg: TravelLegDto
): TripDetailDto {
  return {
    ...trip,
    days: trip.days.map((day) => {
      if (day.id !== leg.tripDayId) return day;
      const exists = day.legs.some((l) => l.id === leg.id);
      return {
        ...day,
        legs: exists
          ? day.legs.map((l) => (l.id === leg.id ? leg : l))
          : [...day.legs, leg],
      };
    }),
  };
}

export function applyDayLegsUpdated(
  trip: TripDetailDto,
  dayId: string,
  legs: TravelLegDto[]
): TripDetailDto {
  return {
    ...trip,
    days: trip.days.map((day) => (day.id === dayId ? { ...day, legs } : day)),
  };
}

/**
 * Computes the insertion index when moving a stop to another day:
 * fixed timed stops insert chronologically before the first later timed stop;
 * flexible or untimed stops append at the end.
 */
export function computeCrossDayTargetIndex(
  movingStop: Pick<TripStopDto, 'isTimeFixed' | 'startTime'>,
  targetDay: Pick<TripDayDto, 'stops'> | undefined
): number {
  if (!targetDay) return 0;
  const ordered = [...targetDay.stops].sort((a, b) => a.sortOrder - b.sortOrder);
  if (!movingStop.isTimeFixed || !movingStop.startTime) {
    return ordered.length;
  }
  const movedStartMin = parseClockMinutes(movingStop.startTime);
  if (movedStartMin === null) {
    return ordered.length;
  }
  const insertIdx = ordered.findIndex((s) => {
    const startMin = parseClockMinutes(s.startTime);
    return startMin !== null && startMin > movedStartMin;
  });
  return insertIdx === -1 ? ordered.length : insertIdx;
}
