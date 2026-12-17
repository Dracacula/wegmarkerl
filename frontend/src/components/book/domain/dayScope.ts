import type { JournalDayDto, JournalImageDto, JournalStopDto, JournalTripDto } from '@/lib/types';

export type ElementScope = 'all' | 'day';

function daysOf(trip: JournalTripDto): readonly JournalDayDto[] {
  return trip.days ?? [];
}

export function findDay(
  trip: JournalTripDto,
  dayId: string | null | undefined,
  dayNumber?: number | null
): JournalDayDto | undefined {
  const days = daysOf(trip);
  return (
    (dayId ? days.find((d) => d.dayId === dayId) : undefined) ??
    (dayNumber != null ? days.find((d) => d.dayNumber === dayNumber) : undefined)
  );
}

/** A day page also owns the Outbound day (on the first regular day) and the Return day (on the last). */
function effectiveDayIds(
  trip: JournalTripDto,
  dayId: string | null | undefined,
  dayNumber?: number | null
): Set<string> {
  const ids = new Set<string>();
  const resolved = findDay(trip, dayId, dayNumber);
  if (!resolved) {
    if (dayId) ids.add(dayId);
    return ids;
  }
  ids.add(resolved.dayId);

  const days = daysOf(trip);
  const regular = days.filter((d) => d.kind === 'Day');
  if (regular.length > 0 && resolved.kind === 'Day') {
    if (resolved.dayId === regular[0].dayId) {
      for (const d of days) if (d.kind === 'Outbound') ids.add(d.dayId);
    }
    if (resolved.dayId === regular[regular.length - 1].dayId) {
      for (const d of days) if (d.kind === 'Return') ids.add(d.dayId);
    }
  }
  return ids;
}

export function stopsForScope(
  trip: JournalTripDto,
  scope: ElementScope,
  dayId: string | null | undefined,
  dayNumber?: number | null
): JournalStopDto[] {
  if (scope === 'all') return [...trip.stops];
  const ids = effectiveDayIds(trip, dayId, dayNumber);
  if (ids.size === 0 && dayNumber == null) return [];
  return trip.stops.filter((stop) => {
    if (stop.dayId && ids.has(stop.dayId)) return true;
    return !stop.dayId && dayNumber != null && stop.dayNumber === dayNumber;
  });
}

export function imagesForScope(
  trip: JournalTripDto,
  scope: ElementScope,
  dayId: string | null | undefined,
  dayNumber?: number | null
): JournalImageDto[] {
  if (scope === 'all') return [...trip.images];
  const ids = effectiveDayIds(trip, dayId, dayNumber);
  if (ids.size === 0) return [];
  return trip.images.filter(
    (img) =>
      (img.dayId != null && ids.has(img.dayId)) ||
      (img.ownerType === 'Day' && img.ownerId != null && ids.has(img.ownerId))
  );
}

/** The trip as one day's map should draw it: that day's route and stops; countries narrow to the day's own when it has stops. */
export function tripForDay(trip: JournalTripDto, dayId: string | null | undefined): JournalTripDto {
  if (!dayId) return trip;
  const stops = stopsForScope(trip, 'day', dayId);
  const codes = new Set(
    stops.map((s) => s.countryCode?.trim().toUpperCase()).filter((c): c is string => !!c)
  );
  const countries = trip.countries.filter((c) => codes.has(c.code.trim().toUpperCase()));
  return { ...trip, stops, countries: countries.length > 0 ? countries : trip.countries };
}
