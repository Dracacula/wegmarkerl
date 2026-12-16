import { describe, expect, it } from 'vitest';
import {
  analyzeDaySchedule,
  computeDayCarryOver,
  computeStopDurationMinutes,
  evaluateStopOpeningHours,
  formatClockMinutes,
  isLegConflict,
  isOvernightRange,
  MAX_OPENING_HOURS_WINDOWS,
  parseClockMinutes,
  parseOpeningHours,
  proposeDayReflow,
  type DayReflowProposal,
  type ScheduleDay,
  type ScheduleLeg,
  type ScheduleStop,
} from './schedule';
import type { TripDayDto, TripStopDto, TravelLegDto } from './types';

function makeStop(
  id: string,
  sortOrder: number,
  startTime: string | null,
  endTime: string | null,
  extra: Partial<ScheduleStop> = {}
): ScheduleStop {
  return {
    id,
    sortOrder,
    title: extra.title ?? `Stop ${id}`,
    startTime,
    endTime,
    isTimeFixed: extra.isTimeFixed ?? false,
    metadataJson: extra.metadataJson ?? null,
    rowVersion: extra.rowVersion ?? 1,
  };
}

function makeLeg(
  id: string,
  fromStopId: string,
  toStopId: string,
  durationMinutes: number | null,
  extra: Partial<ScheduleLeg> = {}
): ScheduleLeg {
  return {
    id,
    fromStopId,
    toStopId,
    mode: extra.mode ?? 'Walk',
    durationMinutes,
    departureTime: extra.departureTime ?? null,
    arrivalTime: extra.arrivalTime ?? null,
    routingStatus: extra.routingStatus ?? 'Calculated',
  };
}

function makeDay(
  stops: ScheduleStop[],
  legs: ScheduleLeg[],
  extra: Partial<Pick<ScheduleDay, 'id' | 'title'>> = {}
): ScheduleDay {
  return {
    id: extra.id ?? 'day-1',
    title: extra.title ?? 'Day 1',
    stops,
    legs,
  };
}

function applyReflowToDay(day: ScheduleDay, proposal: DayReflowProposal): ScheduleDay {
  const byId = new Map(proposal.changes.map((c) => [c.stopId, c]));
  return {
    ...day,
    stops: day.stops.map((s) => {
      const ch = byId.get(s.id);
      if (!ch) return s;
      return {
        ...s,
        startTime: ch.newStartTime,
        endTime: ch.newEndTime,
      };
    }),
  };
}

describe('time helpers', () => {
  it('parses valid HH:mm and HH:mm:ss clock times and rejects invalid values', () => {
    expect(parseClockMinutes('00:00')).toBe(0);
    expect(parseClockMinutes('09:30')).toBe(570);
    expect(parseClockMinutes('9:05')).toBe(545);
    expect(parseClockMinutes('23:59')).toBe(1439);
    expect(parseClockMinutes('07:15:00')).toBe(435);
    expect(parseClockMinutes('07:15:30.250')).toBe(435);
    expect(parseClockMinutes(' 14:20 ')).toBe(860);

    expect(parseClockMinutes(null)).toBeNull();
    expect(parseClockMinutes(undefined)).toBeNull();
    expect(parseClockMinutes('')).toBeNull();
    expect(parseClockMinutes('24:00')).toBeNull();
    expect(parseClockMinutes('12:60')).toBeNull();
    expect(parseClockMinutes('12:00:60')).toBeNull();
    expect(parseClockMinutes('-01:00')).toBeNull();
    expect(parseClockMinutes('not-a-time')).toBeNull();
  });

  it('formats minutes modulo 1440 as zero-padded HH:mm', () => {
    expect(formatClockMinutes(0)).toBe('00:00');
    expect(formatClockMinutes(65)).toBe('01:05');
    expect(formatClockMinutes(1439)).toBe('23:59');
    expect(formatClockMinutes(1440)).toBe('00:00');
    expect(formatClockMinutes(1500)).toBe('01:00');
    expect(formatClockMinutes(-30)).toBe('23:30');
  });

  it('detects overnight ranges only when end < start', () => {
    expect(isOvernightRange('22:00', '01:00')).toBe(true);
    expect(isOvernightRange('22:30:00', '07:15:00')).toBe(true);
    expect(isOvernightRange('09:00', '10:00')).toBe(false);
    expect(isOvernightRange('09:00', '09:00')).toBe(false);
    expect(isOvernightRange('09:00', null)).toBe(false);
    expect(isOvernightRange(null, '10:00')).toBe(false);
  });

  it('computes stop duration including overnight wrap and zero-length stays', () => {
    expect(computeStopDurationMinutes('09:00', '10:30')).toBe(90);
    expect(computeStopDurationMinutes('09:00', '09:00')).toBe(0);
    expect(computeStopDurationMinutes('22:00', '01:00')).toBe(180);
    expect(computeStopDurationMinutes('23:45', '00:15')).toBe(30);
    expect(computeStopDurationMinutes('09:00', null)).toBeNull();
    expect(computeStopDurationMinutes(null, '10:00')).toBeNull();
  });
});

describe('computeDayCarryOver', () => {
  it('returns null on a normal daytime schedule', () => {
    const day = makeDay(
      [
        makeStop('s1', 0, '09:00', '10:00'),
        makeStop('s2', 1, '11:00', '18:00'),
      ],
      [makeLeg('l1', 's1', 's2', 20)]
    );
    expect(computeDayCarryOver(day)).toBeNull();
  });

  it('carries over when the final timed stop crosses midnight', () => {
    const day = makeDay(
      [
        makeStop('s1', 0, '19:00', '21:00', { title: 'Dinner' }),
        makeStop('s2', 1, '22:00', '01:00', { title: 'Jazz Club' }),
      ],
      [makeLeg('l1', 's1', 's2', 15)],
      { id: 'd1', title: 'Salzburg' }
    );

    expect(computeDayCarryOver(day)).toEqual({
      sourceDayId: 'd1',
      sourceDayTitle: 'Salzburg',
      sourceStopId: 's2',
      sourceStopTitle: 'Jazz Club',
      kind: 'stop',
      untilMinutes: 60,
      untilTime: '01:00',
    });
  });

  it('still carries over an overnight final timed stop followed by an untimed stop', () => {
    const day = makeDay(
      [
        makeStop('s1', 0, '22:00', '01:30', { title: 'Night Bar' }),
        makeStop('s2', 1, null, null, { title: 'Hotel' }),
      ],
      [makeLeg('l1', 's1', 's2', 10)]
    );

    expect(computeDayCarryOver(day)).toEqual({
      sourceDayId: 'day-1',
      sourceDayTitle: 'Day 1',
      sourceStopId: 's1',
      sourceStopTitle: 'Night Bar',
      kind: 'stop',
      untilMinutes: 90,
      untilTime: '01:30',
    });
  });

  it('carries over an overnight train leg leading to an untimed destination stop', () => {
    const day = makeDay(
      [
        makeStop('s1', 0, '22:00', '22:30', { title: 'Vienna Hbf' }),
        makeStop('s2', 1, null, null, { title: 'Venice Santa Lucia' }),
      ],
      [
        makeLeg('l1', 's1', 's2', 525, {
          mode: 'Train',
          departureTime: '22:30',
          arrivalTime: '07:15',
        }),
      ],
      { id: 'd1', title: 'Night Train' }
    );

    expect(computeDayCarryOver(day)).toEqual({
      sourceDayId: 'd1',
      sourceDayTitle: 'Night Train',
      sourceStopId: 's2',
      sourceStopTitle: 'Venice Santa Lucia',
      kind: 'leg',
      legMode: 'Train',
      untilMinutes: 435,
      untilTime: '07:15',
    });
  });

  it('extends carry-over to the final stop end when a timed next-morning stop follows an overnight train', () => {
    const day = makeDay(
      [
        makeStop('s1', 0, '22:00', '22:30', { title: 'Vienna Hbf' }),
        makeStop('s2', 1, '07:15', '08:00', { title: 'Venice Breakfast' }),
      ],
      [
        makeLeg('l1', 's1', 's2', 525, {
          mode: 'Train',
          departureTime: '22:30',
          arrivalTime: '07:15',
        }),
      ]
    );

    expect(computeDayCarryOver(day)).toEqual({
      sourceDayId: 'day-1',
      sourceDayTitle: 'Day 1',
      sourceStopId: 's2',
      sourceStopTitle: 'Venice Breakfast',
      kind: 'stop',
      untilMinutes: 480,
      untilTime: '08:00',
    });
  });

  it('keeps leg carry-over when the arrival stop ends at or before leg arrival', () => {
    const day = makeDay(
      [
        makeStop('s1', 0, '22:00', '22:30', { title: 'Vienna Hbf' }),
        makeStop('s2', 1, '07:15', null, { title: 'Venice Santa Lucia' }),
      ],
      [
        makeLeg('l1', 's1', 's2', 525, {
          mode: 'Train',
          departureTime: '22:30',
          arrivalTime: '07:15',
        }),
      ]
    );

    expect(computeDayCarryOver(day)).toEqual({
      sourceDayId: 'day-1',
      sourceDayTitle: 'Day 1',
      sourceStopId: 's2',
      sourceStopTitle: 'Venice Santa Lucia',
      kind: 'leg',
      legMode: 'Train',
      untilMinutes: 435,
      untilTime: '07:15',
    });
  });

  it('does not treat a westbound Flight with arr < dep as an overnight carry-over', () => {
    const day = makeDay(
      [
        makeStop('s1', 0, '16:00', '17:30', { title: 'LHR' }),
        makeStop('s2', 1, null, null, { title: 'JFK' }),
      ],
      [
        makeLeg('l1', 's1', 's2', 480, {
          mode: 'Flight',
          departureTime: '18:00',
          arrivalTime: '16:00',
        }),
      ]
    );

    expect(computeDayCarryOver(day)).toBeNull();
  });

  it('does not falsely carry over when an overnight stop was dragged before daytime stops', () => {
    const day = makeDay(
      [
        makeStop('s1', 0, '22:00', '01:00', { title: 'Late Bar' }),
        makeStop('s2', 1, '10:00', '11:00', { title: 'Museum' }),
        makeStop('s3', 2, '14:00', '15:00', { title: 'Lunch' }),
      ],
      [makeLeg('l1', 's1', 's2', 15), makeLeg('l2', 's2', 's3', 15)]
    );

    expect(computeDayCarryOver(day)).toBeNull();
  });
});

describe('analyzeDaySchedule', () => {
  it('shows every >= 1 min free gap and keeps 0 min exact fit silent', () => {
    const day = makeDay(
      [
        makeStop('s1', 0, '09:00', '10:00'),
        makeStop('s2', 1, '10:15', '11:00'), // exact 0 min gap
        makeStop('s3', 2, '11:16', '12:00'), // 1 min free gap
        makeStop('s4', 3, '13:30', '14:00'), // 70 min free gap
      ],
      [
        makeLeg('l1', 's1', 's2', 15),
        makeLeg('l2', 's2', 's3', 15),
        makeLeg('l3', 's3', 's4', 20),
      ]
    );

    const analysis = analyzeDaySchedule(day);
    expect(analysis.conflictCount).toBe(0);
    expect(analysis.hasPendingRoutes).toBe(false);
    expect(analysis.legStatuses['l1']).toEqual({ kind: 'ok' });
    expect(analysis.legStatuses['l2']).toEqual({ kind: 'free-gap', freeMinutes: 1 });
    expect(analysis.legStatuses['l3']).toEqual({ kind: 'free-gap', freeMinutes: 70 });
  });

  it('detects short travel time and start-only stops without inventing stay duration', () => {
    const day = makeDay(
      [
        makeStop('s1', 0, '09:00', '10:00'),
        makeStop('s2', 1, '10:10', null), // 22 min walk -> 12 min short
        makeStop('s3', 2, '10:25', '11:00'), // s2 effective end = 10:10, 20 min walk -> 5 min short
      ],
      [makeLeg('l1', 's1', 's2', 22), makeLeg('l2', 's2', 's3', 20)]
    );

    const analysis = analyzeDaySchedule(day);
    expect(analysis.legStatuses['l1']).toEqual({ kind: 'short', shortfallMinutes: 12 });
    expect(analysis.legStatuses['l2']).toEqual({ kind: 'short', shortfallMinutes: 5 });
    expect(analysis.conflictCount).toBe(2);
    expect(isLegConflict(analysis.legStatuses['l1'])).toBe(true);
  });

  it('detects out-of-order stops on non-flight legs', () => {
    const day = makeDay(
      [
        makeStop('s1', 0, '14:00', '15:00'),
        makeStop('s2', 1, '10:00', '11:00'),
      ],
      [makeLeg('l1', 's1', 's2', 15)]
    );

    const analysis = analyzeDaySchedule(day);
    expect(analysis.legStatuses['l1']).toEqual({ kind: 'out-of-order' });
    expect(analysis.conflictCount).toBe(1);
  });

  it('handles explicit transit departure/arrival times including missed departures and overnight trains', () => {
    const missedDay = makeDay(
      [
        makeStop('s1', 0, '09:00', '10:25'),
        makeStop('s2', 1, null, null), // untimed destination still catches missed departure
      ],
      [
        makeLeg('l1', 's1', 's2', 90, {
          mode: 'Train',
          departureTime: '10:15',
          arrivalTime: '11:45',
        }),
      ]
    );
    const missed = analyzeDaySchedule(missedDay);
    expect(missed.legStatuses['l1']).toEqual({
      kind: 'missed-departure',
      shortfallMinutes: 10,
    });
    expect(missed.conflictCount).toBe(1);

    const overnightOk = makeDay(
      [
        makeStop('s1', 0, '21:00', '22:00'),
        makeStop('s2', 1, '07:30', '08:30'),
      ],
      [
        makeLeg('l1', 's1', 's2', 525, {
          mode: 'Train',
          departureTime: '22:30',
          arrivalTime: '07:15',
        }),
      ]
    );
    const okAnalysis = analyzeDaySchedule(overnightOk);
    expect(okAnalysis.legStatuses['l1']).toEqual({ kind: 'free-gap', freeMinutes: 15 });
    expect(okAnalysis.conflictCount).toBe(0);

    const overnightShort = makeDay(
      [
        makeStop('s1', 0, '21:00', '22:00'),
        makeStop('s2', 1, '07:00', '08:00'),
      ],
      [
        makeLeg('l1', 's1', 's2', 525, {
          mode: 'Train',
          departureTime: '22:30',
          arrivalTime: '07:15',
        }),
      ]
    );
    const shortAnalysis = analyzeDaySchedule(overnightShort);
    expect(shortAnalysis.legStatuses['l1']).toEqual({
      kind: 'short',
      shortfallMinutes: 15,
    });
    expect(shortAnalysis.conflictCount).toBe(1);
  });

  it('applies Flight boundary exception for westbound flights with and without explicit times', () => {
    const noExplicitTimes = makeDay(
      [
        makeStop('s1', 0, '16:00', '17:30'),
        makeStop('s2', 1, '16:30', '17:30'),
      ],
      [makeLeg('l1', 's1', 's2', 480, { mode: 'Flight' })]
    );
    const res1 = analyzeDaySchedule(noExplicitTimes);
    expect(res1.legStatuses['l1']).toEqual({ kind: 'ok' });
    expect(res1.conflictCount).toBe(0);

    const withExplicitOk = makeDay(
      [
        makeStop('s1', 0, '16:00', '17:30'),
        makeStop('s2', 1, '16:30', '17:30'),
      ],
      [
        makeLeg('l1', 's1', 's2', 480, {
          mode: 'Flight',
          departureTime: '18:00',
          arrivalTime: '16:00',
        }),
      ]
    );
    const res2 = analyzeDaySchedule(withExplicitOk);
    expect(res2.legStatuses['l1']).toEqual({ kind: 'free-gap', freeMinutes: 30 });
    expect(res2.conflictCount).toBe(0);

    const withExplicitMissed = makeDay(
      [
        makeStop('s1', 0, '16:00', '18:10'),
        makeStop('s2', 1, '16:30', '17:30'),
      ],
      [
        makeLeg('l1', 's1', 's2', 480, {
          mode: 'Flight',
          departureTime: '18:00',
          arrivalTime: '16:00',
        }),
      ]
    );
    const res3 = analyzeDaySchedule(withExplicitMissed);
    expect(res3.legStatuses['l1']).toEqual({
      kind: 'missed-departure',
      shortfallMinutes: 10,
    });
    expect(res3.conflictCount).toBe(1);

    const withExplicitShortArrival = makeDay(
      [
        makeStop('s1', 0, '16:00', '17:30'),
        makeStop('s2', 1, '15:45', '16:45'),
      ],
      [
        makeLeg('l1', 's1', 's2', 480, {
          mode: 'Flight',
          departureTime: '18:00',
          arrivalTime: '16:00',
        }),
      ]
    );
    const res4 = analyzeDaySchedule(withExplicitShortArrival);
    expect(res4.legStatuses['l1']).toEqual({ kind: 'short', shortfallMinutes: 15 });
    expect(res4.conflictCount).toBe(1);
  });

  it('flags provable chronology conflicts across untimed stops without flagging fake travel conflicts', () => {
    const cleanUntimed = makeDay(
      [
        makeStop('a', 0, '09:00', '10:00'),
        makeStop('b', 1, null, null),
        makeStop('c', 2, '10:05', '11:00'),
      ],
      [makeLeg('l1', 'a', 'b', 20), makeLeg('l2', 'b', 'c', 20)]
    );
    const cleanRes = analyzeDaySchedule(cleanUntimed);
    expect(cleanRes.conflictCount).toBe(0);
    expect(cleanRes.stopPairConflicts).toEqual([]);

    const overlapUntimed = makeDay(
      [
        makeStop('a', 0, '09:00', '11:00'),
        makeStop('b', 1, null, null),
        makeStop('c', 2, '10:15', '11:30'),
      ],
      [makeLeg('l1', 'a', 'b', 10), makeLeg('l2', 'b', 'c', 10)]
    );
    const overlapRes = analyzeDaySchedule(overlapUntimed);
    expect(overlapRes.stopPairConflicts).toEqual([
      { fromStopId: 'a', toStopId: 'c', kind: 'short', shortfallMinutes: 45 },
    ]);
    expect(overlapRes.conflictCount).toBe(1);

    const outOfOrderUntimed = makeDay(
      [
        makeStop('a', 0, '14:00', '15:00'),
        makeStop('b', 1, null, null),
        makeStop('c', 2, '10:00', '11:00'),
      ],
      [makeLeg('l1', 'a', 'b', 10), makeLeg('l2', 'b', 'c', 10)]
    );
    const oooRes = analyzeDaySchedule(outOfOrderUntimed);
    expect(oooRes.stopPairConflicts).toEqual([
      { fromStopId: 'a', toStopId: 'c', kind: 'out-of-order' },
    ]);
    expect(oooRes.conflictCount).toBe(1);
  });

  it('evaluates Day N+1 carry-over status for conflict, free gap, and exact fit', () => {
    const day1 = makeDay(
      [
        makeStop('d1s1', 0, '22:00', '22:30'),
        makeStop('d1s2', 1, null, null, { title: 'Venice' }),
      ],
      [
        makeLeg('d1l1', 'd1s1', 'd1s2', 525, {
          mode: 'Train',
          departureTime: '22:30',
          arrivalTime: '07:15',
        }),
      ],
      { id: 'd1', title: 'Day 1' }
    );
    const carryOver = computeDayCarryOver(day1);
    expect(carryOver).not.toBeNull();

    const conflictDay2 = makeDay([makeStop('d2s1', 0, '07:00', '08:00')], []);
    const conflictRes = analyzeDaySchedule(conflictDay2, carryOver);
    expect(conflictRes.carryOverStatus).toEqual({ kind: 'short', shortfallMinutes: 15 });
    expect(conflictRes.conflictCount).toBe(1);

    const gapDay2 = makeDay([makeStop('d2s1', 0, '07:16', '08:00')], []);
    const gapRes = analyzeDaySchedule(gapDay2, carryOver);
    expect(gapRes.carryOverStatus).toEqual({ kind: 'free-gap', freeMinutes: 1 });
    expect(gapRes.conflictCount).toBe(0);

    const exactDay2 = makeDay([makeStop('d2s1', 0, '07:15', '08:00')], []);
    const exactRes = analyzeDaySchedule(exactDay2, carryOver);
    expect(exactRes.carryOverStatus).toEqual({ kind: 'ok' });
    expect(exactRes.conflictCount).toBe(0);
  });

  it('defers conflicts on Pending legs and sets hasPendingRoutes', () => {
    const day = makeDay(
      [
        makeStop('s1', 0, '09:00', '10:00'),
        makeStop('s2', 1, '09:30', '10:30'),
        makeStop('s3', 2, '10:20', '11:00'),
      ],
      [
        makeLeg('l1', 's1', 's2', null, { routingStatus: 'Pending' }),
        makeLeg('l2', 's2', 's3', 15, { routingStatus: 'Calculated' }),
      ]
    );

    const analysis = analyzeDaySchedule(day);
    expect(analysis.hasPendingRoutes).toBe(true);
    expect(analysis.legStatuses['l1']).toEqual({ kind: 'pending' });
    expect(analysis.legStatuses['l2']).toEqual({ kind: 'short', shortfallMinutes: 25 });
    expect(analysis.conflictCount).toBe(1);
  });

  it('accepts full TripDayDto structurally without requiring isTimeFixed on TripStopDto', () => {
    const stop: TripStopDto = {
      id: 's1',
      tripDayId: 'd1',
      categoryId: null,
      sortOrder: 0,
      title: 'Mirabell',
      startTime: '09:00:00',
      endTime: '10:00:00',
      isTimeFixed: false,
      latitude: null,
      longitude: null,
      address: null,
      websiteUrl: null,
      bookingRef: null,
      metadataJson: null,
      notes: null,
      isPrivateNotes: false,
      rowVersion: 2,
      attachments: [],
    };
    const leg: TravelLegDto = {
      id: 'l1',
      tripDayId: 'd1',
      fromStopId: 's1',
      toStopId: 's2',
      mode: 'Walk',
      isManualOverride: false,
      durationMinutes: 15,
      distanceMeters: 1000,
      routeGeoJson: null,
      carrier: null,
      lineOrFlightNumber: null,
      departureTime: null,
      arrivalTime: null,
      bookingRef: null,
      notes: null,
      routingStatus: 'Calculated',
    };
    const dayDto: TripDayDto = {
      id: 'd1',
      kind: 'Day',
      date: '2026-12-20',
      title: 'Salzburg',
      sortOrder: 0,
      notes: null,
      stops: [stop, { ...stop, id: 's2', sortOrder: 1, startTime: '10:30:00', endTime: '11:30:00' }],
      legs: [leg],
    };

    const analysis = analyzeDaySchedule(dayDto);
    expect(analysis.conflictCount).toBe(0);
    expect(analysis.legStatuses['l1']).toEqual({ kind: 'free-gap', freeMinutes: 15 });
    expect(proposeDayReflow(dayDto).changes).toEqual([]);
  });
});

describe('proposeDayReflow', () => {
  it('pushes conflicting stops and lets downstream free gaps absorb delays', () => {
    const day = makeDay(
      [
        makeStop('s1', 0, '09:00', '10:00', { rowVersion: 2 }),
        makeStop('s2', 1, '10:05', '11:05', { rowVersion: 3 }), // needs 10:20 (+15)
        makeStop('s3', 2, '11:30', '12:30', { rowVersion: 4 }), // needs 11:35 (+5)
        makeStop('s4', 3, '14:00', '15:00', { rowVersion: 5 }), // 12:35 + 15 = 12:50 <= 14:00 -> untouched!
      ],
      [
        makeLeg('l1', 's1', 's2', 20),
        makeLeg('l2', 's2', 's3', 15),
        makeLeg('l3', 's3', 's4', 15),
      ]
    );

    const proposal = proposeDayReflow(day);
    expect(proposal.warnings).toEqual([]);
    expect(proposal.changes).toEqual([
      {
        stopId: 's2',
        title: 'Stop s2',
        rowVersion: 3,
        oldStartTime: '10:05',
        oldEndTime: '11:05',
        newStartTime: '10:20',
        newEndTime: '11:20',
        crossesMidnight: false,
      },
      {
        stopId: 's3',
        title: 'Stop s3',
        rowVersion: 4,
        oldStartTime: '11:30',
        oldEndTime: '12:30',
        newStartTime: '11:35',
        newEndTime: '12:35',
        crossesMidnight: false,
      },
    ]);

    const after = applyReflowToDay(day, proposal);
    expect(analyzeDaySchedule(after).conflictCount).toBe(0);
  });

  it('normalizes a late stop dragged to the top of the day while preserving duration', () => {
    const day = makeDay(
      [
        makeStop('dinner', 0, '19:00', '20:30', { title: 'Dinner' }),
        makeStop('mira', 1, '09:00', '10:00', { title: 'Mirabell' }),
        makeStop('cafe', 2, '13:00', '14:00', { title: 'Cafe' }),
      ],
      [makeLeg('l1', 'dinner', 'mira', 15), makeLeg('l2', 'mira', 'cafe', 15)]
    );

    const proposal = proposeDayReflow(day);
    expect(proposal.warnings).toEqual([]);
    expect(proposal.changes.map((c) => [c.stopId, c.newStartTime, c.newEndTime])).toEqual([
      ['dinner', '09:00', '10:30'],
      ['mira', '10:45', '11:45'],
    ]); // cafe at 13:00 absorbed the shift!
    expect(analyzeDaySchedule(applyReflowToDay(day, proposal)).conflictCount).toBe(0);
  });

  it('normalizes a late stop dragged into the middle of a segment', () => {
    const day = makeDay(
      [
        makeStop('s1', 0, '09:00', '10:00'),
        makeStop('late', 1, '19:00', '20:00'),
        makeStop('s3', 2, '10:30', '11:30'),
      ],
      [makeLeg('l1', 's1', 'late', 15), makeLeg('l2', 'late', 's3', 15)]
    );

    const proposal = proposeDayReflow(day);
    expect(proposal.warnings).toEqual([]);
    expect(proposal.changes.map((c) => [c.stopId, c.newStartTime, c.newEndTime])).toEqual([
      ['late', '10:15', '11:15'],
      ['s3', '11:30', '12:30'],
    ]);
    expect(analyzeDaySchedule(applyReflowToDay(day, proposal)).conflictCount).toBe(0);
  });

  it('handles a cross-day stale stop appended at the end of a day', () => {
    const day = makeDay(
      [
        makeStop('s1', 0, '09:00', '10:00'),
        makeStop('s2', 1, '11:00', '12:00'),
        makeStop('moved', 2, '09:30', '10:30'),
      ],
      [makeLeg('l1', 's1', 's2', 15), makeLeg('l2', 's2', 'moved', 15)]
    );

    const proposal = proposeDayReflow(day);
    expect(proposal.warnings).toEqual([]);
    expect(proposal.changes.map((c) => [c.stopId, c.newStartTime, c.newEndTime])).toEqual([
      ['s2', '10:15', '11:15'],
      ['moved', '11:30', '12:30'],
    ]);
    expect(analyzeDaySchedule(applyReflowToDay(day, proposal)).conflictCount).toBe(0);
  });

  it('keeps fixed stops immutable, lists fixedAnchors, and includes colliding changes with hits-fixed-stop warning', () => {
    const day = makeDay(
      [
        makeStop('f1', 0, '09:00', '10:00', { title: 'Fortress', isTimeFixed: true }),
        makeStop('s2', 1, '09:45', '11:00', { title: 'Cafe' }), // pushed to 10:15-11:30
        makeStop('f3', 2, '11:30', '12:30', { title: 'Concert', isTimeFixed: true }), // 11:30 + 15 = 11:45 -> 15 min short
        makeStop('s4', 3, '12:40', '13:30', { title: 'Walk' }), // pushed to 12:45-13:35
      ],
      [
        makeLeg('l1', 'f1', 's2', 15),
        makeLeg('l2', 's2', 'f3', 15),
        makeLeg('l3', 'f3', 's4', 15),
      ]
    );

    const proposal = proposeDayReflow(day);
    expect(proposal.fixedAnchors).toEqual([
      { stopId: 'f1', title: 'Fortress', startTime: '09:00', endTime: '10:00' },
      { stopId: 'f3', title: 'Concert', startTime: '11:30', endTime: '12:30' },
    ]);
    expect(proposal.changes.map((c) => [c.stopId, c.newStartTime, c.newEndTime])).toEqual([
      ['s2', '10:15', '11:30'],
      ['s4', '12:45', '13:35'],
    ]);
    expect(proposal.warnings).toEqual([
      {
        kind: 'hits-fixed-stop',
        stopId: 's2',
        stopTitle: 'Cafe',
        targetTitle: 'Concert',
        targetTime: '11:30',
        shortfallMinutes: 15,
      },
    ]);
  });

  it('respects segment start max(cursor, minLaterStart) after a fixed stop', () => {
    const day = makeDay(
      [
        makeStop('f1', 0, '09:00', '10:00', { isTimeFixed: true }),
        makeStop('s2', 1, '18:00', '19:00'),
        makeStop('s3', 2, '11:00', '12:00'),
      ],
      [makeLeg('l1', 'f1', 's2', 15), makeLeg('l2', 's2', 's3', 15)]
    );

    const proposal = proposeDayReflow(day);
    expect(proposal.changes.map((c) => [c.stopId, c.newStartTime, c.newEndTime])).toEqual([
      ['s2', '11:00', '12:00'],
      ['s3', '12:15', '13:15'],
    ]);
    expect(proposal.warnings).toEqual([]);
  });

  it('treats explicit leg departure/arrival times as fixed transit boundaries', () => {
    const day = makeDay(
      [
        makeStop('s1', 0, '09:00', '10:00', { title: 'Breakfast' }),
        makeStop('s2', 1, '10:00', '11:00', { title: 'Station' }), // pushed to 10:15-11:15 -> misses 11:00 train by 15 min
        makeStop('s3', 2, '12:00', '13:00', { title: 'Arrival City' }), // train arrives 12:30 -> pushed to 12:30-13:30
      ],
      [
        makeLeg('l1', 's1', 's2', 15),
        makeLeg('l2', 's2', 's3', 90, {
          mode: 'Train',
          departureTime: '11:00',
          arrivalTime: '12:30',
        }),
      ]
    );

    const proposal = proposeDayReflow(day);
    expect(proposal.changes.map((c) => [c.stopId, c.newStartTime, c.newEndTime])).toEqual([
      ['s2', '10:15', '11:15'],
      ['s3', '12:30', '13:30'],
    ]);
    expect(proposal.warnings).toEqual([
      {
        kind: 'missed-departure',
        stopId: 's2',
        stopTitle: 'Station',
        targetTitle: 'Arrival City',
        targetTime: '11:00',
        shortfallMinutes: 15,
      },
    ]);
  });

  it('splits segments at overnight train legs and westbound flights without corrupting pre-leg stops', () => {
    const nightTrainDay = makeDay(
      [
        makeStop('s1', 0, '21:00', '22:00'),
        makeStop('s2', 1, '07:00', '08:00'), // before 07:15 train arrival -> shifts to 07:15-08:15
      ],
      [
        makeLeg('l1', 's1', 's2', 525, {
          mode: 'Train',
          departureTime: '22:30',
          arrivalTime: '07:15',
        }),
      ]
    );
    const trainProposal = proposeDayReflow(nightTrainDay);
    expect(trainProposal.changes.map((c) => [c.stopId, c.newStartTime, c.newEndTime])).toEqual([
      ['s2', '07:15', '08:15'],
    ]);
    expect(trainProposal.warnings).toEqual([]);

    const westboundFlightDay = makeDay(
      [
        makeStop('s1', 0, '16:00', '17:30'),
        makeStop('s2', 1, '16:30', '17:30'),
      ],
      [makeLeg('l1', 's1', 's2', 480, { mode: 'Flight' })]
    );
    const flightProposal = proposeDayReflow(westboundFlightDay);
    expect(flightProposal.changes).toEqual([]);
    expect(flightProposal.warnings).toEqual([]);
  });

  it('leaves untimed stops untouched while resolving chronology conflicts across them', () => {
    const day = makeDay(
      [
        makeStop('a', 0, '09:00', '11:00'),
        makeStop('b', 1, null, null),
        makeStop('c', 2, '10:30', '11:30'),
      ],
      [makeLeg('l1', 'a', 'b', 15), makeLeg('l2', 'b', 'c', 15)]
    );

    const proposal = proposeDayReflow(day);
    expect(proposal.changes.map((c) => [c.stopId, c.newStartTime, c.newEndTime])).toEqual([
      ['c', '11:00', '12:00'],
    ]);
    expect(proposal.warnings).toEqual([]);
    expect(analyzeDaySchedule(applyReflowToDay(day, proposal)).conflictCount).toBe(0);
  });

  it('uses prevDayCarryOver as the initial cursor floor on Day N+1', () => {
    const day1 = makeDay(
      [
        makeStop('d1s1', 0, '22:00', '22:30'),
        makeStop('d1s2', 1, null, null, { title: 'Venice' }),
      ],
      [
        makeLeg('d1l1', 'd1s1', 'd1s2', 525, {
          mode: 'Train',
          departureTime: '22:30',
          arrivalTime: '07:15',
        }),
      ],
      { id: 'd1', title: 'Day 1' }
    );
    const carryOver = computeDayCarryOver(day1)!;

    const day2 = makeDay(
      [
        makeStop('s1', 0, '07:00', '08:00'),
        makeStop('s2', 1, '08:15', '09:15'),
        makeStop('s3', 2, '11:00', '12:00'),
      ],
      [makeLeg('l1', 's1', 's2', 15), makeLeg('l2', 's2', 's3', 15)]
    );

    const proposal = proposeDayReflow(day2, { prevDayCarryOver: carryOver });
    expect(proposal.changes.map((c) => [c.stopId, c.newStartTime, c.newEndTime])).toEqual([
      ['s1', '07:15', '08:15'],
      ['s2', '08:30', '09:30'],
    ]);
    expect(proposal.warnings).toEqual([]);
    expect(analyzeDaySchedule(applyReflowToDay(day2, proposal), carryOver).conflictCount).toBe(0);

    // Fixed first stop colliding with carry-over emits hits-fixed-stop warning.
    const fixedDay2 = makeDay(
      [makeStop('f1', 0, '07:00', '08:00', { title: 'Early Tour', isTimeFixed: true })],
      []
    );
    const fixedProposal = proposeDayReflow(fixedDay2, { prevDayCarryOver: carryOver });
    expect(fixedProposal.changes).toEqual([]);
    expect(fixedProposal.warnings).toEqual([
      {
        kind: 'hits-fixed-stop',
        stopId: 'd1s2',
        stopTitle: 'Venice',
        targetTitle: 'Early Tour',
        targetTime: '07:00',
        shortfallMinutes: 15,
      },
    ]);
  });

  it('handles crosses-midnight (wrapped end, duration preserved) vs past-midnight (excluded + warned)', () => {
    const day = makeDay(
      [
        makeStop('f1', 0, '22:00', '23:30', { isTimeFixed: true }),
        makeStop('s2', 1, '23:00', '23:45', { title: 'Late Drinks' }), // pushed to 23:45-00:30 (crosses-midnight)
        makeStop('s3', 2, '23:50', '00:20', { title: 'Afterparty' }), // pushed to 24:45 >= 1440 (past-midnight)
      ],
      [makeLeg('l1', 'f1', 's2', 15), makeLeg('l2', 's2', 's3', 15)]
    );

    const proposal = proposeDayReflow(day);
    expect(proposal.changes).toEqual([
      {
        stopId: 's2',
        title: 'Late Drinks',
        rowVersion: 1,
        oldStartTime: '23:00',
        oldEndTime: '23:45',
        newStartTime: '23:45',
        newEndTime: '00:30',
        crossesMidnight: true,
      },
    ]);
    expect(proposal.warnings).toEqual([
      {
        kind: 'crosses-midnight',
        stopId: 's2',
        stopTitle: 'Late Drinks',
        endTime: '00:30',
      },
      {
        kind: 'past-midnight',
        stopId: 's3',
        stopTitle: 'Afterparty',
      },
    ]);
  });

  it('preserves overnight duration when shifting an existing overnight stop and stays silent when unchanged', () => {
    const unchangedOvernight = makeDay(
      [makeStop('s1', 0, '22:00', '01:00', { title: 'Club' })],
      []
    );
    expect(proposeDayReflow(unchangedOvernight)).toEqual({
      changes: [],
      fixedAnchors: [],
      warnings: [],
    });

    const pushedOvernight = makeDay(
      [
        makeStop('s1', 0, '21:00', '22:15'),
        makeStop('s2', 1, '22:00', '01:00', { title: 'Club' }), // 180 min -> 22:30-01:30
      ],
      [makeLeg('l1', 's1', 's2', 15)]
    );
    const proposal = proposeDayReflow(pushedOvernight);
    expect(proposal.changes).toEqual([
      {
        stopId: 's2',
        title: 'Club',
        rowVersion: 1,
        oldStartTime: '22:00',
        oldEndTime: '01:00',
        newStartTime: '22:30',
        newEndTime: '01:30',
        crossesMidnight: true,
      },
    ]);
    expect(proposal.warnings).toEqual([
      {
        kind: 'crosses-midnight',
        stopId: 's2',
        stopTitle: 'Club',
        endTime: '01:30',
      },
    ]);
  });

  it('handles anchorEdit from the time popover ("Save and adjust following") without mutating earlier stops', () => {
    const day = makeDay(
      [
        // Unrelated conflict before the anchor stop:
        makeStop('s0', 0, '08:00', '09:00'),
        makeStop('s1', 1, '09:05', '09:30'), // 15 min walk from 09:00 -> existing conflict
        // Anchor stop being edited in popover:
        makeStop('s2', 2, '10:00', '11:00', { title: 'Museum' }),
        makeStop('s3', 3, '11:15', '12:00', { title: 'Lunch' }),
        makeStop('f4', 4, '12:30', '13:30', { title: 'Tour', isTimeFixed: true }),
      ],
      [
        makeLeg('l0', 's0', 's1', 15),
        makeLeg('l1', 's1', 's2', 15),
        makeLeg('l2', 's2', 's3', 15),
        makeLeg('l3', 's3', 'f4', 15),
      ]
    );

    // Extending s2 by 15 min pushes s3 to 11:30-12:15 (still fits before f4 at 12:30 -> zero warnings).
    const cleanFollow = proposeDayReflow(day, {
      anchorEdit: { stopId: 's2', startTime: '10:00', endTime: '11:15' },
    });
    expect(cleanFollow.warnings).toEqual([]);
    expect(cleanFollow.changes.map((c) => [c.stopId, c.newStartTime, c.newEndTime])).toEqual([
      ['s3', '11:30', '12:15'],
    ]);
    // Must not touch s1 before s2 or include anchor s2 in changes.
    expect(cleanFollow.changes.some((c) => c.stopId === 's1' || c.stopId === 's2')).toBe(false);

    // Extending s2 by 30 min pushes s3 to 11:45-12:30 -> hits fixed f4 (12:30) by 15 min!
    const warningFollow = proposeDayReflow(day, {
      anchorEdit: { stopId: 's2', startTime: '10:00', endTime: '11:30' },
    });
    expect(warningFollow.changes.map((c) => [c.stopId, c.newStartTime, c.newEndTime])).toEqual([
      ['s3', '11:45', '12:30'],
    ]);
    expect(warningFollow.warnings).toEqual([
      {
        kind: 'hits-fixed-stop',
        stopId: 's3',
        stopTitle: 'Lunch',
        targetTitle: 'Tour',
        targetTime: '12:30',
        shortfallMinutes: 15,
      },
    ]);

    // Clearing anchor stop time produces no changes or warnings.
    expect(
      proposeDayReflow(day, {
        anchorEdit: { stopId: 's2', startTime: null, endTime: null },
      })
    ).toEqual({ changes: [], fixedAnchors: [], warnings: [] });
  });

  it('preserves null endTime on start-only stops and emits trailing missed-departure warnings', () => {
    const day = makeDay(
      [
        makeStop('s1', 0, '09:00', '10:00'),
        makeStop('s2', 1, '10:00', null, { title: 'Platform' }), // pushed to 10:20, endTime stays null
        makeStop('s3', 2, null, null, { title: 'Airport' }),
      ],
      [
        makeLeg('l1', 's1', 's2', 20),
        makeLeg('l2', 's2', 's3', 30, {
          mode: 'Train',
          departureTime: '10:15',
          arrivalTime: '10:45',
        }),
      ]
    );

    const proposal = proposeDayReflow(day);
    expect(proposal.changes).toEqual([
      {
        stopId: 's2',
        title: 'Platform',
        rowVersion: 1,
        oldStartTime: '10:00',
        oldEndTime: null,
        newStartTime: '10:20',
        newEndTime: null,
        crossesMidnight: false,
      },
    ]);
    expect(proposal.warnings).toEqual([
      {
        kind: 'missed-departure',
        stopId: 's2',
        stopTitle: 'Platform',
        targetTitle: 'Airport',
        targetTime: '10:15',
        shortfallMinutes: 5,
      },
    ]);
  });
});

describe('opening hours parsing, evaluation, and schedule integration', () => {
  it('parses valid opening hours windows, normalizes HH:mm, ignores malformed entries, and caps at 3', () => {
    expect(parseOpeningHours(null)).toEqual([]);
    expect(parseOpeningHours(undefined)).toEqual([]);
    expect(parseOpeningHours('not-json{')).toEqual([]);
    expect(parseOpeningHours(JSON.stringify({ openingHours: 'bad' }))).toEqual([]);

    const mixed = JSON.stringify({
      checkIn: '15:00',
      openingHours: [
        { from: '9:00', to: '12:30:00' },
        { from: '14:00', to: '14:00' }, // equal -> dropped
        { from: '', to: '18:00' }, // incomplete -> dropped
        { from: '25:00', to: '18:00' }, // invalid -> dropped
        { from: '13:30', to: '16:00' },
        { from: '18:00', to: '02:00' },
        { from: '03:00', to: '04:00' }, // 4th valid -> capped at 3
      ],
    });
    expect(parseOpeningHours(mixed)).toEqual([
      { from: '09:00', to: '12:30' },
      { from: '13:30', to: '16:00' },
      { from: '18:00', to: '02:00' },
    ]);
    expect(parseOpeningHours(mixed)).toHaveLength(MAX_OPENING_HOURS_WINDOWS);
  });

  it('evaluates single-window open, before-open, runs-past-close, and after-close states', () => {
    const meta = JSON.stringify({ openingHours: [{ from: '11:00', to: '18:00' }] });

    expect(
      evaluateStopOpeningHours({ startTime: '11:00', endTime: '12:30', metadataJson: meta })
    ).toBeNull();
    expect(
      evaluateStopOpeningHours({ startTime: '17:00', endTime: '18:00', metadataJson: meta })
    ).toBeNull();
    expect(
      evaluateStopOpeningHours({ startTime: '09:30', endTime: '10:30', metadataJson: meta })
    ).toEqual({ kind: 'before-open', nextOpenTime: '11:00' });
    expect(
      evaluateStopOpeningHours({ startTime: '17:30', endTime: '18:30', metadataJson: meta })
    ).toEqual({ kind: 'runs-past-close', closeTime: '18:00' });
    expect(
      evaluateStopOpeningHours({ startTime: '18:30', endTime: '19:30', metadataJson: meta })
    ).toEqual({ kind: 'after-close', lastCloseTime: '18:00' });
    expect(
      evaluateStopOpeningHours({ startTime: '18:00', endTime: null, metadataJson: meta })
    ).toEqual({ kind: 'after-close', lastCloseTime: '18:00' });
  });

  it('evaluates split lunch+dinner windows including midday break', () => {
    const meta = JSON.stringify({
      openingHours: [
        { from: '11:30', to: '14:30' },
        { from: '17:30', to: '22:00' },
      ],
    });

    expect(
      evaluateStopOpeningHours({ startTime: '10:00', endTime: '11:00', metadataJson: meta })
    ).toEqual({ kind: 'before-open', nextOpenTime: '11:30' });
    expect(
      evaluateStopOpeningHours({ startTime: '12:00', endTime: '13:30', metadataJson: meta })
    ).toBeNull();
    expect(
      evaluateStopOpeningHours({ startTime: '15:00', endTime: '16:00', metadataJson: meta })
    ).toEqual({ kind: 'midday-break', nextOpenTime: '17:30' });
    expect(
      evaluateStopOpeningHours({ startTime: '19:00', endTime: '21:00', metadataJson: meta })
    ).toBeNull();
    expect(
      evaluateStopOpeningHours({ startTime: '21:00', endTime: '22:30', metadataJson: meta })
    ).toEqual({ kind: 'runs-past-close', closeTime: '22:00' });
    expect(
      evaluateStopOpeningHours({ startTime: '22:15', endTime: '23:00', metadataJson: meta })
    ).toEqual({ kind: 'after-close', lastCloseTime: '22:00' });
  });

  it('handles overnight opening windows (18:00–02:00) for both evening and early-morning visits', () => {
    const meta = JSON.stringify({ openingHours: [{ from: '18:00', to: '02:00' }] });

    expect(
      evaluateStopOpeningHours({ startTime: '23:00', endTime: '01:00', metadataJson: meta })
    ).toBeNull();
    expect(
      evaluateStopOpeningHours({ startTime: '00:30', endTime: '01:30', metadataJson: meta })
    ).toBeNull();
    expect(
      evaluateStopOpeningHours({ startTime: '23:00', endTime: '02:30', metadataJson: meta })
    ).toEqual({ kind: 'runs-past-close', closeTime: '02:00' });
    expect(
      evaluateStopOpeningHours({ startTime: '01:30', endTime: '02:30', metadataJson: meta })
    ).toEqual({ kind: 'runs-past-close', closeTime: '02:00' });
    expect(
      evaluateStopOpeningHours({ startTime: '15:00', endTime: '16:00', metadataJson: meta })
    ).toEqual({ kind: 'before-open', nextOpenTime: '18:00' });
  });

  it('ignores untimed stops and malformed metadata, and honors overrideTimes', () => {
    const meta = JSON.stringify({ openingHours: [{ from: '10:00', to: '18:00' }] });
    expect(
      evaluateStopOpeningHours({ startTime: null, endTime: null, metadataJson: meta })
    ).toBeNull();
    expect(
      evaluateStopOpeningHours({ startTime: '09:00', endTime: '10:00', metadataJson: '{bad' })
    ).toBeNull();
    expect(
      evaluateStopOpeningHours(
        { startTime: '11:00', endTime: '12:00', metadataJson: meta },
        { startTime: '09:00', endTime: null }
      )
    ).toEqual({ kind: 'before-open', nextOpenTime: '10:00' });
  });

  it('keeps stopOpeningWarnings separate from travel conflictCount in analyzeDaySchedule', () => {
    const museumMeta = JSON.stringify({ openingHours: [{ from: '10:00', to: '18:00' }] });
    const day = makeDay(
      [
        makeStop('s1', 0, '09:00', '10:30', { title: 'Museum', metadataJson: museumMeta }),
        makeStop('s2', 1, '11:00', '12:00', { title: 'Park' }),
      ],
      [makeLeg('l1', 's1', 's2', 15)]
    );

    const analysis = analyzeDaySchedule(day);
    expect(analysis.conflictCount).toBe(0);
    expect(analysis.stopOpeningWarnings).toEqual({
      s1: { kind: 'before-open', nextOpenTime: '10:00' },
    });
  });

  it('emits outside-opening-hours warnings in proposeDayReflow without delaying proposed times', () => {
    const cafeMeta = JSON.stringify({ openingHours: [{ from: '09:00', to: '18:00' }] });
    const museumMeta = JSON.stringify({ openingHours: [{ from: '10:00', to: '17:00' }] });

    const day = makeDay(
      [
        makeStop('s1', 0, '16:30', '17:15', { title: 'Museum', metadataJson: museumMeta }),
        makeStop('s2', 1, '17:10', '18:00', { title: 'Café Tomaselli', metadataJson: cafeMeta }),
      ],
      [makeLeg('l1', 's1', 's2', 15)]
    );

    // Full-day reflow: s2 shifts to 17:30–18:20 (does NOT wait or alter duration), warns runs-past-close 18:00
    const fullProposal = proposeDayReflow(day);
    expect(fullProposal.changes.map((c) => [c.stopId, c.newStartTime, c.newEndTime])).toEqual([
      ['s2', '17:30', '18:20'],
    ]);
    expect(fullProposal.warnings).toEqual([
      {
        kind: 'outside-opening-hours',
        stopId: 's2',
        stopTitle: 'Café Tomaselli',
        warning: { kind: 'runs-past-close', closeTime: '18:00' },
      },
    ]);

    // Anchor edit: editing s1 to 09:00–10:00 (before museum opens at 10:00) and s2 shifts
    const earlyDay = makeDay(
      [
        makeStop('s1', 0, '10:00', '11:00', { title: 'Museum', metadataJson: museumMeta }),
        makeStop('s2', 1, '09:30', '10:30', { title: 'Café Tomaselli', metadataJson: cafeMeta }),
      ],
      [makeLeg('l1', 's1', 's2', 15)]
    );
    const anchorProposal = proposeDayReflow(earlyDay, {
      anchorEdit: { stopId: 's1', startTime: '09:00', endTime: '10:00' },
    });
    expect(anchorProposal.changes.map((c) => [c.stopId, c.newStartTime, c.newEndTime])).toEqual([
      ['s2', '10:15', '11:15'],
    ]);
    expect(anchorProposal.warnings).toEqual([
      {
        kind: 'outside-opening-hours',
        stopId: 's1',
        stopTitle: 'Museum',
        warning: { kind: 'before-open', nextOpenTime: '10:00' },
      },
    ]);
  });
});
