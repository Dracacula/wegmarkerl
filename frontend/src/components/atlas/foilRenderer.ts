import {
  globeHorizonCos,
  isBBoxPotentiallyVisible,
  isPointInPolygon,
  isPointOnFrontHemisphere,
} from './atlasMath';
import type { AtlasStroke } from './atlasStrokes';
import type {
  CountriesDataset,
  CountryGeometry,
  CountryPolygon,
  LngLat,
} from './countriesData';

export interface GlobeProjectorTransform {
  isLocationOccluded?(lngLat: { lng: number; lat: number }): boolean;
  isPointOnMapSurface?(point: { x: number; y: number }): boolean;
  cameraToCenterDistance?: number;
  isGlobeRendering?: boolean;
}

export interface GlobeProjector {
  project(lngLat: LngLat): { x: number; y: number };
  getCenter(): { lng: number; lat: number };
  getZoom(): number;
  getBearing?(): number;
  getPitch?(): number;
  /**
   * MapLibre's WebGL canvas. When present, the overlay adopts its exact backing-store
   * size so both canvases share one device-pixel grid.
   */
  getCanvas?(): { width: number; height: number } | null | undefined;
  transform?: GlobeProjectorTransform;
}

export interface FoilRenderRouteStop {
  latitude: number;
  longitude: number;
  countryCode: string;
}

export interface FoilRenderRoute {
  tripId: string;
  stops: readonly FoilRenderRouteStop[];
}

export interface FoilRenderParams {
  projector: GlobeProjector;
  dataset: CountriesDataset;
  scratchedCodes: readonly string[];
  underFoilCodes: readonly string[];
  revealingAlphaByCode: ReadonlyMap<string, number>;
  strokesByCode: ReadonlyMap<string, readonly AtlasStroke[]>;
  routes: readonly FoilRenderRoute[];
  isDark: boolean;
  focusedUnderFoilCode: string | null;
  countryLabelByCode: ReadonlyMap<string, string>;
  rubHintText: string;
  progressByCode: ReadonlyMap<string, number>;
  scratchableCodes: ReadonlySet<string>;
}

interface ScreenPoint {
  x: number;
  y: number;
}

interface ProjectedPolygon {
  rings: ScreenPoint[][];
}

interface ProjectedCountry {
  polygons: ProjectedPolygon[];
  sourcePolygons: CountryPolygon[];
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  fillPath?: Path2D;
  outerPath?: Path2D;
}

const FOIL_TILE_SIZE = 256;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const VIEWPORT_MARGIN_PX = 40;
const MIN_ETCHED_HINT_WIDTH_PX = 96;
const MIN_ETCHED_HINT_HEIGHT_PX = 36;
const PATTERN_MIN_SCALE = 1e-4;
const PATTERN_MAX_SCALE = 64;
const PATTERN_MAX_ASPECT = 3.0;
const PATTERN_MIN_ORTHOGONALITY = 0.35;
const WORLD_TILE_SIZE_PX = 512;
// Largest allowed gap between a straight canvas chord and the curved globe edge.
const EDGE_MAX_SAG_PX = 0.25;
// Vertices closer than this to the last kept vertex are invisible and skipped.
const EDGE_MIN_STEP_PX = 0.3;
const EDGE_MAX_SUBDIVISIONS = 64;
const MERCATOR_MAX_LAT = 85.05;

export interface RingDensifySteps {
  /** Edges spanning more degrees than this are subdivided. */
  maxStepDeg: number;
  /** Vertices within this many degrees of the last kept vertex are dropped. */
  minStepDeg: number;
}

// Harmonized with Alpine Atlas tokens (frontend/src/theme/tokens.css)
const WALK_ACCENT_LIGHT = '#C97A16';
const WALK_ACCENT_DARK = '#E5A94C';
const ROUTE_HALO_LIGHT = 'rgba(255, 255, 255, 0.85)';
const ROUTE_HALO_DARK = 'rgba(14, 20, 25, 0.85)';
const RIM_STROKE_LIGHT = 'rgba(116, 76, 14, 0.72)';
const RIM_STROKE_DARK = 'rgba(92, 60, 10, 0.8)';
const FALLBACK_GOLD_LIGHT = '#E4BD5A';
const FALLBACK_GOLD_DARK = '#CFA441';

let cachedLightFoilTile: HTMLCanvasElement | null = null;
let cachedDarkFoilTile: HTMLCanvasElement | null = null;
let cachedScratchCanvas: HTMLCanvasElement | null = null;
let cachedPatterns = new WeakMap<
  CanvasRenderingContext2D,
  { light?: CanvasPattern | null; dark?: CanvasPattern | null }
>();
let cachedDenseRings = new WeakMap<
  readonly LngLat[],
  { maxStepDeg: number; minStepDeg: number; ring: readonly LngLat[] }
>();
let cachedProjectedCountries = new WeakMap<
  GlobeProjector,
  { cameraKey: string; byCountry: Map<CountryGeometry, ProjectedCountry | null> }
>();

function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/**
 * Builds a 256x256 plated-gold metallic tile with diagonal sheen bands,
 * fine directional brushed hairlines, and subtle matte micro-imperfections.
 */
export function createFoilPatternCanvas(isDark: boolean): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = FOIL_TILE_SIZE;
  canvas.height = FOIL_TILE_SIZE;

  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const size = FOIL_TILE_SIZE;

  // Base warm metallic gold gradient with repeating seamless diagonal sheen bands.
  const grad = ctx.createLinearGradient(0, 0, size, size);
  if (isDark) {
    grad.addColorStop(0.0, '#B68526');
    grad.addColorStop(0.18, '#CEA340');
    grad.addColorStop(0.36, '#DFBC62');
    grad.addColorStop(0.52, '#BE8E2E');
    grad.addColorStop(0.7, '#AA7B20');
    grad.addColorStop(0.86, '#D4AC4B');
    grad.addColorStop(1.0, '#B68526');
  } else {
    grad.addColorStop(0.0, '#D19D33');
    grad.addColorStop(0.18, '#E4BD5A');
    grad.addColorStop(0.36, '#F3D882');
    grad.addColorStop(0.52, '#D8A941');
    grad.addColorStop(0.7, '#C48F29');
    grad.addColorStop(0.86, '#EAC86B');
    grad.addColorStop(1.0, '#D19D33');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Secondary cross-warmth band so plates feel rolled rather than flat stripes.
  const crossGrad = ctx.createLinearGradient(0, size, size, 0);
  crossGrad.addColorStop(0, 'rgba(138, 92, 16, 0.14)');
  crossGrad.addColorStop(0.5, 'rgba(255, 243, 196, 0.08)');
  crossGrad.addColorStop(1, 'rgba(138, 92, 16, 0.14)');
  ctx.fillStyle = crossGrad;
  ctx.fillRect(0, 0, size, size);

  const rand = createSeededRandom(isDark ? 0x601d2 : 0x601d1);

  // Fine directional brushed-metal hairlines (wrap across tile edges).
  ctx.lineWidth = 0.75;
  for (let i = 0; i < 220; i++) {
    const y = rand() * size;
    const slope = (rand() - 0.5) * 8;
    const isLightLine = rand() > 0.48;
    const alpha = 0.03 + rand() * 0.055;
    ctx.strokeStyle = isLightLine
      ? `rgba(255, 246, 212, ${alpha.toFixed(3)})`
      : `rgba(104, 68, 12, ${alpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y + slope);
    ctx.stroke();
  }

  // Subtle matte micro-imperfections (no bright sparkle, no animation).
  for (let i = 0; i < 90; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const radius = 0.6 + rand() * 1.4;
    const alpha = 0.025 + rand() * 0.04;
    ctx.fillStyle =
      rand() > 0.4
        ? `rgba(110, 72, 14, ${alpha.toFixed(3)})`
        : `rgba(255, 242, 198, ${alpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  return canvas;
}

function getCachedFoilTile(isDark: boolean): HTMLCanvasElement {
  if (isDark) {
    if (!cachedDarkFoilTile) {
      cachedDarkFoilTile = createFoilPatternCanvas(true);
    }
    return cachedDarkFoilTile;
  }
  if (!cachedLightFoilTile) {
    cachedLightFoilTile = createFoilPatternCanvas(false);
  }
  return cachedLightFoilTile;
}

function getCachedPattern(
  ctx: CanvasRenderingContext2D,
  isDark: boolean
): CanvasPattern | null {
  let entry = cachedPatterns.get(ctx);
  if (!entry) {
    entry = {};
    cachedPatterns.set(ctx, entry);
  }
  const key = isDark ? 'dark' : 'light';
  if (!(key in entry)) {
    entry[key] = ctx.createPattern(getCachedFoilTile(isDark), 'repeat');
  }
  return entry[key] ?? null;
}

function getScratchCanvas(width: number, height: number): HTMLCanvasElement {
  if (!cachedScratchCanvas) {
    cachedScratchCanvas = document.createElement('canvas');
  }
  if (cachedScratchCanvas.width !== width) {
    cachedScratchCanvas.width = width;
  }
  if (cachedScratchCanvas.height !== height) {
    cachedScratchCanvas.height = height;
  }
  return cachedScratchCanvas;
}

function releaseCanvas(canvas: HTMLCanvasElement | null): void {
  if (!canvas) return;
  canvas.width = 0;
  canvas.height = 0;
}

/**
 * Resets and shrinks cached offscreen foil pattern and scratch canvases
 * (called on AtlasMap unmount and in tests).
 */
export function resetFoilRendererCaches(): void {
  releaseCanvas(cachedLightFoilTile);
  releaseCanvas(cachedDarkFoilTile);
  releaseCanvas(cachedScratchCanvas);
  cachedLightFoilTile = null;
  cachedDarkFoilTile = null;
  cachedScratchCanvas = null;
  cachedPatterns = new WeakMap();
  cachedDenseRings = new WeakMap();
  cachedProjectedCountries = new WeakMap();
}

/**
 * Degree thresholds for matching MapLibre's globe rendering at the current camera.
 * MapLibre scales the globe radius by 1 / cos(center latitude) so the zoom level
 * matches Mercator at the map center. The radius is rounded up to the next half
 * power of two so the thresholds (and the densified ring cache) stay stable while
 * panning and during most zoom frames.
 */
export function ringDensifySteps(
  zoom: number,
  centerLat: number,
  isGlobe = true
): RingDensifySteps {
  const safeZoom = Number.isFinite(zoom) ? Math.max(0, zoom) : 0;
  const safeLat = Number.isFinite(centerLat)
    ? Math.max(-85, Math.min(85, centerLat))
    : 0;
  const radiusPx =
    (WORLD_TILE_SIZE_PX * Math.pow(2, safeZoom)) /
    (2 * Math.PI) /
    Math.cos(safeLat * DEG_TO_RAD);
  const stableRadiusPx = Math.pow(2, Math.ceil(Math.log2(radiusPx) * 2) / 2);
  // Chord sag over an arc of angle t on a circle of radius R is about R * t^2 / 8.
  const maxStepDeg = isGlobe
    ? Math.max(
        0.02,
        Math.min(6, Math.sqrt((8 * EDGE_MAX_SAG_PX) / stableRadiusPx) * RAD_TO_DEG)
      )
    : Number.POSITIVE_INFINITY;
  const minStepDeg = (EDGE_MIN_STEP_PX / stableRadiusPx) * RAD_TO_DEG;
  return { maxStepDeg, minStepDeg };
}

function mercatorY(lat: number): number {
  return Math.log(Math.tan(Math.PI / 4 + (lat * DEG_TO_RAD) / 2));
}

/**
 * Prepares a closed lng/lat ring for canvas tracing on the globe:
 * - Long edges are subdivided along the straight Web Mercator line between their
 *   endpoints. MapLibre tiles GeoJSON in Mercator space, so that is the exact curve
 *   its fill and line layers (and every basemap border) follow on the globe. A
 *   straight 2D chord between far-apart vertices would cut across it.
 * - Vertices that land within a fraction of a pixel of the last kept vertex are
 *   dropped, so detailed outlines stay cheap to project when zoomed out.
 */
export function densifyRingForGlobe(
  ring: readonly LngLat[],
  steps: RingDensifySteps
): readonly LngLat[] {
  const n = ring.length;
  if (n < 2) return ring;
  const { maxStepDeg, minStepDeg } = steps;

  const out: LngLat[] = [ring[0]];
  let last = ring[0];
  let changed = false;

  for (let i = 1; i < n; i++) {
    const cur = ring[i];
    const dLng = cur[0] - last[0];
    const dLat = cur[1] - last[1];
    const absLng = Math.abs(dLng);
    const span = Math.max(absLng, Math.abs(dLat));

    if (i < n - 1 && span < minStepDeg) {
      changed = true;
      continue;
    }

    // Edges wider than 180 degrees would wrap the antimeridian: leave them untouched.
    if (span > maxStepDeg && absLng <= 180) {
      const useMercator =
        dLat !== 0 &&
        Math.abs(last[1]) <= MERCATOR_MAX_LAT &&
        Math.abs(cur[1]) <= MERCATOR_MAX_LAT;
      const y0 = useMercator ? mercatorY(last[1]) : 0;
      const y1 = useMercator ? mercatorY(cur[1]) : 0;
      // Even Mercator steps are uneven in latitude (largest near the equator), so
      // size the count by the Mercator span to keep every latitude step in bounds.
      const stepSpan = useMercator
        ? Math.max(absLng, Math.abs(y1 - y0) * RAD_TO_DEG)
        : span;
      const count = Math.min(
        EDGE_MAX_SUBDIVISIONS,
        Math.ceil(stepSpan / maxStepDeg)
      );
      for (let s = 1; s < count; s++) {
        const t = s / count;
        const lat = useMercator
          ? (2 * Math.atan(Math.exp(y0 + (y1 - y0) * t)) - Math.PI / 2) * RAD_TO_DEG
          : last[1] + dLat * t;
        out.push([last[0] + dLng * t, lat]);
      }
      changed = true;
    }

    out.push(cur);
    last = cur;
  }

  if (!changed) return ring;
  // Never collapse a tiny island below a drawable ring.
  if (out.length < 4 && out.length < n) return ring;
  return out;
}

function getDenseRing(
  ring: readonly LngLat[],
  steps: RingDensifySteps
): readonly LngLat[] {
  const cached = cachedDenseRings.get(ring);
  if (
    cached &&
    cached.maxStepDeg === steps.maxStepDeg &&
    cached.minStepDeg === steps.minStepDeg
  ) {
    return cached.ring;
  }
  const dense = densifyRingForGlobe(ring, steps);
  cachedDenseRings.set(ring, {
    maxStepDeg: steps.maxStepDeg,
    minStepDeg: steps.minStepDeg,
    ring: dense,
  });
  return dense;
}

function toUnitVec(lng: number, lat: number): [number, number, number] {
  const latR = lat * DEG_TO_RAD;
  const lngR = lng * DEG_TO_RAD;
  const cosLat = Math.cos(latR);
  return [cosLat * Math.cos(lngR), cosLat * Math.sin(lngR), Math.sin(latR)];
}

function fromUnitVec(x: number, y: number, z: number): LngLat {
  const clampedZ = Math.max(-1, Math.min(1, z));
  const lat = Math.asin(clampedZ) * RAD_TO_DEG;
  const lng = Math.atan2(y, x) * RAD_TO_DEG;
  return [lng, lat];
}

function dotWithCenter(
  lng: number,
  lat: number,
  centerVec: [number, number, number]
): number {
  const v = toUnitVec(lng, lat);
  return v[0] * centerVec[0] + v[1] * centerVec[1] + v[2] * centerVec[2];
}

function isLocationVisible(
  projector: GlobeProjector,
  lng: number,
  lat: number,
  centerLng: number,
  centerLat: number,
  horizonCos: number
): boolean {
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) {
    return false;
  }
  if (
    projector.transform &&
    typeof projector.transform.isLocationOccluded === 'function' &&
    projector.transform.isGlobeRendering !== false
  ) {
    return !projector.transform.isLocationOccluded({ lng, lat });
  }
  return isPointOnFrontHemisphere(lng, lat, centerLng, centerLat, horizonCos);
}

function clampToHorizon(
  lng: number,
  lat: number,
  centerVec: [number, number, number],
  clampCos: number,
  clampSin: number
): LngLat {
  const v = toUnitVec(lng, lat);
  const dot = v[0] * centerVec[0] + v[1] * centerVec[1] + v[2] * centerVec[2];
  let tx = v[0] - dot * centerVec[0];
  let ty = v[1] - dot * centerVec[1];
  let tz = v[2] - dot * centerVec[2];
  const tLen = Math.hypot(tx, ty, tz);
  if (tLen <= 1e-6) {
    // Antipode of center: choose a stable unit vector orthogonal to centerVec.
    const refX = Math.abs(centerVec[2]) < 0.9 ? 0 : 1;
    const refZ = Math.abs(centerVec[2]) < 0.9 ? 1 : 0;
    const refDot = refX * centerVec[0] + refZ * centerVec[2];
    tx = refX - refDot * centerVec[0];
    ty = -refDot * centerVec[1];
    tz = refZ - refDot * centerVec[2];
    const len = Math.hypot(tx, ty, tz) || 1;
    tx /= len;
    ty /= len;
    tz /= len;
  } else {
    tx /= tLen;
    ty /= tLen;
    tz /= tLen;
  }
  return fromUnitVec(
    clampCos * centerVec[0] + clampSin * tx,
    clampCos * centerVec[1] + clampSin * ty,
    clampCos * centerVec[2] + clampSin * tz
  );
}

function getProjectionCameraKey(
  projector: GlobeProjector,
  centerLng: number,
  centerLat: number,
  horizonCos: number,
  cssWidth: number,
  cssHeight: number
): string {
  const zoom = projector.getZoom();
  const bearing = typeof projector.getBearing === 'function' ? projector.getBearing() : 0;
  const pitch = typeof projector.getPitch === 'function' ? projector.getPitch() : 0;
  const isGlobe = projector.transform?.isGlobeRendering !== false ? 1 : 0;
  return `${centerLng}|${centerLat}|${zoom}|${bearing}|${pitch}|${horizonCos}|${cssWidth}|${cssHeight}|${isGlobe}`;
}

function buildProjectedPaths(
  polygons: ProjectedPolygon[]
): { fillPath?: Path2D; outerPath?: Path2D } {
  if (typeof Path2D === 'undefined') return {};
  const fillPath = new Path2D();
  const outerPath = new Path2D();
  for (const poly of polygons) {
    for (let r = 0; r < poly.rings.length; r++) {
      const ring = poly.rings[r];
      if (ring.length < 2) continue;
      fillPath.moveTo(ring[0].x, ring[0].y);
      if (r === 0) outerPath.moveTo(ring[0].x, ring[0].y);
      for (let i = 1; i < ring.length; i++) {
        fillPath.lineTo(ring[i].x, ring[i].y);
        if (r === 0) outerPath.lineTo(ring[i].x, ring[i].y);
      }
      fillPath.closePath();
      if (r === 0) outerPath.closePath();
    }
  }
  return { fillPath, outerPath };
}

function projectCountry(
  country: CountryGeometry,
  projector: GlobeProjector,
  centerLng: number,
  centerLat: number,
  centerVec: [number, number, number],
  horizonCos: number,
  clampCos: number,
  clampSin: number,
  cssWidth: number,
  cssHeight: number
): ProjectedCountry | null {
  const cameraKey = getProjectionCameraKey(
    projector,
    centerLng,
    centerLat,
    horizonCos,
    cssWidth,
    cssHeight
  );
  let cacheEntry = cachedProjectedCountries.get(projector);
  if (!cacheEntry || cacheEntry.cameraKey !== cameraKey) {
    cacheEntry = { cameraKey, byCountry: new Map() };
    cachedProjectedCountries.set(projector, cacheEntry);
  } else if (cacheEntry.byCountry.has(country)) {
    return cacheEntry.byCountry.get(country) ?? null;
  }

  if (!isBBoxPotentiallyVisible(country.bbox, centerLng, centerLat, horizonCos)) {
    cacheEntry.byCountry.set(country, null);
    return null;
  }

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  const projectedPolygons: ProjectedPolygon[] = [];
  const sourcePolygons: CountryPolygon[] = [];
  const densifySteps = ringDensifySteps(
    projector.getZoom(),
    centerLat,
    projector.transform?.isGlobeRendering !== false
  );

  for (const poly of country.polygons) {
    if (poly.rings.length === 0) continue;
    if (!isBBoxPotentiallyVisible(poly.bbox, centerLng, centerLat, horizonCos)) {
      continue;
    }

    const outer = poly.rings[0];
    let hasFrontVertex = false;
    for (let i = 0; i < outer.length; i++) {
      if (
        isLocationVisible(
          projector,
          outer[i][0],
          outer[i][1],
          centerLng,
          centerLat,
          horizonCos
        )
      ) {
        hasFrontVertex = true;
        break;
      }
    }
    // Keep polygons that contain the globe center even when zoomed deep inside a huge country.
    if (!hasFrontVertex && !isPointInPolygon(poly, centerLng, centerLat)) {
      continue;
    }

    const screenRings: ScreenPoint[][] = [];
    for (const sourceRing of poly.rings) {
      if (sourceRing.length < 3) continue;
      const ring = getDenseRing(sourceRing, densifySteps);
      const pts: ScreenPoint[] = new Array(ring.length);
      for (let i = 0; i < ring.length; i++) {
        const [lng, lat] = ring[i];
        const coord: LngLat = isLocationVisible(
          projector,
          lng,
          lat,
          centerLng,
          centerLat,
          horizonCos
        )
          ? [lng, lat]
          : clampToHorizon(lng, lat, centerVec, clampCos, clampSin);
        const pt = projector.project(coord);
        pts[i] = pt;
        if (pt.x < minX) minX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y > maxY) maxY = pt.y;
      }
      screenRings.push(pts);
    }

    if (screenRings.length > 0) {
      projectedPolygons.push({ rings: screenRings });
      sourcePolygons.push(poly);
    }
  }

  if (projectedPolygons.length === 0) {
    cacheEntry.byCountry.set(country, null);
    return null;
  }

  if (
    maxX < -VIEWPORT_MARGIN_PX ||
    minX > cssWidth + VIEWPORT_MARGIN_PX ||
    maxY < -VIEWPORT_MARGIN_PX ||
    minY > cssHeight + VIEWPORT_MARGIN_PX
  ) {
    cacheEntry.byCountry.set(country, null);
    return null;
  }

  const { fillPath, outerPath } = buildProjectedPaths(projectedPolygons);
  const projected: ProjectedCountry = {
    polygons: projectedPolygons,
    sourcePolygons,
    minX,
    minY,
    maxX,
    maxY,
    fillPath,
    outerPath,
  };
  cacheEntry.byCountry.set(country, projected);
  return projected;
}

function fillProjectedCountry(ctx: CanvasRenderingContext2D, projected: ProjectedCountry): void {
  if (projected.fillPath) {
    ctx.fill(projected.fillPath, 'evenodd');
  } else {
    ctx.beginPath();
    traceProjectedRings(ctx, projected, false);
    ctx.fill('evenodd');
  }
}

function strokeProjectedOuter(ctx: CanvasRenderingContext2D, projected: ProjectedCountry): void {
  if (projected.outerPath) {
    ctx.stroke(projected.outerPath);
  } else {
    ctx.beginPath();
    traceProjectedRings(ctx, projected, true);
    ctx.stroke();
  }
}

function traceProjectedRings(
  ctx: CanvasRenderingContext2D,
  projected: ProjectedCountry,
  outerOnly = false
): void {
  for (const poly of projected.polygons) {
    const ringCount = outerOnly ? 1 : poly.rings.length;
    for (let r = 0; r < ringCount; r++) {
      const ring = poly.rings[r];
      if (ring.length < 2) continue;
      ctx.moveTo(ring[0].x, ring[0].y);
      for (let i = 1; i < ring.length; i++) {
        ctx.lineTo(ring[i].x, ring[i].y);
      }
      ctx.closePath();
    }
  }
}

function interpolateGreatCircle(a: LngLat, b: LngLat): LngLat[] {
  const va = toUnitVec(a[0], a[1]);
  const vb = toUnitVec(b[0], b[1]);
  const dot = Math.max(-1, Math.min(1, va[0] * vb[0] + va[1] * vb[1] + va[2] * vb[2]));
  const omega = Math.acos(dot);
  const angleDeg = omega * RAD_TO_DEG;
  const steps = Math.max(1, Math.min(32, Math.ceil(angleDeg / 2)));

  const sinOmega = Math.sin(omega);
  if (steps === 1 || omega < 1e-4 || Math.abs(sinOmega) < 1e-4) {
    return [a, b];
  }
  const points: LngLat[] = new Array(steps + 1);
  points[0] = a;
  points[steps] = b;

  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const wA = Math.sin((1 - t) * omega) / sinOmega;
    const wB = Math.sin(t * omega) / sinOmega;
    points[i] = fromUnitVec(
      wA * va[0] + wB * vb[0],
      wA * va[1] + wB * vb[1],
      wA * va[2] + wB * vb[2]
    );
  }
  return points;
}

function screenRadiusForAngularDeg(
  projector: GlobeProjector,
  lng: number,
  lat: number,
  angularRadiusDeg: number
): number {
  const clampedLat = Math.max(-85, Math.min(85, lat));
  const deltaLat = clampedLat > 84.5 ? -0.1 : 0.1;
  const p0 = projector.project([lng, clampedLat]);
  const p1 = projector.project([lng, clampedLat + deltaLat]);
  const pxPerDeg = Math.hypot(p1.x - p0.x, p1.y - p0.y) / Math.abs(deltaLat);
  if (!Number.isFinite(pxPerDeg) || pxPerDeg <= 1e-6) {
    return 8;
  }
  return Math.max(1, Math.min(400, angularRadiusDeg * pxPerDeg));
}

function drawRevealedRoutes(
  ctx: CanvasRenderingContext2D,
  params: FoilRenderParams,
  centerLng: number,
  centerLat: number,
  horizonCos: number,
  cssWidth: number,
  cssHeight: number
): void {
  if (params.scratchedCodes.length === 0 || params.routes.length === 0) {
    return;
  }

  const scratchedSet = new Set(params.scratchedCodes);
  const zoom = params.projector.getZoom();
  const routeWidth = Math.max(1.8, Math.min(3.2, 1.5 + zoom * 0.25));
  const dotRadius = Math.max(3, Math.min(5, 2.6 + zoom * 0.3));
  const accentColor = params.isDark ? WALK_ACCENT_DARK : WALK_ACCENT_LIGHT;
  const haloColor = params.isDark ? ROUTE_HALO_DARK : ROUTE_HALO_LIGHT;
  const dashPattern = [Math.round(routeWidth * 2.4), Math.round(routeWidth * 2.2)];

  const strokeRuns = (
    runs: ScreenPoint[][],
    dashed: boolean
  ): void => {
    if (runs.length === 0) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (typeof ctx.setLineDash === 'function') {
      ctx.setLineDash(dashed ? dashPattern : []);
    }
    if (dashed) {
      ctx.globalAlpha = 0.88;
    }

    // Subtle halo for legibility across light/dark basemaps and oceans.
    ctx.strokeStyle = haloColor;
    ctx.lineWidth = routeWidth + 2.2;
    ctx.beginPath();
    for (const run of runs) {
      ctx.moveTo(run[0].x, run[0].y);
      for (let i = 1; i < run.length; i++) {
        ctx.lineTo(run[i].x, run[i].y);
      }
    }
    ctx.stroke();

    // Warm amber route line.
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = routeWidth;
    ctx.beginPath();
    for (const run of runs) {
      ctx.moveTo(run[0].x, run[0].y);
      for (let i = 1; i < run.length; i++) {
        ctx.lineTo(run[i].x, run[i].y);
      }
    }
    ctx.stroke();
    ctx.restore();
  };

  for (const route of params.routes) {
    const scratchedStops: FoilRenderRouteStop[] = [];
    for (const stop of route.stops) {
      if (scratchedSet.has(stop.countryCode)) {
        scratchedStops.push(stop);
      }
    }
    if (scratchedStops.length === 0) continue;

    // Collect consecutive segments where both endpoints belong to scratchedSet.
    // In-country segments render solid; cross-border/over-ocean hops render as dashed great-circle arcs.
    const inCountryRuns: ScreenPoint[][] = [];
    const crossBorderRuns: ScreenPoint[][] = [];
    for (let i = 0; i < route.stops.length - 1; i++) {
      const s0 = route.stops[i];
      const s1 = route.stops[i + 1];
      if (!scratchedSet.has(s0.countryCode) || !scratchedSet.has(s1.countryCode)) {
        continue;
      }

      const sampled = interpolateGreatCircle(
        [s0.longitude, s0.latitude],
        [s1.longitude, s1.latitude]
      );
      const targetRuns =
        s0.countryCode === s1.countryCode ? inCountryRuns : crossBorderRuns;

      let currentRun: ScreenPoint[] = [];
      for (let k = 0; k < sampled.length; k++) {
        const pt = sampled[k];
        if (
          isLocationVisible(
            params.projector,
            pt[0],
            pt[1],
            centerLng,
            centerLat,
            horizonCos
          )
        ) {
          currentRun.push(params.projector.project(pt));
        } else if (currentRun.length >= 2) {
          targetRuns.push(currentRun);
          currentRun = [];
        } else {
          currentRun = [];
        }
      }
      if (currentRun.length >= 2) {
        targetRuns.push(currentRun);
      }
    }

    // Collect visible stop dots strictly from scratched stops.
    const visibleDots: ScreenPoint[] = [];
    for (const stop of scratchedStops) {
      if (
        !isLocationVisible(
          params.projector,
          stop.longitude,
          stop.latitude,
          centerLng,
          centerLat,
          horizonCos
        )
      ) {
        continue;
      }
      const pt = params.projector.project([stop.longitude, stop.latitude]);
      if (
        pt.x < -20 ||
        pt.x > cssWidth + 20 ||
        pt.y < -20 ||
        pt.y > cssHeight + 20
      ) {
        continue;
      }
      visibleDots.push(pt);
    }

    if (
      inCountryRuns.length === 0 &&
      crossBorderRuns.length === 0 &&
      visibleDots.length === 0
    ) {
      continue;
    }

    strokeRuns(crossBorderRuns, true);
    strokeRuns(inCountryRuns, false);

    if (visibleDots.length > 0) {
      ctx.save();
      // Crisp white-ringed amber stop dots.
      ctx.fillStyle = accentColor;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.6;
      for (const pt of visibleDots) {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, dotRadius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}

function collectPatternAnchors(
  country: CountryGeometry,
  projected: ProjectedCountry,
  centerVec: [number, number, number]
): LngLat[] {
  const candidates: LngLat[] = [country.label];

  // Ranked bbox midpoints of rendered polygons (handles overseas territories like Hawaii / French Guiana / Reunion).
  const polyMids: { coord: LngLat; dot: number }[] = [];
  for (const poly of projected.sourcePolygons) {
    const [w, s, e, n] = poly.bbox;
    const mid: LngLat = [(w + e) / 2, (s + n) / 2];
    polyMids.push({ coord: mid, dot: dotWithCenter(mid[0], mid[1], centerVec) });
  }
  polyMids.sort((a, b) => b.dot - a.dot);
  for (const item of polyMids) {
    candidates.push(item.coord);
  }

  // Most front-facing outer-ring vertex on rendered polygons (handles zoomed-in RU near Moscow).
  let bestVertex: LngLat | null = null;
  let bestVertexDot = -Infinity;
  for (const poly of projected.sourcePolygons) {
    const outer = poly.rings[0];
    if (!outer) continue;
    const stride = Math.max(1, Math.floor(outer.length / 32));
    for (let i = 0; i < outer.length; i += stride) {
      const pt = outer[i];
      const dot = dotWithCenter(pt[0], pt[1], centerVec);
      if (dot > bestVertexDot) {
        bestVertexDot = dot;
        bestVertex = pt;
      }
    }
  }
  if (bestVertex) {
    candidates.push(bestVertex);
  }

  return candidates;
}

function applyCountryPatternTransform(
  pattern: CanvasPattern,
  country: CountryGeometry,
  projected: ProjectedCountry,
  projector: GlobeProjector,
  centerLng: number,
  centerLat: number,
  centerVec: [number, number, number],
  horizonCos: number,
  zoom: number
): void {
  if (
    typeof pattern.setTransform !== 'function' ||
    typeof DOMMatrix === 'undefined'
  ) {
    return;
  }

  const [west, south, east, north] = country.mainlandBbox;
  const spanDeg = Math.max(Math.abs(east - west), Math.abs(north - south));
  const refDeg = Math.max(0.25, Math.min(24, spanDeg * 0.45));
  const scale = refDeg / FOIL_TILE_SIZE;
  const stepLat = zoom >= 6 ? 0.25 : 1.0;
  const anchorMarginCos = Math.min(0.999, horizonCos + 0.04);

  const candidates = collectPatternAnchors(country, projected, centerVec);

  for (const [anchorLng, anchorLat] of candidates) {
    if (!Number.isFinite(anchorLng) || !Number.isFinite(anchorLat)) continue;
    if (
      !isLocationVisible(
        projector,
        anchorLng,
        anchorLat,
        centerLng,
        centerLat,
        horizonCos
      )
    ) {
      continue;
    }
    if (dotWithCenter(anchorLng, anchorLat, centerVec) < anchorMarginCos) {
      continue;
    }

    const northSign = anchorLat > 80 ? -1 : 1;
    const northLat = anchorLat + northSign * stepLat;
    const stepLon = stepLat / Math.max(0.2, Math.cos(anchorLat * DEG_TO_RAD));

    if (
      !isLocationVisible(
        projector,
        anchorLng + stepLon,
        anchorLat,
        centerLng,
        centerLat,
        horizonCos
      ) ||
      !isLocationVisible(
        projector,
        anchorLng,
        northLat,
        centerLng,
        centerLat,
        horizonCos
      )
    ) {
      continue;
    }

    const pOrigin = projector.project([anchorLng, anchorLat]);
    const pEast = projector.project([anchorLng + stepLon, anchorLat]);
    const pNorth = projector.project([anchorLng, northLat]);

    const a = ((pEast.x - pOrigin.x) / stepLat) * scale;
    const b = ((pEast.y - pOrigin.y) / stepLat) * scale;
    const c = (((pNorth.x - pOrigin.x) * northSign) / stepLat) * scale;
    const d = (((pNorth.y - pOrigin.y) * northSign) / stepLat) * scale;
    const e = pOrigin.x;
    const f = pOrigin.y;

    const det = a * d - b * c;
    const eastLen = Math.hypot(a, b);
    const northLen = Math.hypot(c, d);
    const maxLen = Math.max(eastLen, northLen);
    const minLen = Math.min(eastLen, northLen);

    if (
      !Number.isFinite(det) ||
      !Number.isFinite(e) ||
      !Number.isFinite(f) ||
      det >= -1e-6 ||
      minLen < PATTERN_MIN_SCALE ||
      maxLen > PATTERN_MAX_SCALE ||
      maxLen / minLen > PATTERN_MAX_ASPECT ||
      Math.abs(det) / (eastLen * northLen) < PATTERN_MIN_ORTHOGONALITY
    ) {
      continue;
    }

    pattern.setTransform(new DOMMatrix([a, b, c, d, e, f]));
    return;
  }

  // Reset cached pattern cleanly to screen-aligned identity when no valid front-cap basis exists.
  pattern.setTransform(new DOMMatrix());
}

function eraseStrokesOnScratch(
  scratchCtx: CanvasRenderingContext2D,
  strokes: readonly AtlasStroke[],
  projector: GlobeProjector,
  centerLng: number,
  centerLat: number,
  horizonCos: number
): void {
  scratchCtx.save();
  scratchCtx.globalCompositeOperation = 'destination-out';
  scratchCtx.lineCap = 'round';
  scratchCtx.lineJoin = 'round';
  scratchCtx.strokeStyle = '#000000';
  scratchCtx.fillStyle = '#000000';

  for (const stroke of strokes) {
    if (!Number.isFinite(stroke.r) || stroke.r <= 0 || stroke.p.length === 0) {
      continue;
    }

    // Split points into contiguous front-cap runs.
    const runs: LngLat[][] = [];
    let current: LngLat[] = [];
    for (let i = 0; i < stroke.p.length; i++) {
      const pt = stroke.p[i];
      if (
        isLocationVisible(
          projector,
          pt[0],
          pt[1],
          centerLng,
          centerLat,
          horizonCos
        )
      ) {
        current.push(pt);
      } else if (current.length > 0) {
        runs.push(current);
        current = [];
      }
    }
    if (current.length > 0) {
      runs.push(current);
    }

    for (const run of runs) {
      const mid = run[Math.floor(run.length / 2)];
      const pxRadius = screenRadiusForAngularDeg(projector, mid[0], mid[1], stroke.r);

      if (run.length === 1) {
        const pt = projector.project(run[0]);
        scratchCtx.beginPath();
        scratchCtx.arc(pt.x, pt.y, pxRadius, 0, Math.PI * 2);
        scratchCtx.fill();
      } else {
        scratchCtx.lineWidth = pxRadius * 2;
        scratchCtx.beginPath();
        const first = projector.project(run[0]);
        scratchCtx.moveTo(first.x, first.y);
        for (let i = 1; i < run.length; i++) {
          const next = projector.project(run[i]);
          scratchCtx.lineTo(next.x, next.y);
        }
        scratchCtx.stroke();
      }
    }
  }

  scratchCtx.restore();
}

function horizontalSpanAtPoint(
  projected: ProjectedCountry,
  px: number,
  py: number
): number {
  const xs: number[] = [];
  for (const poly of projected.polygons) {
    for (const ring of poly.rings) {
      const n = ring.length;
      if (n < 3) continue;
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const y1 = ring[j].y;
        const y2 = ring[i].y;
        if ((y1 > py) === (y2 > py)) continue;
        const x1 = ring[j].x;
        const x2 = ring[i].x;
        xs.push(x1 + ((py - y1) * (x2 - x1)) / (y2 - y1));
      }
    }
  }
  if (xs.length < 2) return 0;
  xs.sort((a, b) => a - b);
  for (let k = 0; k + 1 < xs.length; k += 2) {
    if (px >= xs[k] && px <= xs[k + 1]) {
      const leftRoom = px - xs[k];
      const rightRoom = xs[k + 1] - px;
      return Math.min(xs[k + 1] - xs[k], 2 * Math.min(leftRoom, rightRoom));
    }
  }
  return 0;
}

function drawEtchedFoilHint(
  ctx: CanvasRenderingContext2D,
  country: CountryGeometry,
  projected: ProjectedCountry,
  labelText: string,
  rubHintText: string,
  projector: GlobeProjector,
  isDark: boolean
): void {
  if (projected.maxY - projected.minY < MIN_ETCHED_HINT_HEIGHT_PX) {
    return;
  }

  const labelPt = projector.project(country.label);
  const availableWidth = horizontalSpanAtPoint(projected, labelPt.x, labelPt.y);
  if (availableWidth < MIN_ETCHED_HINT_WIDTH_PX) {
    return;
  }

  const titleSize = Math.round(Math.max(10, Math.min(14, availableWidth / 12)));
  const subSize = Math.round(Math.max(8, Math.min(11, titleSize * 0.77)));
  const maxTextWidth = Math.max(60, availableWidth - 16);
  const titleOffset = Math.round(titleSize * 0.46);
  const subOffset = Math.round(titleSize * 0.62);

  ctx.save();
  if (projected.fillPath) {
    ctx.clip(projected.fillPath, 'evenodd');
  } else {
    ctx.beginPath();
    traceProjectedRings(ctx, projected, false);
    ctx.clip('evenodd');
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const highlightColor = isDark
    ? 'rgba(255, 240, 190, 0.25)'
    : 'rgba(255, 248, 218, 0.42)';
  const inkColor = isDark ? 'rgba(62, 38, 6, 0.72)' : 'rgba(82, 52, 8, 0.64)';

  // Country name (bold)
  ctx.font = `600 ${titleSize}px "Instrument Sans Variable", system-ui, sans-serif`;
  ctx.fillStyle = highlightColor;
  ctx.fillText(labelText, labelPt.x, labelPt.y - titleOffset + 0.8, maxTextWidth);
  ctx.fillStyle = inkColor;
  ctx.fillText(labelText, labelPt.x, labelPt.y - titleOffset, maxTextWidth);

  // Subtle "rub here" subtitle
  if (rubHintText) {
    ctx.font = `500 ${subSize}px "Instrument Sans Variable", system-ui, sans-serif`;
    ctx.fillStyle = highlightColor;
    ctx.fillText(rubHintText, labelPt.x, labelPt.y + subOffset + 0.8, maxTextWidth);
    ctx.fillStyle = inkColor;
    ctx.fillText(rubHintText, labelPt.x, labelPt.y + subOffset, maxTextWidth);
  }

  ctx.restore();
}

function drawFoilCountries(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
  scaleX: number,
  scaleY: number,
  cssWidth: number,
  cssHeight: number,
  params: FoilRenderParams,
  centerLng: number,
  centerLat: number,
  centerVec: [number, number, number],
  horizonCos: number,
  clampCos: number,
  clampSin: number,
  zoom: number
): void {
  const entries: { code: string; alpha: number }[] = [];
  const seen = new Set<string>();

  for (const code of params.underFoilCodes) {
    if (seen.has(code)) continue;
    seen.add(code);
    const alpha = params.revealingAlphaByCode.get(code) ?? 1;
    if (alpha > 0.005) {
      entries.push({ code, alpha });
    }
  }

  for (const [code, alpha] of params.revealingAlphaByCode.entries()) {
    if (seen.has(code)) continue;
    seen.add(code);
    if (alpha > 0.005) {
      entries.push({ code, alpha });
    }
  }

  if (entries.length === 0) return;

  // Draw focused country last so its rim and etched hint sit cleanly on top.
  if (params.focusedUnderFoilCode) {
    const idx = entries.findIndex((e) => e.code === params.focusedUnderFoilCode);
    if (idx !== -1 && idx !== entries.length - 1) {
      const [focused] = entries.splice(idx, 1);
      entries.push(focused);
    }
  }

  let scratchCanvas: HTMLCanvasElement | null = null;
  let scratchCtx: CanvasRenderingContext2D | null = null;
  const fallbackFill = params.isDark ? FALLBACK_GOLD_DARK : FALLBACK_GOLD_LIGHT;
  const rimStroke = params.isDark ? RIM_STROKE_DARK : RIM_STROKE_LIGHT;

  for (const { code, alpha } of entries) {
    const country = params.dataset.byCode.get(code);
    if (!country) continue;

    const projected = projectCountry(
      country,
      params.projector,
      centerLng,
      centerLat,
      centerVec,
      horizonCos,
      clampCos,
      clampSin,
      cssWidth,
      cssHeight
    );
    if (!projected) continue;

    const strokes = params.strokesByCode.get(code);
    const hasStrokes = Boolean(strokes && strokes.length > 0);

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));

    if (hasStrokes) {
      if (!scratchCanvas) {
        scratchCanvas = getScratchCanvas(canvasWidth, canvasHeight);
        scratchCtx = scratchCanvas.getContext('2d');
      }

      if (scratchCtx && scratchCanvas) {
        const bx0 = Math.max(0, Math.floor(projected.minX * scaleX) - 2);
        const by0 = Math.max(0, Math.floor(projected.minY * scaleY) - 2);
        const bx1 = Math.min(canvasWidth, Math.ceil(projected.maxX * scaleX) + 2);
        const by1 = Math.min(canvasHeight, Math.ceil(projected.maxY * scaleY) + 2);
        const bw = bx1 - bx0;
        const bh = by1 - by0;

        if (bw > 0 && bh > 0) {
          scratchCtx.setTransform(1, 0, 0, 1, 0, 0);
          scratchCtx.clearRect(bx0, by0, bw, bh);
          scratchCtx.setTransform(scaleX, 0, 0, scaleY, 0, 0);

          const scratchPattern = getCachedPattern(scratchCtx, params.isDark);
          if (scratchPattern) {
            applyCountryPatternTransform(
              scratchPattern,
              country,
              projected,
              params.projector,
              centerLng,
              centerLat,
              centerVec,
              horizonCos,
              zoom
            );
          }

          scratchCtx.fillStyle = scratchPattern ?? fallbackFill;
          fillProjectedCountry(scratchCtx, projected);

          eraseStrokesOnScratch(
            scratchCtx,
            strokes!,
            params.projector,
            centerLng,
            centerLat,
            horizonCos
          );

          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.drawImage(scratchCanvas, bx0, by0, bw, bh, bx0, by0, bw, bh);
          ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);

          // Leave the dirty bbox clean for the next stroked country.
          scratchCtx.setTransform(1, 0, 0, 1, 0, 0);
          scratchCtx.clearRect(bx0, by0, bw, bh);
        }
      } else {
        const pattern = getCachedPattern(ctx, params.isDark);
        if (pattern) {
          applyCountryPatternTransform(
            pattern,
            country,
            projected,
            params.projector,
            centerLng,
            centerLat,
            centerVec,
            horizonCos,
            zoom
          );
        }
        ctx.fillStyle = pattern ?? fallbackFill;
        fillProjectedCountry(ctx, projected);
      }
    } else {
      // Zero strokes: fill directly onto main ctx without full-viewport scratch blit.
      const pattern = getCachedPattern(ctx, params.isDark);
      if (pattern) {
        applyCountryPatternTransform(
          pattern,
          country,
          projected,
          params.projector,
          centerLng,
          centerLat,
          centerVec,
          horizonCos,
          zoom
        );
      }
      ctx.fillStyle = pattern ?? fallbackFill;
      fillProjectedCountry(ctx, projected);
    }

    // Crisp dark-gold rim outline around outer rings.
    ctx.strokeStyle = rimStroke;
    ctx.lineWidth = code === params.focusedUnderFoilCode ? 1.75 : 1.25;
    ctx.lineJoin = 'round';
    strokeProjectedOuter(ctx, projected);

    // Etched foil hint when zoomed in enough and mostly un-scratched.
    const progress = params.progressByCode.get(code) ?? 0;
    const [lblLng, lblLat] = country.label;
    if (
      params.scratchableCodes.has(code) &&
      progress < 0.15 &&
      alpha > 0.5 &&
      isLocationVisible(
        params.projector,
        lblLng,
        lblLat,
        centerLng,
        centerLat,
        horizonCos
      )
    ) {
      const labelText = params.countryLabelByCode.get(code) ?? code;
      drawEtchedFoilHint(
        ctx,
        country,
        projected,
        labelText,
        params.rubHintText,
        params.projector,
        params.isDark
      );
    }

    ctx.restore();
  }
}

/**
 * Renders the full Atlas overlay frame:
 * 1. Over-trip routes and stop markers for scratched endpoints (solid in-country lines,
 *    dashed cross-border / over-ocean great-circle arcs, unclipped over land & sea).
 * 2. Country-locked plated-gold foil for UnderFoil and fading-out revealing countries
 *    drawn on top of routes, with destination-out stroke erasing, dark-gold rim outline,
 *    and etched hint copy.
 */
export function renderAtlasCanvas(
  canvas: HTMLCanvasElement,
  params: FoilRenderParams
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const dpr =
    typeof window !== 'undefined' && window.devicePixelRatio > 0
      ? window.devicePixelRatio
      : 1;

  let cssWidth: number;
  let cssHeight: number;
  let scaleX: number;
  let scaleY: number;

  if (canvas.clientWidth > 0 && canvas.clientHeight > 0) {
    cssWidth = canvas.clientWidth;
    cssHeight = canvas.clientHeight;
    // MapLibre sizes its backing store with Math.floor(pixelRatio * cssSize) and may
    // clamp the pixel ratio (maxCanvasSize / GL limits). Adopt its exact size when
    // available so the foil rasterizes on the same device-pixel grid as the map.
    const glCanvas =
      typeof params.projector.getCanvas === 'function'
        ? params.projector.getCanvas()
        : null;
    const glWidth = glCanvas ? glCanvas.width : 0;
    const glHeight = glCanvas ? glCanvas.height : 0;
    const hasGlSize =
      Number.isFinite(glWidth) &&
      Number.isFinite(glHeight) &&
      glWidth > 0 &&
      glHeight > 0;
    const targetW = hasGlSize ? glWidth : Math.max(1, Math.floor(cssWidth * dpr));
    const targetH = hasGlSize ? glHeight : Math.max(1, Math.floor(cssHeight * dpr));
    if (canvas.width !== targetW) canvas.width = targetW;
    if (canvas.height !== targetH) canvas.height = targetH;
    // The backing store is stretched over the CSS box, so the CSS px to device px
    // scale is backing / css per axis (not exactly the DPR at fractional ratios).
    scaleX = targetW / cssWidth;
    scaleY = targetH / cssHeight;
  } else {
    cssWidth = canvas.width;
    cssHeight = canvas.height;
    scaleX = 1;
    scaleY = 1;
  }

  if (cssWidth <= 0 || cssHeight <= 0) return;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);

  const center = params.projector.getCenter();
  const zoom = params.projector.getZoom();
  const centerVec = toUnitVec(center.lng, center.lat);
  const horizonCos = globeHorizonCos(
    zoom,
    center.lat,
    cssHeight,
    params.projector.transform?.cameraToCenterDistance
  );
  const clampCos = Math.min(0.9998, Math.max(0.0175, horizonCos + 0.004));
  const clampSin = Math.sqrt(Math.max(0, 1 - clampCos * clampCos));

  // Step A: Revealed routes and stop markers (drawn before gold foil so UnderFoil countries cover them).
  drawRevealedRoutes(
    ctx,
    params,
    center.lng,
    center.lat,
    horizonCos,
    cssWidth,
    cssHeight
  );

  // Step B: Country-locked plated-gold foil and erased strokes.
  drawFoilCountries(
    ctx,
    canvas.width,
    canvas.height,
    scaleX,
    scaleY,
    cssWidth,
    cssHeight,
    params,
    center.lng,
    center.lat,
    centerVec,
    horizonCos,
    clampCos,
    clampSin,
    zoom
  );
}
