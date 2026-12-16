import { describe, expect, it } from 'vitest';
import type { TravelLegDto, TripDetailDto, TripStopDto } from './types';
import {
  TEMP_STOP_PREFIX,
  applyAffectedDays,
  applyDayLegsUpdated,
  applyLegUpdated,
  applyStopCreated,
  applyStopUpdated,
  computeCrossDayTargetIndex,
  hasPendingLegs,
  optimisticCreateStop,
  optimisticDeleteStop,
  optimisticReorderStop,
  optimisticUpdateStop,
} from './tripCache';
import { buildDayWeatherSignature } from './weather';

function makeStop(id: string, dayId: string, sortOrder: number, title = id): TripStopDto {
  return {
    id,
    tripDayId: dayId,
    categoryId: null,
    sortOrder,
    title,
    startTime: null,
    endTime: null,
    isTimeFixed: false,
    latitude: 48.2 + sortOrder * 0.01,
    longitude: 16.37,
    address: null,
    websiteUrl: null,
    bookingRef: null,
    metadataJson: null,
    notes: null,
    isPrivateNotes: false,
    rowVersion: 1,
    attachments: [],
  };
}

function makeLeg(
  id: string,
  dayId: string,
  fromStopId: string,
  toStopId: string,
  routingStatus: TravelLegDto['routingStatus'] = 'Calculated'
): TravelLegDto {
  return {
    id,
    tripDayId: dayId,
    fromStopId,
    toStopId,
    mode: 'Walk',
    isManualOverride: false,
    durationMinutes: 10,
    distanceMeters: 800,
    routeGeoJson: null,
    carrier: null,
    lineOrFlightNumber: null,
    departureTime: null,
    arrivalTime: null,
    bookingRef: null,
    notes: null,
    routingStatus,
  };
}

function makeTrip(): TripDetailDto {
  const s1 = makeStop('s1', 'd1', 0, 'Start');
  const s2 = makeStop('s2', 'd1', 1, 'Middle');
  const s3 = makeStop('s3', 'd1', 2, 'End');
  const l1 = makeLeg('l1', 'd1', 's1', 's2', 'Calculated');
  const l2 = makeLeg('l2', 'd1', 's2', 's3', 'Calculated');

  return {
    id: 't1',
    title: 'Vienna',
    description: null,
    startDate: '2026-06-01',
    endDate: '2026-06-02',
    coverAttachmentId: null,
    generalNotes: null,
    role: 'Owner',
    rowVersion: 1,
    categories: [],
    days: [
      {
        id: 'd1',
        kind: 'Day',
        date: '2026-06-01',
        title: 'Day 1',
        sortOrder: 0,
        notes: null,
        stops: [s1, s2, s3],
        legs: [l1, l2],
      },
      {
        id: 'd2',
        kind: 'Day',
        date: '2026-06-02',
        title: 'Day 2',
        sortOrder: 1,
        notes: null,
        stops: [],
        legs: [],
      },
    ],
    attachments: [],
    members: [],
  };
}

describe('tripCache helpers', () => {
  it('optimistically inserts a temp stop, skips it in weather signature, then reconciles server stop and pending legs', () => {
    const trip = makeTrip();
    const tempId = `${TEMP_STOP_PREFIX}1`;

    const optimistic = optimisticCreateStop(
      trip,
      'd1',
      { title: 'Cafe', insertAtIndex: 1, latitude: 48.205, longitude: 16.37 },
      tempId
    );
    expect(optimistic.days[0].stops.map((s) => s.id)).toEqual(['s1', tempId, 's2', 's3']);
    // Broken leg l1 (s1->s2) removed optimistically, untouched leg l2 (s2->s3) preserved
    expect(optimistic.days[0].legs.map((l) => l.id)).toEqual(['l2']);

    // Temp stop must not trigger a wasted weather signature change
    expect(buildDayWeatherSignature(optimistic.days[0])).toBe(
      buildDayWeatherSignature(trip.days[0])
    );

    const serverStop = makeStop('s-real', 'd1', 1, 'Cafe');
    const pendingLegA = makeLeg('l-new-a', 'd1', 's1', 's-real', 'Pending');
    const pendingLegB = makeLeg('l-new-b', 'd1', 's-real', 's2', 'Pending');
    const settled = applyStopCreated(optimistic, 'd1', tempId, serverStop, [
      pendingLegA,
      pendingLegB,
    ]);

    expect(settled.days[0].stops.map((s) => s.id)).toEqual(['s1', 's-real', 's2', 's3']);
    expect(settled.days[0].legs.map((l) => l.id)).toEqual(['l-new-a', 'l-new-b', 'l2']);
    expect(hasPendingLegs(settled)).toBe(true);
  });

  it('optimistically reorders stops within a day and across days while pruning stale legs', () => {
    const trip = makeTrip();

    const sameDay = optimisticReorderStop(trip, 's3', 'd1', 0);
    expect(sameDay.days[0].stops.map((s) => s.id)).toEqual(['s3', 's1', 's2']);
    expect(sameDay.days[0].legs.map((l) => l.id)).toEqual(['l1']);

    const crossDay = optimisticReorderStop(trip, 's2', 'd2', 0);
    expect(crossDay.days[0].stops.map((s) => s.id)).toEqual(['s1', 's3']);
    expect(crossDay.days[0].legs).toEqual([]);
    expect(crossDay.days[1].stops.map((s) => s.id)).toEqual(['s2']);
    expect(crossDay.days[1].stops[0].tripDayId).toBe('d2');
  });

  it('optimistically updates, deletes, and patches legs/days cleanly', () => {
    const trip = makeTrip();

    const edited = optimisticUpdateStop(trip, 's1', { title: 'Updated Start' });
    expect(edited.days[0].stops[0].title).toBe('Updated Start');

    const withUpdatedStop = applyStopUpdated(
      edited,
      { ...edited.days[0].stops[0], title: 'Server Start' },
      undefined,
      [makeLeg('l1', 'd1', 's1', 's2', 'Pending')]
    );
    expect(withUpdatedStop.days[0].stops[0].title).toBe('Server Start');
    expect(hasPendingLegs(withUpdatedStop)).toBe(true);

    const legSettled = applyLegUpdated(
      withUpdatedStop,
      makeLeg('l1', 'd1', 's1', 's2', 'Calculated')
    );
    expect(hasPendingLegs(legSettled)).toBe(false);

    const dayRecalced = applyDayLegsUpdated(legSettled, 'd1', [
      makeLeg('l1', 'd1', 's1', 's2', 'Pending'),
      makeLeg('l2', 'd1', 's2', 's3', 'Pending'),
    ]);
    expect(hasPendingLegs(dayRecalced)).toBe(true);

    const deleted = optimisticDeleteStop(trip, 's2');
    expect(deleted.days[0].stops.map((s) => s.id)).toEqual(['s1', 's3']);
    expect(deleted.days[0].legs).toEqual([]);

    const patchedDay = applyAffectedDays(deleted, [
      {
        ...deleted.days[0],
        legs: [makeLeg('l-bridge', 'd1', 's1', 's3', 'Pending')],
      },
    ]);
    expect(patchedDay.days[0].legs.map((l) => l.id)).toEqual(['l-bridge']);
    expect(hasPendingLegs(patchedDay)).toBe(true);
  });

  it('propagates isTimeFixed in optimistic create/update and resets it when startTime is cleared', () => {
    const trip = makeTrip();
    const created = optimisticCreateStop(
      trip,
      'd1',
      { title: 'Flight Check-in', startTime: '08:00', isTimeFixed: true },
      `${TEMP_STOP_PREFIX}2`
    );
    const createdStop = created.days[0].stops[created.days[0].stops.length - 1];
    expect(createdStop.isTimeFixed).toBe(true);

    const fixed = optimisticUpdateStop(trip, 's1', {
      startTime: '09:00',
      isTimeFixed: true,
    });
    expect(fixed.days[0].stops[0].isTimeFixed).toBe(true);

    const cleared = optimisticUpdateStop(fixed, 's1', { startTime: null });
    expect(cleared.days[0].stops[0].startTime).toBeNull();
    expect(cleared.days[0].stops[0].isTimeFixed).toBe(false);
  });

  it('inserts fixed timed stops chronologically on cross-day move and appends flexible/untimed stops', () => {
    const targetDay = {
      stops: [
        { ...makeStop('a', 'd2', 0), startTime: '09:00' },
        { ...makeStop('b', 'd2', 1), startTime: null },
        { ...makeStop('c', 'd2', 2), startTime: '12:00' },
      ],
    };

    expect(
      computeCrossDayTargetIndex({ isTimeFixed: true, startTime: '10:30' }, targetDay)
    ).toBe(2);
    expect(
      computeCrossDayTargetIndex({ isTimeFixed: true, startTime: '08:00' }, targetDay)
    ).toBe(0);
    expect(
      computeCrossDayTargetIndex({ isTimeFixed: true, startTime: '15:00' }, targetDay)
    ).toBe(3);
    expect(
      computeCrossDayTargetIndex({ isTimeFixed: false, startTime: '10:30' }, targetDay)
    ).toBe(3);
    expect(
      computeCrossDayTargetIndex({ isTimeFixed: true, startTime: null }, targetDay)
    ).toBe(3);
  });
});
