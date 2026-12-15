import type { BBox, CountryGeometry, CountryPolygon, LngLat } from './countriesData';

const DEG_TO_RAD = Math.PI / 180;
const WORLD_TILE_SIZE = 512;
const MIN_FITTED_ZOOM = 1.2;
const MAX_FITTED_ZOOM = 10;
const MIN_SCRATCH_ZOOM = 1.5;
const SCRATCH_ZOOM_OFFSET = 1.2;
const MIN_ANGULAR_RADIUS_DEG = 0.01;
const MAX_ANGULAR_RADIUS_DEG = 15;

export interface PointProjector {
  project(lngLat: LngLat): { x: number; y: number };
}

function toUnitVector(lng: number, lat: number): [number, number, number] {
  const latRad = lat * DEG_TO_RAD;
  const lngRad = lng * DEG_TO_RAD;
  const cosLat = Math.cos(latRad);
  return [cosLat * Math.cos(lngRad), cosLat * Math.sin(lngRad), Math.sin(latRad)];
}

/**
 * Computes the perspective horizon cosine threshold `cos(theta) = 1 / (1 + d / R)`
 * for MapLibre's vertical-perspective globe camera at pitch = 0.
 * Points with `dot(point, center) < horizonCos` lie behind the visible globe limb
 * and would fold back onto the front disk if projected directly.
 */
export function globeHorizonCos(
  zoom: number,
  centerLat = 0,
  viewportHeight = 720,
  cameraToCenterDistance?: number
): number {
  const safeZoom = Number.isFinite(zoom) ? Math.max(0, zoom) : 1.8;
  const safeHeight =
    Number.isFinite(viewportHeight) && viewportHeight > 0
      ? viewportHeight
      : 720;
  const clampedLat = Number.isFinite(centerLat)
    ? Math.max(-85, Math.min(85, centerLat))
    : 0;
  const cosLat = Math.max(0.087, Math.cos(clampedLat * DEG_TO_RAD));
  const worldSize = WORLD_TILE_SIZE * Math.pow(2, safeZoom);
  const globeRadius = worldSize / (2 * Math.PI) / cosLat;
  // MapLibre default vertical FOV is 2 * atan(3/4) (~36.87 deg), so
  // cameraToCenterDistance = 0.5 * height / tan(fov / 2) = 1.5 * height.
  const camDist =
    cameraToCenterDistance !== undefined &&
    Number.isFinite(cameraToCenterDistance) &&
    cameraToCenterDistance > 0
      ? cameraToCenterDistance
      : 1.5 * safeHeight;
  const cosHorizon = 1 / (1 + camDist / globeRadius);
  return Math.max(0, Math.min(0.9995, cosHorizon));
}

/**
 * Checks whether a geographic coordinate sits on the visible front hemisphere
 * (or front perspective cap when marginCos = globeHorizonCos(...)) relative to
 * the globe center. MapLibre globe projection still projects occluded
 * coordinates into viewport space, so callers must cull first.
 */
export function isPointOnFrontHemisphere(
  lng: number,
  lat: number,
  centerLng: number,
  centerLat: number,
  marginCos = -0.02
): boolean {
  if (
    !Number.isFinite(lng) ||
    !Number.isFinite(lat) ||
    !Number.isFinite(centerLng) ||
    !Number.isFinite(centerLat) ||
    !Number.isFinite(marginCos)
  ) {
    return false;
  }
  const [px, py, pz] = toUnitVector(lng, lat);
  const [cx, cy, cz] = toUnitVector(centerLng, centerLat);
  const dot = px * cx + py * cy + pz * cz;
  return dot >= marginCos;
}

function isLngInRange(lng: number, west: number, east: number): boolean {
  if (lng >= west && lng <= east) return true;
  if (lng + 360 >= west && lng + 360 <= east) return true;
  if (lng - 360 >= west && lng - 360 <= east) return true;
  return false;
}

/**
 * Coarse front-hemisphere / perspective-cap check for a bounding box (supports east > 180).
 * Also returns true when the globe center lies inside the box so large
 * countries remain visible when zoomed deeply inside them.
 */
export function isBBoxPotentiallyVisible(
  bbox: BBox,
  centerLng: number,
  centerLat: number,
  horizonCos = -0.02
): boolean {
  const [west, south, east, north] = bbox;
  if (
    centerLat >= south &&
    centerLat <= north &&
    isLngInRange(centerLng, west, east)
  ) {
    return true;
  }

  const midLng = (west + east) / 2;
  const midLat = (south + north) / 2;
  // Keep a 0.15 cosine safety band so curved edges straddling the horizon are not dropped early.
  const margin = Math.max(-0.15, horizonCos - 0.15);

  if (
    isPointOnFrontHemisphere(midLng, midLat, centerLng, centerLat, margin) ||
    isPointOnFrontHemisphere(west, south, centerLng, centerLat, margin) ||
    isPointOnFrontHemisphere(west, north, centerLng, centerLat, margin) ||
    isPointOnFrontHemisphere(east, south, centerLng, centerLat, margin) ||
    isPointOnFrontHemisphere(east, north, centerLng, centerLat, margin)
  ) {
    return true;
  }

  // Wide countries can wrap across the horizon while their corners sit behind it.
  if (east - west > 45 || north - south > 30) {
    return (
      isPointOnFrontHemisphere(midLng, south, centerLng, centerLat, margin) ||
      isPointOnFrontHemisphere(midLng, north, centerLng, centerLat, margin) ||
      isPointOnFrontHemisphere(west, midLat, centerLng, centerLat, margin) ||
      isPointOnFrontHemisphere(east, midLat, centerLng, centerLat, margin)
    );
  }

  return false;
}

/**
 * Converts a mainland bounding box into MapLibre fitBounds tuples, preserving
 * east > 180 for antimeridian-crossing countries (e.g. RU, FJ).
 */
export function fitBoundsForMainland(
  mainlandBbox: BBox
): [[number, number], [number, number]] {
  const [west, south, east, north] = mainlandBbox;
  return [
    [west, south],
    [east, north],
  ];
}

function mercatorY(lat: number): number {
  const clamped = Math.max(-85, Math.min(85, lat));
  const rad = clamped * DEG_TO_RAD;
  return (1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2;
}

/**
 * Estimates the MapLibre zoom level (512 * 2^z world pixels) that fits a
 * country's mainlandBbox inside the viewport with symmetric padding.
 */
export function estimateFittedZoom(
  mainlandBbox: BBox,
  viewportWidth: number,
  viewportHeight: number,
  paddingPx = 80
): number {
  const [west, south, east, north] = mainlandBbox;
  const availWidth = Math.max(32, viewportWidth - 2 * paddingPx);
  const availHeight = Math.max(32, viewportHeight - 2 * paddingPx);

  const lngSpan = Math.max(0.01, Math.abs(east - west));
  const lngFrac = lngSpan / 360;
  const latFrac = Math.max(0.00003, Math.abs(mercatorY(north) - mercatorY(south)));

  const zoomX = Math.log2(availWidth / (WORLD_TILE_SIZE * lngFrac));
  const zoomY = Math.log2(availHeight / (WORLD_TILE_SIZE * latFrac));
  const zoom = Math.min(zoomX, zoomY);

  if (!Number.isFinite(zoom)) {
    return MIN_FITTED_ZOOM;
  }
  return Math.max(MIN_FITTED_ZOOM, Math.min(MAX_FITTED_ZOOM, zoom));
}

export function usableScratchZoom(fittedZoom: number): number {
  return Math.max(MIN_SCRATCH_ZOOM, fittedZoom - SCRATCH_ZOOM_OFFSET);
}

/**
 * Deterministic passport stamp rotation angle in [-4.5, 4.5] degrees derived
 * from an ISO country code. Avoids 0 deg so stamps always read as hand-stamped.
 */
export function countryStampAngle(code: string): number {
  const normalized = code.trim().toUpperCase();
  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i++) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const unsigned = hash >>> 0;
  const sign = (unsigned & 1) === 0 ? 1 : -1;
  // 34 steps from 1.2 to 4.5 in 0.1 degree increments.
  const magnitude = 1.2 + ((unsigned >>> 1) % 34) * 0.1;
  return Math.round(sign * magnitude * 10) / 10;
}

const displayNamesCache = new Map<string, Intl.DisplayNames | null>();

function getRegionDisplayNames(locale: string): Intl.DisplayNames | null {
  const key = locale || 'en';
  if (displayNamesCache.has(key)) {
    return displayNamesCache.get(key) ?? null;
  }
  try {
    const instance = new Intl.DisplayNames([key], { type: 'region' });
    displayNamesCache.set(key, instance);
    return instance;
  } catch {
    displayNamesCache.set(key, null);
    return null;
  }
}

export function getCountryName(code: string, locale: string): string {
  const trimmed = code.trim();
  if (!trimmed) return '';
  const upper = trimmed.toUpperCase();
  const displayNames = getRegionDisplayNames(locale);
  if (!displayNames) return trimmed;
  try {
    return displayNames.of(upper) || trimmed;
  } catch {
    return trimmed;
  }
}

interface ParsedDate {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  utcDate: Date;
}

function parseIsoDate(value: string | null): ParsedDate | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const utcDate = new Date(Date.UTC(year, month - 1, day));
  if (
    utcDate.getUTCFullYear() !== year ||
    utcDate.getUTCMonth() !== month - 1 ||
    utcDate.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day, utcDate };
}

const monthFormatterCache = new Map<string, Intl.DateTimeFormat>();

function formatShortMonth(date: Date, locale: string): string {
  const key = locale || 'en';
  let formatter = monthFormatterCache.get(key);
  if (!formatter) {
    try {
      formatter = new Intl.DateTimeFormat(key, {
        month: 'short',
        timeZone: 'UTC',
      });
    } catch {
      formatter = new Intl.DateTimeFormat('en', {
        month: 'short',
        timeZone: 'UTC',
      });
    }
    monthFormatterCache.set(key, formatter);
  }
  return formatter.format(date);
}

/**
 * Formats a compact visit date range for passport stamps and journal headers
 * (e.g. "1 - 4 May 2026" in EN, "1. - 4. Mai 2026" in DE).
 */
export function formatVisitDateRange(
  startDate: string | null,
  endDate: string | null,
  locale: string
): string {
  let start = parseIsoDate(startDate);
  let end = parseIsoDate(endDate);

  if (!start && !end) return '';
  if (!start) start = end;
  if (!end) end = start;
  if (!start || !end) return '';

  if (start.utcDate.getTime() > end.utcDate.getTime()) {
    const tmp = start;
    start = end;
    end = tmp;
  }

  const isGerman = locale.toLowerCase().startsWith('de');
  const formatDay = (day: number): string => (isGerman ? `${day}.` : `${day}`);
  const startMonth = formatShortMonth(start.utcDate, locale);

  if (
    start.year === end.year &&
    start.month === end.month &&
    start.day === end.day
  ) {
    return `${formatDay(start.day)} ${startMonth} ${start.year}`;
  }

  if (start.year === end.year && start.month === end.month) {
    return `${formatDay(start.day)} - ${formatDay(end.day)} ${startMonth} ${start.year}`;
  }

  const endMonth = formatShortMonth(end.utcDate, locale);
  if (start.year === end.year) {
    return `${formatDay(start.day)} ${startMonth} - ${formatDay(end.day)} ${endMonth} ${start.year}`;
  }

  return `${formatDay(start.day)} ${startMonth} ${start.year} - ${formatDay(end.day)} ${endMonth} ${end.year}`;
}

/**
 * Converts a screen-pixel coin radius into an angular degree radius at (lng, lat)
 * so stored strokes stay geographically locked across zoom levels.
 */
export function angularRadiusForScreenPx(
  map: PointProjector,
  lng: number,
  lat: number,
  screenRadiusPx: number
): number {
  if (!Number.isFinite(screenRadiusPx) || screenRadiusPx <= 0) {
    return MIN_ANGULAR_RADIUS_DEG;
  }
  const clampedLat = Math.max(-85, Math.min(85, lat));
  const deltaLat = clampedLat > 84.5 ? -0.1 : 0.1;
  const p0 = map.project([lng, clampedLat]);
  const p1 = map.project([lng, clampedLat + deltaLat]);
  const pxDist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
  const pxPerDeg = pxDist / Math.abs(deltaLat);

  if (!Number.isFinite(pxPerDeg) || pxPerDeg <= 1e-6) {
    return 1;
  }

  const deg = screenRadiusPx / pxPerDeg;
  return Math.max(MIN_ANGULAR_RADIUS_DEG, Math.min(MAX_ANGULAR_RADIUS_DEG, deg));
}

/**
 * Normalizes any finite longitude into [-180, 180), mapping +180 identically
 * to -180 so antimeridian-split countries (RU, FJ) hit consistently on +/-180.
 */
export function normalizeLng180(lng: number): number {
  const wrapped = ((((lng % 360) + 540) % 360) - 180);
  return wrapped === 180 ? -180 : wrapped;
}

function isPointInRing(ring: readonly LngLat[], x: number, y: number): boolean {
  let inside = false;
  const n = ring.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersects =
      (yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersects) {
      inside = !inside;
    }
  }
  return inside;
}

/**
 * Pure point-in-polygon hit test with outer ring inclusion and hole exclusion.
 * Handles antimeridian-normalized longitudes and unwrapped bboxes (east > 180).
 */
export function isPointInPolygon(
  poly: CountryPolygon,
  lng: number,
  lat: number
): boolean {
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return false;
  const [west, south, east, north] = poly.bbox;
  if (lat < south || lat > north || poly.rings.length === 0) {
    return false;
  }

  let testLng = normalizeLng180(lng);
  if (east > 180 && testLng < west && testLng + 360 <= east) {
    testLng += 360;
  } else if (west < -180 && testLng > east && testLng - 360 >= west) {
    testLng -= 360;
  }

  if (testLng < west || testLng > east) {
    return false;
  }

  if (!isPointInRing(poly.rings[0], testLng, lat)) {
    return false;
  }

  for (let h = 1; h < poly.rings.length; h++) {
    if (isPointInRing(poly.rings[h], testLng, lat)) {
      return false;
    }
  }

  return true;
}

/**
 * Pure point-in-country hit test with outer ring inclusion and hole exclusion.
 */
export function isPointInCountry(
  country: CountryGeometry,
  lng: number,
  lat: number
): boolean {
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return false;

  for (const poly of country.polygons) {
    if (isPointInPolygon(poly, lng, lat)) {
      return true;
    }
  }

  return false;
}
