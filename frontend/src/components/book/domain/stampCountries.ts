import type { JournalTripDto } from '@/lib/types';
import type { StampElement } from './chapterDocument';

type TripCountry = JournalTripDto['countries'][number];

/** The countries a stamp draws: its own, or for a code-less stamp the trip's first two (never on a share link). */
export function stampCountriesOf(element: StampElement, trip: JournalTripDto, shared: boolean): TripCountry[] {
  if (element.countryCode) {
    const code = element.countryCode.toUpperCase();
    return trip.countries.filter((c) => c.code.toUpperCase() === code);
  }
  return shared ? [] : trip.countries.slice(0, 2);
}

/** A stamp is locked while everything it draws is still under foil; its ink colour then has nothing to colour. */
export function isStampLocked(element: StampElement, trip: JournalTripDto, shared = false): boolean {
  const countries = stampCountriesOf(element, trip, shared);
  return countries.length > 0 && countries.every((c) => c.state === 'UnderFoil');
}
