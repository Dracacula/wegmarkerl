import { computeDayCarryOver } from '@/lib/schedule';
import type { TripDayDto, TripStopDto } from '@/lib/types';
import type { TripView } from '@/components/layout/TripLayout';

export type SharedSection = 'itinerary' | 'journal';

export function parseSharedViewParam(raw: string | null, includeTickets: boolean): TripView {
  if (raw === 'map' || raw === 'notes' || raw === 'itinerary') return raw;
  if (raw === 'tickets' && includeTickets) return 'tickets';
  return 'itinerary';
}

export function resolveSharedSection(
  raw: string | null,
  journalOnly: boolean,
  hasJournal: boolean
): SharedSection {
  if (journalOnly) return 'journal';
  return hasJournal && raw === 'journal' ? 'journal' : 'itinerary';
}

export function withViewParam(prev: URLSearchParams, key: 'view' | 'section', value: string) {
  const next = new URLSearchParams(prev);
  if (value === 'itinerary') next.delete(key);
  else next.set(key, value);
  return next;
}

export function findStop(days: TripDayDto[], stopId: string): TripStopDto | null {
  for (const day of days) {
    const found = day.stops.find((s) => s.id === stopId);
    if (found) return found;
  }
  return null;
}

export function carryOverInto(orderedDays: TripDayDto[], dayId: string) {
  const idx = orderedDays.findIndex((d) => d.id === dayId);
  if (idx <= 0) return null;
  return computeDayCarryOver(orderedDays[idx - 1]);
}
