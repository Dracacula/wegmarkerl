import type { CountryGeometry, CountryPolygon, LngLat } from './countriesData';

export interface AtlasStroke {
  r: number; // angular radius in degrees
  p: LngLat[]; // polyline points [lng, lat]
}

export interface MainlandMask {
  gridSize: number;
  west: number;
  south: number;
  east: number;
  north: number;
  midLon: number;
  unwrapLon: boolean;
  mask: Uint8Array;
  totalPixels: number;
}

export const REVEAL_PROGRESS_THRESHOLD = 0.95;

const DEFAULT_MAX_BYTES = 32768;
const MAX_STROKE_RADIUS_DEG = 180;
const RDP_EPSILONS = [0.002, 0.005, 0.01, 0.02, 0.04, 0.08, 0.15];
const EXTRA_RDP_EPSILONS = [0.3, 0.6, 1.2];
const DEG_TO_RAD = Math.PI / 180;
const textEncoder = new TextEncoder();

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function normalizeLon180(lon: number): number {
  const wrapped = ((((lon % 360) + 540) % 360) - 180);
  return wrapped === 180 ? -180 : wrapped;
}

function utf8ByteLength(text: string): number {
  return textEncoder.encode(text).length;
}

/**
 * Decodes compact stroke JSON `[[r, lon0, lat0, lon1, lat1, ...], ...]`.
 * Resilient to null, empty, invalid JSON, or malformed entries.
 */
export function decodeStrokes(raw: string | null | undefined): AtlasStroke[] {
  if (!raw || typeof raw !== 'string') return [];
  const trimmed = raw.trim();
  if (!trimmed) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return [];
  }

  if (!Array.isArray(parsed)) return [];

  const result: AtlasStroke[] = [];
  for (const entry of parsed) {
    if (!Array.isArray(entry) || entry.length < 3) continue;
    const radius = entry[0];
    if (typeof radius !== 'number' || !Number.isFinite(radius) || radius <= 0) {
      continue;
    }

    const points: LngLat[] = [];
    for (let i = 1; i + 1 < entry.length; i += 2) {
      const lon = entry[i];
      const lat = entry[i + 1];
      if (
        typeof lon !== 'number' ||
        typeof lat !== 'number' ||
        !Number.isFinite(lon) ||
        !Number.isFinite(lat) ||
        lat < -90 ||
        lat > 90 ||
        lon < -360 ||
        lon > 360
      ) {
        continue;
      }
      points.push([lon, lat]);
    }

    if (points.length > 0) {
      result.push({ r: Math.min(MAX_STROKE_RADIUS_DEG, radius), p: points });
    }
  }

  return result;
}

function dedupeAndRoundStroke(stroke: AtlasStroke): AtlasStroke | null {
  if (!Number.isFinite(stroke.r) || stroke.r <= 0 || stroke.p.length === 0) {
    return null;
  }
  const r = Math.max(0.001, round3(Math.min(MAX_STROKE_RADIUS_DEG, stroke.r)));
  const points: LngLat[] = [];

  for (const pt of stroke.p) {
    if (!Array.isArray(pt) || pt.length < 2) continue;
    const lon = pt[0];
    const lat = pt[1];
    if (!Number.isFinite(lon) || !Number.isFinite(lat) || lat < -90 || lat > 90) {
      continue;
    }
    const rLon = round3(normalizeLon180(lon));
    const rLat = round3(lat);
    const prev = points[points.length - 1];
    if (prev && prev[0] === rLon && prev[1] === rLat) {
      continue;
    }
    points.push([rLon, rLat]);
  }

  if (points.length === 0) return null;
  return { r, p: points };
}

function perpendicularDistanceSq(
  point: LngLat,
  start: LngLat,
  end: LngLat
): number {
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-12) {
    const px = point[0] - start[0];
    const py = point[1] - start[1];
    return px * px + py * py;
  }
  const t = Math.max(
    0,
    Math.min(1, ((point[0] - start[0]) * dx + (point[1] - start[1]) * dy) / lenSq)
  );
  const projX = start[0] + t * dx;
  const projY = start[1] + t * dy;
  const px = point[0] - projX;
  const py = point[1] - projY;
  return px * px + py * py;
}

function simplifyPolylineRdp(
  points: readonly LngLat[],
  epsilon: number
): LngLat[] {
  const n = points.length;
  if (n <= 2) return points.slice();

  const epsSq = epsilon * epsilon;
  const keep = new Uint8Array(n);
  keep[0] = 1;
  keep[n - 1] = 1;

  // Iterative stack avoids recursion limits on huge polylines.
  const stack: [number, number][] = [[0, n - 1]];
  while (stack.length > 0) {
    const [first, last] = stack.pop()!;
    let maxDistSq = -1;
    let index = -1;
    const start = points[first];
    const end = points[last];

    for (let i = first + 1; i < last; i++) {
      const distSq = perpendicularDistanceSq(points[i], start, end);
      if (distSq > maxDistSq) {
        maxDistSq = distSq;
        index = i;
      }
    }

    if (maxDistSq > epsSq && index !== -1) {
      keep[index] = 1;
      stack.push([first, index], [index, last]);
    }
  }

  const out: LngLat[] = [];
  for (let i = 0; i < n; i++) {
    if (keep[i] === 1) {
      out.push(points[i]);
    }
  }
  return out;
}

function serializeStrokes(strokes: readonly AtlasStroke[]): string {
  const compact: number[][] = new Array(strokes.length);
  for (let i = 0; i < strokes.length; i++) {
    const stroke = strokes[i];
    const row = new Array<number>(1 + stroke.p.length * 2);
    row[0] = stroke.r;
    for (let j = 0; j < stroke.p.length; j++) {
      row[1 + j * 2] = stroke.p[j][0];
      row[2 + j * 2] = stroke.p[j][1];
    }
    compact[i] = row;
  }
  return JSON.stringify(compact);
}

function decimatePointsEvenly(points: readonly LngLat[], targetLen: number): LngLat[] {
  if (points.length <= targetLen) return points.slice();
  if (targetLen <= 1) return [points[0]];
  if (targetLen === 2) return [points[0], points[points.length - 1]];

  const out: LngLat[] = new Array(targetLen);
  const step = (points.length - 1) / (targetLen - 1);
  for (let i = 0; i < targetLen; i++) {
    out[i] = points[Math.round(i * step)];
  }
  return out;
}

function decimateStrokesEvenly(
  strokes: readonly AtlasStroke[],
  targetCount: number
): AtlasStroke[] {
  if (strokes.length <= targetCount) return strokes.slice();
  if (targetCount <= 0) return [];
  if (targetCount === 1) return [strokes[strokes.length - 1]];

  const out: AtlasStroke[] = new Array(targetCount);
  const step = (strokes.length - 1) / (targetCount - 1);
  for (let i = 0; i < targetCount; i++) {
    out[i] = strokes[Math.round(i * step)];
  }
  return out;
}

/**
 * Encodes strokes into compact JSON guaranteed to stay strictly within maxBytes
 * UTF-8 bytes via rounding, deduplication, escalating RDP simplification, and
 * even decimation as a final safeguard.
 */
export function encodeStrokesWithinCap(
  strokes: readonly AtlasStroke[],
  maxBytes = DEFAULT_MAX_BYTES
): string {
  if (!Number.isFinite(maxBytes) || maxBytes < 2) return '[]';

  let current: AtlasStroke[] = [];
  for (const stroke of strokes) {
    const cleaned = dedupeAndRoundStroke(stroke);
    if (cleaned) current.push(cleaned);
  }

  let json = serializeStrokes(current);
  if (utf8ByteLength(json) <= maxBytes) {
    return json;
  }

  for (const epsilon of [...RDP_EPSILONS, ...EXTRA_RDP_EPSILONS]) {
    current = current.map((stroke) => ({
      r: stroke.r,
      p: simplifyPolylineRdp(stroke.p, epsilon),
    }));
    json = serializeStrokes(current);
    if (utf8ByteLength(json) <= maxBytes) {
      return json;
    }
  }

  // If still over cap, iteratively decimate the longest polylines (p.length > 2)
  // before dropping any whole strokes so one long zig-zag never wipes prior strokes.
  let bytes = utf8ByteLength(json);
  while (bytes > maxBytes) {
    let maxLen = 0;
    for (const stroke of current) {
      if (stroke.p.length > maxLen) {
        maxLen = stroke.p.length;
      }
    }
    if (maxLen <= 2) {
      break;
    }
    const capLen = Math.max(2, Math.floor(maxLen * 0.5));
    current = current.map((stroke) =>
      stroke.p.length > capLen
        ? { r: stroke.r, p: decimatePointsEvenly(stroke.p, capLen) }
        : stroke
    );
    json = serializeStrokes(current);
    bytes = utf8ByteLength(json);
  }

  while (bytes > maxBytes && current.length > 1) {
    const ratio = (maxBytes * 0.92) / bytes;
    const nextCount = Math.max(
      1,
      Math.min(current.length - 1, Math.floor(current.length * ratio))
    );
    current = decimateStrokesEvenly(current, nextCount);
    json = serializeStrokes(current);
    bytes = utf8ByteLength(json);
  }

  // Final guard if a single stroke still exceeds maxBytes.
  while (bytes > maxBytes && current.length === 1 && current[0].p.length > 1) {
    const stroke = current[0];
    const nextLen = Math.max(1, Math.floor(stroke.p.length * 0.5));
    current = [{ r: stroke.r, p: decimatePointsEvenly(stroke.p, nextLen) }];
    json = serializeStrokes(current);
    bytes = utf8ByteLength(json);
  }

  if (bytes > maxBytes) {
    return '[]';
  }

  return json;
}

function alignLongitude(lon: number, midLon: number): number {
  if (lon >= midLon - 180 && lon <= midLon + 180) {
    return lon;
  }
  const delta = ((((lon % 360) - (midLon % 360)) % 360) + 540) % 360 - 180;
  return midLon + delta;
}

function selectProgressPolygons(country: CountryGeometry): CountryPolygon[] {
  const flagged = country.polygons.filter((poly) => poly.countsForProgress);
  if (flagged.length > 0) return flagged;

  const mainland = country.polygons.filter((poly) => poly.mainland);
  if (mainland.length > 0) return mainland;

  if (country.polygons.length === 0) return [];

  let largest = country.polygons[0];
  let bestArea = -1;
  for (const poly of country.polygons) {
    const area =
      Math.abs(poly.bbox[2] - poly.bbox[0]) *
      Math.abs(poly.bbox[3] - poly.bbox[1]);
    if (area > bestArea) {
      bestArea = area;
      largest = poly;
    }
  }
  return [largest];
}

/**
 * Builds a pure Uint8Array raster mask of a country's mainland polygons
 * (countsForProgress === true) using scanline even-odd fill across outer and
 * hole rings so enclaves are excluded from the progress denominator.
 */
export function buildMainlandMask(
  country: CountryGeometry,
  gridSize = 128
): MainlandMask {
  const size = Math.max(4, Math.floor(gridSize));
  const [rawWest, rawSouth, rawEast, rawNorth] = country.mainlandBbox;
  const west = rawWest;
  const east = rawEast > rawWest ? rawEast : rawWest + 1e-6;
  const south = rawSouth;
  const north = rawNorth > rawSouth ? rawNorth : rawSouth + 1e-6;
  const unwrapLon = east > 180 || west < -180;
  const midLon = (west + east) / 2;

  const mask = new Uint8Array(size * size);
  const progressPolys = selectProgressPolygons(country);
  if (progressPolys.length === 0) {
    return {
      gridSize: size,
      west,
      south,
      east,
      north,
      midLon,
      unwrapLon,
      mask,
      totalPixels: 0,
    };
  }

  const lonSpan = east - west;
  const latSpan = north - south;
  const intersections: number[] = [];

  for (let row = 0; row < size; row++) {
    const lat = south + ((row + 0.5) / size) * latSpan;
    const rowOffset = row * size;

    for (const poly of progressPolys) {
      if (lat < poly.bbox[1] || lat > poly.bbox[3]) continue;

      intersections.length = 0;
      for (const ring of poly.rings) {
        const n = ring.length;
        if (n < 3) continue;
        for (let i = 0, j = n - 1; i < n; j = i++) {
          const y1 = ring[j][1];
          const y2 = ring[i][1];
          if ((y1 > lat) === (y2 > lat)) continue;
          const x1 = alignLongitude(ring[j][0], midLon);
          const x2 = alignLongitude(ring[i][0], midLon);
          const x = x1 + ((lat - y1) * (x2 - x1)) / (y2 - y1);
          intersections.push(x);
        }
      }

      if (intersections.length < 2) continue;
      intersections.sort((a, b) => a - b);

      for (let k = 0; k + 1 < intersections.length; k += 2) {
        const xStart = intersections[k];
        const xEnd = intersections[k + 1];
        const colStart = Math.max(
          0,
          Math.ceil(((xStart - west) / lonSpan) * size - 0.5)
        );
        const colEnd = Math.min(
          size - 1,
          Math.floor(((xEnd - west) / lonSpan) * size - 0.5)
        );
        for (let col = colStart; col <= colEnd; col++) {
          mask[rowOffset + col] = 1;
        }
      }
    }
  }

  let totalPixels = 0;
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] === 1) totalPixels++;
  }

  return {
    gridSize: size,
    west,
    south,
    east,
    north,
    midLon,
    unwrapLon,
    mask,
    totalPixels,
  };
}

export interface MaskProgressTracker {
  readonly mainlandMask: MainlandMask;
  readonly scratched: Uint8Array;
  scratchedCount: number;
}

export function createMaskProgressTracker(mainlandMask: MainlandMask): MaskProgressTracker {
  return {
    mainlandMask,
    scratched: new Uint8Array(mainlandMask.gridSize * mainlandMask.gridSize),
    scratchedCount: 0,
  };
}

export function getMaskTrackerProgress(tracker: MaskProgressTracker): number {
  const { totalPixels } = tracker.mainlandMask;
  if (totalPixels === 0) return 0;
  return Math.max(0, Math.min(1, tracker.scratchedCount / totalPixels));
}

function rasterizeCapsuleOnTracker(
  tracker: MaskProgressTracker,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  r: number
): void {
  const { gridSize, west, south, east, north, mask, totalPixels } = tracker.mainlandMask;
  if (totalPixels === 0 || tracker.scratchedCount >= totalPixels) return;

  const lonSpan = east - west;
  const latSpan = north - south;
  const rSq = r * r;
  const maxAbsLat = Math.min(85, Math.max(Math.abs(y0), Math.abs(y1)));
  const rLonBound = r / Math.max(0.15, Math.cos(maxAbsLat * DEG_TO_RAD));

  const minLat = Math.min(y0, y1) - r;
  const maxLat = Math.max(y0, y1) + r;
  const minLon = Math.min(x0, x1) - rLonBound;
  const maxLon = Math.max(x0, x1) + rLonBound;

  if (maxLat < south || minLat > north || maxLon < west || minLon > east) {
    return;
  }

  const rowMin = Math.max(0, Math.floor(((minLat - south) / latSpan) * gridSize));
  const rowMax = Math.min(
    gridSize - 1,
    Math.ceil(((maxLat - south) / latSpan) * gridSize)
  );
  const colMin = Math.max(0, Math.floor(((minLon - west) / lonSpan) * gridSize));
  const colMax = Math.min(
    gridSize - 1,
    Math.ceil(((maxLon - west) / lonSpan) * gridSize)
  );

  const ay = y0;
  const by = y1;
  const dy = by - ay;
  const { scratched } = tracker;

  for (let row = rowMin; row <= rowMax; row++) {
    const pxLat = south + ((row + 0.5) / gridSize) * latSpan;
    const cosLat = Math.max(0.15, Math.cos(pxLat * DEG_TO_RAD));
    const ax = x0 * cosLat;
    const bx = x1 * cosLat;
    const dx = bx - ax;
    const lenSq = dx * dx + dy * dy;
    const rowOffset = row * gridSize;

    for (let col = colMin; col <= colMax; col++) {
      const idx = rowOffset + col;
      if (mask[idx] === 0 || scratched[idx] === 1) continue;

      const pxLon = west + ((col + 0.5) / gridSize) * lonSpan;
      const px = pxLon * cosLat;
      const py = pxLat;

      const t =
        lenSq > 1e-12
          ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq))
          : 0;
      const cx = ax + t * dx;
      const cy = ay + t * dy;
      const distSq = (px - cx) * (px - cx) + (py - cy) * (py - cy);

      if (distSq <= rSq) {
        scratched[idx] = 1;
        tracker.scratchedCount++;
      }
    }
  }
}

/**
 * Incrementally applies a single stroke point or segment to an existing MaskProgressTracker
 * in O(1) time (relative to total stroke history) and returns updated progress in [0, 1].
 */
export function applySegmentToMaskTracker(
  tracker: MaskProgressTracker,
  prevPoint: LngLat | null,
  nextPoint: LngLat,
  radiusDeg: number
): number {
  const { totalPixels, midLon } = tracker.mainlandMask;
  if (totalPixels === 0) return 0;
  if (!Number.isFinite(radiusDeg) || radiusDeg <= 0) {
    return getMaskTrackerProgress(tracker);
  }
  const [rawLon1, lat1] = nextPoint;
  if (!Number.isFinite(rawLon1) || !Number.isFinite(lat1) || lat1 < -90 || lat1 > 90) {
    return getMaskTrackerProgress(tracker);
  }
  const r = Math.min(MAX_STROKE_RADIUS_DEG, radiusDeg);
  const x1 = alignLongitude(rawLon1, midLon);

  if (prevPoint) {
    const [rawLon0, lat0] = prevPoint;
    if (Number.isFinite(rawLon0) && Number.isFinite(lat0) && lat0 >= -90 && lat0 <= 90) {
      const x0 = alignLongitude(rawLon0, midLon);
      if (Math.abs(x1 - x0) > 180) {
        rasterizeCapsuleOnTracker(tracker, x0, lat0, x0, lat0, r);
        rasterizeCapsuleOnTracker(tracker, x1, lat1, x1, lat1, r);
      } else {
        rasterizeCapsuleOnTracker(tracker, x0, lat0, x1, lat1, r);
      }
      return getMaskTrackerProgress(tracker);
    }
  }

  rasterizeCapsuleOnTracker(tracker, x1, lat1, x1, lat1, r);
  return getMaskTrackerProgress(tracker);
}

/**
 * Applies a full list of strokes onto a tracker and returns progress in [0, 1].
 */
export function applyStrokesToMaskTracker(
  tracker: MaskProgressTracker,
  strokes: readonly AtlasStroke[]
): number {
  const { totalPixels, midLon } = tracker.mainlandMask;
  if (totalPixels === 0 || strokes.length === 0) {
    return getMaskTrackerProgress(tracker);
  }

  for (const stroke of strokes) {
    if (!Number.isFinite(stroke.r) || stroke.r <= 0 || stroke.p.length === 0) {
      continue;
    }
    const r = Math.min(MAX_STROKE_RADIUS_DEG, stroke.r);

    const validPoints: LngLat[] = [];
    for (const pt of stroke.p) {
      if (!Array.isArray(pt) || pt.length < 2) continue;
      const rawLon = pt[0];
      const lat = pt[1];
      if (!Number.isFinite(rawLon) || !Number.isFinite(lat) || lat < -90 || lat > 90) {
        continue;
      }
      validPoints.push([alignLongitude(rawLon, midLon), lat]);
    }

    if (validPoints.length === 0) continue;

    if (validPoints.length === 1) {
      const [lon, lat] = validPoints[0];
      rasterizeCapsuleOnTracker(tracker, lon, lat, lon, lat, r);
    } else {
      for (let i = 0; i < validPoints.length - 1; i++) {
        const [x0, y0] = validPoints[i];
        const [x1, y1] = validPoints[i + 1];

        if (Math.abs(x1 - x0) > 180) {
          rasterizeCapsuleOnTracker(tracker, x0, y0, x0, y0, r);
          rasterizeCapsuleOnTracker(tracker, x1, y1, x1, y1, r);
        } else {
          rasterizeCapsuleOnTracker(tracker, x0, y0, x1, y1, r);
        }

        if (tracker.scratchedCount >= totalPixels) {
          return 1;
        }
      }
    }

    if (tracker.scratchedCount >= totalPixels) {
      return 1;
    }
  }

  return getMaskTrackerProgress(tracker);
}

/**
 * Evaluates mainland scratch progress [0, 1] against a precomputed MainlandMask.
 */
export function evaluateMaskProgress(
  mainlandMask: MainlandMask,
  strokes: readonly AtlasStroke[]
): number {
  if (mainlandMask.totalPixels === 0 || strokes.length === 0) {
    return 0;
  }
  const tracker = createMaskProgressTracker(mainlandMask);
  return applyStrokesToMaskTracker(tracker, strokes);
}

/**
 * Pure mainland-only scratch progress calculation in [0, 1].
 */
export function computeMainlandProgress(
  country: CountryGeometry,
  strokes: readonly AtlasStroke[],
  gridSize = 128
): number {
  const mask = buildMainlandMask(country, gridSize);
  return evaluateMaskProgress(mask, strokes);
}
