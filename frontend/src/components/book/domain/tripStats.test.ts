import { describe, expect, it } from 'vitest';
import type { JournalTripDto } from '@/lib/types';
import { computeTripStats } from './tripStats';

function trip(over: Partial<JournalTripDto>): JournalTripDto {
  return { tripId: 't', title: 'T', startDate: null, endDate: null, countries: [], stops: [], days: [], ...over } as unknown as JournalTripDto;
}

describe('computeTripStats', () => {
  it('prefers the routed distance from the server', () => {
    const stats = computeTripStats(trip({ totalDistanceMeters: 12345.6 }));
    expect(stats.distanceMeters).toBe(12346);
  });

  it('falls back to straight lines between located stops, skipping unlocated ones', () => {
    const stats = computeTripStats(
      trip({
        stops: [
          { title: 'a', latitude: 0, longitude: 0 },
          { title: 'x', latitude: null, longitude: null },
          { title: 'b', latitude: 0, longitude: 1 },
        ] as JournalTripDto['stops'],
      })
    );
    expect(stats.distanceMeters).toBeGreaterThan(110_000);
    expect(stats.distanceMeters).toBeLessThan(112_500);
    expect(stats.stopsCount).toBe(3);
  });

  it('counts days from the trip dates when the trip lists none, and never reports fewer than one', () => {
    expect(computeTripStats(trip({ startDate: '2026-05-01', endDate: '2026-05-04' })).daysCount).toBe(4);
    expect(computeTripStats(trip({})).daysCount).toBe(1);
  });
});
