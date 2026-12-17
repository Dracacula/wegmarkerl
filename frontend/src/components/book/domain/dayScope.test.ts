import { describe, expect, it } from 'vitest';
import type { JournalDayDto, JournalTripDto } from '@/lib/types';
import { findDay, imagesForScope, stopsForScope, tripForDay } from './dayScope';

function day(dayId: string, dayNumber: number, kind: JournalDayDto['kind']): JournalDayDto {
  return { dayId, dayNumber, kind, date: '2026-05-01', title: dayId, isUpcoming: false };
}

const trip = {
  tripId: 't',
  days: [day('out', 0, 'Outbound'), day('d1', 1, 'Day'), day('d2', 2, 'Day'), day('ret', 3, 'Return')],
  stops: [
    { stopId: 'a', dayId: 'out', title: 'Station' },
    { stopId: 'b', dayId: 'd1', title: 'Old town' },
    { stopId: 'c', dayId: 'd2', title: 'Harbour' },
    { stopId: 'd', dayId: 'ret', title: 'Airport' },
  ],
  images: [
    { id: 'i1', label: '', dayId: 'd1' },
    { id: 'i2', label: '', ownerType: 'Day', ownerId: 'd2' },
    { id: 'i3', label: '' },
  ],
} as unknown as JournalTripDto;

const titles = (stops: { title: string }[]) => stops.map((s) => s.title);

describe('day scope', () => {
  it('folds the outbound day into the first regular day and the return day into the last', () => {
    expect(titles(stopsForScope(trip, 'day', 'd1'))).toEqual(['Station', 'Old town']);
    expect(titles(stopsForScope(trip, 'day', 'd2'))).toEqual(['Harbour', 'Airport']);
  });

  it('returns every stop and image for scope all', () => {
    expect(stopsForScope(trip, 'all', null)).toHaveLength(4);
    expect(imagesForScope(trip, 'all', null)).toHaveLength(3);
  });

  it('matches images by day id or by day ownership, never unscoped ones', () => {
    expect(imagesForScope(trip, 'day', 'd1').map((i) => i.id)).toEqual(['i1']);
    expect(imagesForScope(trip, 'day', 'd2').map((i) => i.id)).toEqual(['i2']);
  });

  it('yields nothing for a day the trip does not have', () => {
    expect(stopsForScope(trip, 'day', 'gone')).toEqual([]);
    expect(imagesForScope(trip, 'day', null)).toEqual([]);
    expect(findDay(trip, 'gone')).toBeUndefined();
  });

  it('copes with a trip that has no days and matches stops by their own day id only', () => {
    const bare = { ...trip, days: null } as unknown as JournalTripDto;
    expect(titles(stopsForScope(bare, 'day', 'd1'))).toEqual(['Old town']);
  });

  it('scopes a day map to the stops and countries of that day only', () => {
    const multi = {
      ...trip,
      countries: [
        { code: 'PT', state: 'Revealed', isFirstVisit: true },
        { code: 'ES', state: 'Revealed', isFirstVisit: true },
      ],
      stops: [
        { stopId: 'x', dayId: 'd1', title: 'Porto', countryCode: 'pt' },
        { stopId: 'y', dayId: 'd2', title: 'Vigo', countryCode: 'ES' },
      ],
    } as unknown as JournalTripDto;
    const scoped = tripForDay(multi, 'd2');
    expect(titles(scoped.stops)).toEqual(['Vigo']);
    expect(scoped.countries.map((c) => c.code)).toEqual(['ES']);
    expect(tripForDay(multi, null)).toBe(multi);
  });

  it('keeps the trip countries for framing when the day has no stops', () => {
    const quiet = {
      ...trip,
      days: [...(trip.days ?? []), day('quiet', 9, 'Transit')],
      countries: [{ code: 'PT', state: 'Revealed', isFirstVisit: true }],
    } as unknown as JournalTripDto;
    const scoped = tripForDay(quiet, 'quiet');
    expect(scoped.stops).toEqual([]);
    expect(scoped.countries.map((c) => c.code)).toEqual(['PT']);
  });
});
