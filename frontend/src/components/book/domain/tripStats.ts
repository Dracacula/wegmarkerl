import type { JournalTripDto } from '@/lib/types';

export interface TripStats {
  distanceMeters: number;
  stopsCount: number;
  daysCount: number;
  countriesCount: number;
}

const EARTH_RADIUS_M = 6371000;
const MS_PER_DAY = 86400000;

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** Distance prefers the server's routed total and falls back to the straight lines between located stops. */
export function computeTripStats(trip: JournalTripDto): TripStats {
  let distanceMeters =
    typeof trip.totalDistanceMeters === 'number' && Number.isFinite(trip.totalDistanceMeters) && trip.totalDistanceMeters > 0
      ? trip.totalDistanceMeters
      : 0;

  if (distanceMeters === 0 && trip.stops.length > 1) {
    const located = trip.stops.filter((s) => typeof s.latitude === 'number' && typeof s.longitude === 'number');
    for (let i = 0; i < located.length - 1; i++) {
      distanceMeters += haversineMeters(
        located[i].latitude!,
        located[i].longitude!,
        located[i + 1].latitude!,
        located[i + 1].longitude!
      );
    }
  }

  let daysCount = trip.days?.length ?? 0;
  if (daysCount === 0 && trip.startDate && trip.endDate) {
    const start = Date.parse(`${trip.startDate}T00:00:00Z`);
    const end = Date.parse(`${trip.endDate}T00:00:00Z`);
    if (Number.isFinite(start) && Number.isFinite(end) && end >= start) {
      daysCount = Math.round((end - start) / MS_PER_DAY) + 1;
    }
  }

  return {
    distanceMeters: Math.round(distanceMeters),
    stopsCount: trip.stops.length,
    daysCount: Math.max(1, daysCount),
    countriesCount: trip.countries.length,
  };
}
