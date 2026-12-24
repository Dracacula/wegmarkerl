import { describe, expect, it } from 'vitest';
import type { JournalTripDto } from '@/lib/types';
import type { StampElement } from './chapterDocument';
import { isStampLocked, stampCountriesOf } from './stampCountries';

const trip = {
  tripId: 't',
  countries: [
    { code: 'JP', state: 'UnderFoil' },
    { code: 'it', state: 'UnderFoil' },
    { code: 'NO', state: 'Scratched' },
  ],
} as unknown as JournalTripDto;
const stamp = (countryCode: string | null) => ({ id: 's', type: 'stamp', countryCode, x: 0, y: 0, w: 10, h: 10, rotation: 0, zIndex: 1 }) as StampElement;

describe('isStampLocked', () => {
  it('a stamp of a country still under foil is locked, whatever the case of its code', () => {
    expect(isStampLocked(stamp('JP'), trip)).toBe(true);
    expect(isStampLocked(stamp('IT'), trip)).toBe(true);
  });

  it('a scratched country is not locked', () => {
    expect(isStampLocked(stamp('NO'), trip)).toBe(false);
  });

  it('a country the trip does not list draws as ink, so it is not locked', () => {
    expect(isStampLocked(stamp('FR'), trip)).toBe(false);
  });

  it('a code-less stamp resolves to the first two trip countries and is locked only when both are under foil', () => {
    expect(isStampLocked(stamp(null), trip)).toBe(true);
    const mixed = { ...trip, countries: [trip.countries[0], trip.countries[2]] } as JournalTripDto;
    expect(isStampLocked(stamp(null), mixed)).toBe(false);
  });

  it('a code-less stamp on a share link draws nothing and is not locked', () => {
    expect(stampCountriesOf(stamp(null), trip, true)).toEqual([]);
    expect(isStampLocked(stamp(null), trip, true)).toBe(false);
  });
});
