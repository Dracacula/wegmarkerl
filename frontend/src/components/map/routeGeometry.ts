import type { TravelLegDto, TripStopDto } from '@/lib/types';

type Coords = [number, number][];

const parsedRoutes = new WeakMap<TravelLegDto, unknown>();

function parseJson(text: string | null): unknown {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** A long drive has thousands of points. A changed leg is always a new object, so each is read once. */
function parseRoute(leg: TravelLegDto): unknown {
  if (!parsedRoutes.has(leg)) parsedRoutes.set(leg, parseJson(leg.routeGeoJson));
  return parsedRoutes.get(leg);
}

function isGoogleFeature(parsed: unknown): boolean {
  const p = parsed as { type?: unknown; properties?: { provider?: unknown } } | null;
  return p?.type === 'Feature' && p.properties?.provider === 'google';
}

/** The server tags routes Google calculated; older untagged routes are not Google's. */
export function isGoogleRouted(leg: TravelLegDto): boolean {
  return isGoogleFeature(parseRoute(leg));
}

function routeCoords(parsed: unknown): Coords | null {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const p = parsed as any;
  if (p?.type === 'LineString' && Array.isArray(p.coordinates)) return p.coordinates;
  if (p?.type === 'Feature' && p.geometry?.type === 'LineString') return p.geometry.coordinates;
  if (p?.type === 'FeatureCollection' && p.features?.[0]?.geometry?.type === 'LineString') {
    return p.features[0].geometry.coordinates;
  }
  return null;
}

/**
 * Line to draw for a leg. Google's terms forbid its routes on a non-Google map, so those
 * legs fall back to a straight stop-to-stop line there.
 */
export function legLine(
  leg: TravelLegDto,
  stopsById: Map<string, TripStopDto>,
  isGoogleMap: boolean
): Coords | null {
  const parsed = parseRoute(leg);
  if (isGoogleMap || !isGoogleFeature(parsed)) {
    const coords = routeCoords(parsed);
    if (coords) return coords;
  }
  const from = stopsById.get(leg.fromStopId);
  const to = stopsById.get(leg.toStopId);
  if (from?.longitude != null && from?.latitude != null && to?.longitude != null && to?.latitude != null) {
    // Wrap longitudes across the antimeridian so trans-Pacific legs draw the short way round.
    let toLng = to.longitude;
    const deltaLng = toLng - from.longitude;
    if (deltaLng > 180) toLng -= 360;
    else if (deltaLng < -180) toLng += 360;
    return [
      [from.longitude, from.latitude],
      [toLng, to.latitude],
    ];
  }
  return null;
}

/**
 * When an editor opens a day on a non-Google map, legs Google routed are recalculated with the
 * current router. Hand-entered legs are never recalculated, so they don't count.
 */
export function shouldRerouteGoogleLegs(
  day: { legs: TravelLegDto[] } | undefined,
  isGoogleMap: boolean,
  readOnly: boolean
): boolean {
  if (!day || isGoogleMap || readOnly) return false;
  return day.legs.some((l) => !l.isManualOverride && isGoogleRouted(l));
}
