import type { JournalStopDto, JournalTripDto } from '@/lib/types';
import type {
  CountriesDataset,
  CountryGeometry,
  CountryPolygon,
} from '@/components/atlas/countriesData';
import { createFoilPatternCanvas } from '@/components/atlas/foilRenderer';

export interface JournalMapPlateParams {
  dataset: CountriesDataset;
  trip: JournalTripDto;
  isDark: boolean;
  countryNames?: ReadonlyMap<string, string>;
  renderScale?: number;
}

export interface UnderFoilPageSheetParams {
  tripTitle: string;
  subtitle: string;
  isDark: boolean;
  renderScale?: number;
}

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const MAX_MERCATOR_LAT = 83;
const MIN_DEG_SPAN = 0.6;
const STOP_LABEL_MIN_DIST_PX = 14;
const MAX_STOP_LABEL_CHARS = 22;

const LIGHT_COUNTRY_FILLS = ['#1B5E4B', '#4F9A84'] as const;
const DARK_COUNTRY_FILLS = ['#3DAE8B', '#2A8268'] as const;

let cachedLightSheetTile: HTMLCanvasElement | null = null;
let cachedDarkSheetTile: HTMLCanvasElement | null = null;

export function resetJournalPlateRendererCaches(): void {
  cachedLightSheetTile = null;
  cachedDarkSheetTile = null;
}

function getCachedSheetFoilTile(isDark: boolean): HTMLCanvasElement {
  if (isDark) {
    if (!cachedDarkSheetTile) {
      cachedDarkSheetTile = createFoilPatternCanvas(true);
    }
    return cachedDarkSheetTile;
  }
  if (!cachedLightSheetTile) {
    cachedLightSheetTile = createFoilPatternCanvas(false);
  }
  return cachedLightSheetTile;
}

export interface PreparedCanvas {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
}

export function prepareCanvas(
  canvas: HTMLCanvasElement,
  renderScale = 1
): PreparedCanvas | null {
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const rawDpr =
    typeof window !== 'undefined' && window.devicePixelRatio > 0
      ? window.devicePixelRatio
      : 1;
  const safeRenderScale =
    Number.isFinite(renderScale) && renderScale > 1 ? renderScale : 1;
  const backingScale = Math.min(4, rawDpr * safeRenderScale);

  let cssWidth: number;
  let cssHeight: number;
  let effectiveScale: number;

  if (canvas.clientWidth > 0 && canvas.clientHeight > 0) {
    cssWidth = canvas.clientWidth;
    cssHeight = canvas.clientHeight;
    effectiveScale = backingScale;
    const targetW = Math.round(cssWidth * backingScale);
    const targetH = Math.round(cssHeight * backingScale);
    if (canvas.width !== targetW) canvas.width = targetW;
    if (canvas.height !== targetH) canvas.height = targetH;
  } else {
    cssWidth = canvas.width;
    cssHeight = canvas.height;
    effectiveScale = 1;
  }

  if (cssWidth <= 0 || cssHeight <= 0) return null;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(effectiveScale, 0, 0, effectiveScale, 0, 0);

  return { ctx, width: cssWidth, height: cssHeight };
}

function alignLng(lng: number, refLng: number): number {
  let delta = ((((lng - refLng) % 360) + 540) % 360) - 180;
  if (delta === -180 && lng - refLng > 0) {
    delta = 180;
  }
  return refLng + delta;
}

function mercatorYDeg(lat: number): number {
  const clamped = Math.max(-MAX_MERCATOR_LAT, Math.min(MAX_MERCATOR_LAT, lat));
  const rad = clamped * DEG_TO_RAD;
  return Math.log(Math.tan(Math.PI / 4 + rad / 2)) * RAD_TO_DEG;
}

function inverseMercatorYDeg(yDeg: number): number {
  const rad = yDeg * DEG_TO_RAD;
  const lat = (2 * Math.atan(Math.exp(rad)) - Math.PI / 2) * RAD_TO_DEG;
  return Math.max(-90, Math.min(90, lat));
}

function circularMeanLng(lngs: readonly number[]): number {
  if (lngs.length === 0) return 0;
  let sinSum = 0;
  let cosSum = 0;
  for (const lng of lngs) {
    const rad = lng * DEG_TO_RAD;
    sinSum += Math.sin(rad);
    cosSum += Math.cos(rad);
  }
  if (Math.hypot(sinSum, cosSum) <= 1e-6) {
    return lngs[0];
  }
  return Math.atan2(sinSum, cosSum) * RAD_TO_DEG;
}

interface FiniteStop {
  title: string;
  countryCode: string | null;
  latitude: number;
  longitude: number;
}

function isFiniteStop(stop: JournalStopDto): stop is FiniteStop {
  return (
    typeof stop.latitude === 'number' &&
    Number.isFinite(stop.latitude) &&
    Math.abs(stop.latitude) <= 90 &&
    typeof stop.longitude === 'number' &&
    Number.isFinite(stop.longitude)
  );
}

interface PlateProjector {
  project(alignedLng: number, lat: number): { x: number; y: number };
  centerX: number;
  viewWest: number;
  viewEast: number;
  viewSouth: number;
  viewNorth: number;
}

function tracePolygonPath(
  ctx: CanvasRenderingContext2D,
  poly: CountryPolygon,
  alignedPolyMid: number,
  projector: PlateProjector
): boolean {
  let drewAny = false;
  for (const ring of poly.rings) {
    if (ring.length < 3) continue;
    for (let i = 0; i < ring.length; i++) {
      const [rawLng, lat] = ring[i];
      if (!Number.isFinite(rawLng) || !Number.isFinite(lat)) continue;
      const vLng = alignLng(rawLng, alignedPolyMid);
      const pt = projector.project(vLng, lat);
      if (i === 0) {
        ctx.moveTo(pt.x, pt.y);
      } else {
        ctx.lineTo(pt.x, pt.y);
      }
    }
    ctx.closePath();
    drewAny = true;
  }
  return drewAny;
}

function drawCountryPolygons(
  ctx: CanvasRenderingContext2D,
  country: CountryGeometry,
  projector: PlateProjector,
  fillStyle: string | null,
  strokeStyle: string,
  lineWidth: number
): boolean {
  const [cWest, cSouth, cEast, cNorth] = country.bbox;
  if (cNorth < projector.viewSouth || cSouth > projector.viewNorth) {
    return false;
  }

  let drewAny = false;
  ctx.beginPath();

  for (const poly of country.polygons) {
    const [pWest, pSouth, pEast, pNorth] = poly.bbox;
    if (pNorth < projector.viewSouth || pSouth > projector.viewNorth) {
      continue;
    }

    const pMid = (pWest + pEast) / 2;
    const pHalfSpan = Math.max(0, (pEast - pWest) / 2);
    const baseMid = alignLng(pMid, projector.centerX);

    // Check base copy and +/-360 shifts in case of very wide plates.
    for (const shift of [0, -360, 360]) {
      const copyMid = baseMid + shift;
      const copyWest = copyMid - pHalfSpan;
      const copyEast = copyMid + pHalfSpan;
      if (copyEast < projector.viewWest || copyWest > projector.viewEast) {
        continue;
      }
      if (tracePolygonPath(ctx, poly, copyMid, projector)) {
        drewAny = true;
      }
    }
  }

  if (!drewAny) {
    // Keep cWest/cEast referenced for clarity; country bbox may be wider than individual polygons.
    void cWest;
    void cEast;
    return false;
  }

  if (fillStyle) {
    ctx.fillStyle = fillStyle;
    ctx.fill('evenodd');
  }
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = lineWidth;
  ctx.lineJoin = 'round';
  ctx.stroke();
  return true;
}

function measureLabelWidth(
  ctx: CanvasRenderingContext2D,
  text: string,
  fallbackCharWidth: number
): number {
  if (typeof ctx.measureText === 'function') {
    const measured = ctx.measureText(text).width;
    if (Number.isFinite(measured) && measured > 0) {
      return measured;
    }
  }
  return text.length * fallbackCharWidth;
}

function truncateLabel(text: string, maxChars: number): string {
  const trimmed = text.trim();
  if (trimmed.length <= maxChars) return trimmed;
  return `${trimmed.slice(0, maxChars - 1).trimEnd()}...`;
}

function sampleGreatCircleAligned(
  fromLng: number,
  fromLat: number,
  toLng: number,
  toLat: number,
  fromAlignedLng: number
): Array<{ alignedLng: number; lat: number }> {
  const rad = Math.PI / 180;
  const deg = 180 / Math.PI;
  const lat1 = fromLat * rad;
  const lon1 = fromLng * rad;
  const lat2 = toLat * rad;
  const lon2 = toLng * rad;

  const ax = Math.cos(lat1) * Math.cos(lon1);
  const ay = Math.cos(lat1) * Math.sin(lon1);
  const az = Math.sin(lat1);
  const bx = Math.cos(lat2) * Math.cos(lon2);
  const by = Math.cos(lat2) * Math.sin(lon2);
  const bz = Math.sin(lat2);

  const dot = Math.max(-1, Math.min(1, ax * bx + ay * by + az * bz));
  const omega = Math.acos(dot);
  const angleDeg = omega * deg;
  const steps = Math.max(1, Math.min(32, Math.ceil(angleDeg / 2.5)));
  const sinOmega = Math.sin(omega);

  if (steps <= 1 || omega < 1e-4 || Math.abs(sinOmega) < 1e-4) {
    return [
      { alignedLng: fromAlignedLng, lat: fromLat },
      { alignedLng: alignLng(toLng, fromAlignedLng), lat: toLat },
    ];
  }

  const pts: Array<{ alignedLng: number; lat: number }> = [
    { alignedLng: fromAlignedLng, lat: fromLat },
  ];
  let prevAligned = fromAlignedLng;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const wA = Math.sin((1 - t) * omega) / sinOmega;
    const wB = Math.sin(t * omega) / sinOmega;
    const x = wA * ax + wB * bx;
    const y = wA * ay + wB * by;
    const z = wA * az + wB * bz;
    const rawLng = Math.atan2(y, x) * deg;
    const lat = Math.asin(Math.max(-1, Math.min(1, z))) * deg;
    const aligned = alignLng(rawLng, prevAligned);
    prevAligned = aligned;
    pts.push({ alignedLng: aligned, lat });
  }
  return pts;
}

/**
 * Draws a self-contained archival trip map plate:
 * - Fitted trip countries from bundled dataset (antimeridian-safe)
 * - Neighboring country hairlines clipped to view bounds
 * - Route polyline (solid in-country, dashed great-circle arcs cross-border/over-ocean)
 * - Stop circle markers and edge-aware, collision-filtered stop name labels
 */
export function drawJournalMapPlate(
  canvas: HTMLCanvasElement,
  params: JournalMapPlateParams
): void {
  const prepared = prepareCanvas(canvas, params.renderScale);
  if (!prepared) return;

  const { ctx, width, height } = prepared;
  const { dataset, trip, isDark, countryNames } = params;

  // Archival paper/sea backdrop.
  ctx.fillStyle = isDark ? '#1B242B' : '#EFECE4';
  ctx.fillRect(0, 0, width, height);

  // Deduplicated trip countries present in the bundled outline dataset.
  const tripCountries: CountryGeometry[] = [];
  const tripCountryCodes = new Set<string>();
  for (const countryRef of trip.countries) {
    const upper = countryRef.code.trim().toUpperCase();
    if (!upper || tripCountryCodes.has(upper)) continue;
    const geom =
      dataset.byCode.get(countryRef.code) ?? dataset.byCode.get(upper);
    if (geom) {
      tripCountryCodes.add(geom.code.toUpperCase());
      tripCountries.push(geom);
    }
  }

  const finiteStops = trip.stops.filter(isFiniteStop);

  if (tripCountries.length === 0 && finiteStops.length === 0) {
    drawPlateBorder(ctx, width, height, isDark);
    return;
  }

  // Circular mean longitude keeps antimeridian-crossing trips (RU, FJ, Pacific) centered.
  const sampleLngs: number[] = [];
  for (const country of tripCountries) {
    const [west, , east] = country.mainlandBbox;
    sampleLngs.push((west + east) / 2);
  }
  if (sampleLngs.length === 0) {
    for (const stop of finiteStops) {
      sampleLngs.push(stop.longitude);
    }
  }
  const refLng = circularMeanLng(sampleLngs);

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  const includePoint = (alignedLng: number, lat: number): void => {
    const y = mercatorYDeg(lat);
    if (alignedLng < minX) minX = alignedLng;
    if (alignedLng > maxX) maxX = alignedLng;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  };

  for (const country of tripCountries) {
    const [west, south, east, north] = country.mainlandBbox;
    const mid = (west + east) / 2;
    const halfSpan = Math.max(0, (east - west) / 2);
    const alignedMid = alignLng(mid, refLng);
    includePoint(alignedMid - halfSpan, south);
    includePoint(alignedMid + halfSpan, north);
  }

  // Unwrap stops continuously near refLng so multi-stop routes never jump 360 deg.
  const unwrappedStops: Array<{
    stop: FiniteStop;
    alignedLng: number;
  }> = [];
  let prevStopLng = refLng;
  for (const stop of finiteStops) {
    const aligned = alignLng(stop.longitude, prevStopLng);
    prevStopLng = aligned;
    unwrappedStops.push({ stop, alignedLng: aligned });
    includePoint(aligned, stop.latitude);
  }

  // Ensure degenerate single-point bounds still render with sensible framing.
  if (maxX - minX < MIN_DEG_SPAN) {
    const cx = (minX + maxX) / 2;
    minX = cx - MIN_DEG_SPAN / 2;
    maxX = cx + MIN_DEG_SPAN / 2;
  }
  if (maxY - minY < MIN_DEG_SPAN) {
    const cy = (minY + maxY) / 2;
    minY = cy - MIN_DEG_SPAN / 2;
    maxY = cy + MIN_DEG_SPAN / 2;
  }

  const spanX = maxX - minX;
  const spanY = maxY - minY;
  const padX = Math.max(16, width * 0.14);
  const padY = Math.max(16, height * 0.14);
  const availW = Math.max(1, width - padX * 2);
  const availH = Math.max(1, height - padY * 2);
  const scale = Math.min(availW / spanX, availH / spanY);
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;

  const halfViewX = width / 2 / scale;
  const halfViewY = height / 2 / scale;
  const projector: PlateProjector = {
    project(alignedLng: number, lat: number) {
      return {
        x: width / 2 + (alignedLng - centerX) * scale,
        y: height / 2 - (mercatorYDeg(lat) - centerY) * scale,
      };
    },
    centerX,
    viewWest: centerX - halfViewX,
    viewEast: centerX + halfViewX,
    viewSouth: inverseMercatorYDeg(centerY - halfViewY),
    viewNorth: inverseMercatorYDeg(centerY + halfViewY),
  };

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, width, height);
  ctx.clip();

  // 1. Neighboring countries as faint hairlines.
  const neighborFill = isDark
    ? 'rgba(230, 236, 239, 0.045)'
    : 'rgba(21, 34, 43, 0.035)';
  const neighborStroke = isDark
    ? 'rgb(230 236 239 / 0.18)'
    : 'rgb(21 34 43 / 0.16)';
  for (const country of dataset.countries) {
    if (tripCountryCodes.has(country.code.toUpperCase())) continue;
    drawCountryPolygons(ctx, country, projector, neighborFill, neighborStroke, 0.75);
  }

  // 2. Trip countries in alternating Alpine Atlas forest green shades.
  const fills = isDark ? DARK_COUNTRY_FILLS : LIGHT_COUNTRY_FILLS;
  const tripBorder = isDark ? '#6FCBAA' : '#174F40';
  for (let i = 0; i < tripCountries.length; i++) {
    drawCountryPolygons(
      ctx,
      tripCountries[i],
      projector,
      fills[i % fills.length],
      tripBorder,
      1.25
    );
  }

  // 3. Project stops once for route, markers, and labels.
  const projectedStops = unwrappedStops.map(({ stop, alignedLng }) => ({
    stop,
    alignedLng,
    pt: projector.project(alignedLng, stop.latitude),
  }));

  const casingColor = isDark
    ? 'rgba(18, 25, 31, 0.92)'
    : 'rgba(255, 253, 248, 0.92)';
  const inkColor = isDark ? '#E6ECEF' : '#15222B';

  // 4. Route lines: solid in-country segments, dashed great-circle arcs across borders/oceans.
  if (projectedStops.length >= 2) {
    const inCountrySegments: Array<Array<{ x: number; y: number }>> = [];
    const crossBorderSegments: Array<Array<{ x: number; y: number }>> = [];

    for (let i = 0; i < projectedStops.length - 1; i++) {
      const a = projectedStops[i];
      const b = projectedStops[i + 1];
      const codeA = a.stop.countryCode?.trim().toUpperCase() ?? '';
      const codeB = b.stop.countryCode?.trim().toUpperCase() ?? '';
      const sameCountry = codeA !== '' && codeA === codeB;

      if (sameCountry) {
        inCountrySegments.push([a.pt, b.pt]);
      } else {
        const arc = sampleGreatCircleAligned(
          a.stop.longitude,
          a.stop.latitude,
          b.stop.longitude,
          b.stop.latitude,
          a.alignedLng
        );
        crossBorderSegments.push(
          arc.map((p) => projector.project(p.alignedLng, p.lat))
        );
      }
    }

    const strokeSegments = (
      segments: Array<Array<{ x: number; y: number }>>,
      dashed: boolean
    ): void => {
      if (segments.length === 0) return;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (typeof ctx.setLineDash === 'function') {
        ctx.setLineDash(dashed ? [5, 5] : []);
      }
      if (dashed) {
        ctx.globalAlpha = 0.88;
      }

      ctx.beginPath();
      for (const seg of segments) {
        ctx.moveTo(seg[0].x, seg[0].y);
        for (let k = 1; k < seg.length; k++) {
          ctx.lineTo(seg[k].x, seg[k].y);
        }
      }
      ctx.strokeStyle = casingColor;
      ctx.lineWidth = 3.5;
      ctx.stroke();

      ctx.strokeStyle = inkColor;
      ctx.lineWidth = 1.75;
      ctx.stroke();
      ctx.restore();
    };

    strokeSegments(crossBorderSegments, true);
    strokeSegments(inCountrySegments, false);
  }

  // 5. Stop circle markers.
  const markerFill = isDark ? '#E5A94C' : '#C97A16';
  for (const { pt } of projectedStops) {
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 3.5, 0, Math.PI * 2);
    ctx.fillStyle = markerFill;
    ctx.fill();
    ctx.strokeStyle = casingColor;
    ctx.lineWidth = 1.25;
    ctx.stroke();
  }

  // 6. Edge-aware, collision-filtered stop name labels.
  interface PlacedLabel {
    anchorX: number;
    anchorY: number;
    y: number;
    left: number;
    right: number;
  }
  const placedLabels: PlacedLabel[] = [];

  if (projectedStops.length > 0) {
    ctx.font = '600 10.5px "Plus Jakarta Sans Variable", system-ui, -apple-system, sans-serif';
    ctx.textBaseline = 'middle';

    for (const { stop, pt } of projectedStops) {
      const label = truncateLabel(stop.title, MAX_STOP_LABEL_CHARS);
      if (!label) continue;

      const textWidth = measureLabelWidth(ctx, label, 6);
      const offset = 7;
      const edgeMargin = 8;

      const nearRightEdge = pt.x + offset + textWidth > width - edgeMargin;
      const align: CanvasTextAlign = nearRightEdge ? 'right' : 'left';
      const rawLx = nearRightEdge ? pt.x - offset : pt.x + offset;
      const lx = nearRightEdge
        ? Math.max(edgeMargin + textWidth, Math.min(width - edgeMargin, rawLx))
        : Math.max(edgeMargin, Math.min(width - edgeMargin - textWidth, rawLx));
      const ly = Math.max(10, Math.min(height - 10, pt.y - 1));

      const left = align === 'right' ? lx - textWidth : lx;
      const right = align === 'right' ? lx : lx + textWidth;

      const overlaps = placedLabels.some(
        (prev) =>
          Math.hypot(pt.x - prev.anchorX, pt.y - prev.anchorY) <
            STOP_LABEL_MIN_DIST_PX ||
          (Math.abs(ly - prev.y) < STOP_LABEL_MIN_DIST_PX &&
            left < prev.right + 4 &&
            right > prev.left - 4)
      );
      if (overlaps) continue;

      ctx.textAlign = align;
      if (typeof ctx.strokeText === 'function') {
        ctx.strokeStyle = casingColor;
        ctx.lineWidth = 3;
        ctx.lineJoin = 'round';
        ctx.strokeText(label, lx, ly);
      }
      ctx.fillStyle = inkColor;
      ctx.fillText(label, lx, ly);

      placedLabels.push({
        anchorX: pt.x,
        anchorY: pt.y,
        y: ly,
        left,
        right,
      });
    }
  } else if (countryNames && countryNames.size > 0) {
    // Fallback country labels when a trip has countries without geocoded stops.
    ctx.font = '600 11px "Plus Jakarta Sans Variable", system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const country of tripCountries) {
      const name =
        countryNames.get(country.code) ??
        countryNames.get(country.code.toUpperCase());
      if (!name) continue;
      const [lng, lat] = country.label;
      const pt = projector.project(alignLng(lng, centerX), lat);
      if (typeof ctx.strokeText === 'function') {
        ctx.strokeStyle = casingColor;
        ctx.lineWidth = 3;
        ctx.strokeText(name, pt.x, pt.y);
      }
      ctx.fillStyle = inkColor;
      ctx.fillText(name, pt.x, pt.y);
    }
  }

  ctx.restore();
  drawPlateBorder(ctx, width, height, isDark);
}

function drawPlateBorder(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  isDark: boolean
): void {
  ctx.strokeStyle = isDark
    ? 'rgba(230, 236, 239, 0.14)'
    : 'rgba(21, 34, 43, 0.12)';
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, width - 1, height - 1);
}

function wrapTitleLines(
  ctx: CanvasRenderingContext2D,
  title: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const cleaned = title.trim();
  if (!cleaned || maxLines <= 0) return [];

  const words = cleaned.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (
      measureLabelWidth(ctx, candidate, 11) <= maxWidth ||
      current.length === 0
    ) {
      current = candidate;
      continue;
    }

    if (lines.length === maxLines - 1) {
      const remaining = `${current} ${words.slice(i).join(' ')}`;
      lines.push(truncateLabel(remaining, Math.max(12, Math.floor(maxWidth / 10))));
      current = '';
      break;
    }

    lines.push(current);
    current = word;
  }

  if (current && lines.length < maxLines) {
    lines.push(current);
  }

  return lines.slice(0, maxLines);
}

/**
 * Renders a full-page plated-gold sheet covering an under-foil trip page,
 * reusing the same brushed gold tile texture as the scratchable globe foil,
 * finished with a warm metallic vignette and debossed title + subtitle.
 */
export function drawUnderFoilPageSheet(
  canvas: HTMLCanvasElement,
  params: UnderFoilPageSheetParams
): void {
  const prepared = prepareCanvas(canvas, params.renderScale);
  if (!prepared) return;

  const { ctx, width, height } = prepared;
  const { tripTitle, subtitle, isDark } = params;

  // 1. Paint a seamless full-page plated-gold base and scale the shared foil texture across the sheet.
  const baseGrad = ctx.createLinearGradient(0, 0, width, height);
  if (isDark) {
    baseGrad.addColorStop(0.0, '#A8791E');
    baseGrad.addColorStop(0.2, '#D7B257');
    baseGrad.addColorStop(0.42, '#B68526');
    baseGrad.addColorStop(0.66, '#E2C068');
    baseGrad.addColorStop(0.86, '#B88729');
    baseGrad.addColorStop(1.0, '#9E7019');
  } else {
    baseGrad.addColorStop(0.0, '#C7922B');
    baseGrad.addColorStop(0.18, '#F6DF90');
    baseGrad.addColorStop(0.38, '#D19D33');
    baseGrad.addColorStop(0.62, '#F9E7A6');
    baseGrad.addColorStop(0.84, '#D9A73D');
    baseGrad.addColorStop(1.0, '#BE8923');
  }
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, width, height);

  const tile = getCachedSheetFoilTile(isDark);
  const pattern =
    typeof ctx.createPattern === 'function'
      ? ctx.createPattern(tile, 'repeat')
      : null;

  if (pattern) {
    if (
      typeof pattern.setTransform === 'function' &&
      typeof DOMMatrix === 'function' &&
      tile.width > 0 &&
      tile.height > 0
    ) {
      pattern.setTransform(
        new DOMMatrix().scale(width / tile.width, height / tile.height)
      );
    }
    ctx.save();
    ctx.globalAlpha = 0.65;
    ctx.fillStyle = pattern;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  // 2. Subtle diagonal metallic sheen + lighter center lift / warm edge vignette.
  const sheen = ctx.createLinearGradient(0, 0, width, height);
  sheen.addColorStop(0, 'rgba(255, 246, 208, 0.18)');
  sheen.addColorStop(0.5, 'rgba(255, 246, 208, 0.08)');
  sheen.addColorStop(1, isDark ? 'rgba(42, 24, 2, 0.16)' : 'rgba(96, 60, 10, 0.12)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, width, height);

  if (typeof ctx.createRadialGradient === 'function') {
    const radius = Math.hypot(width, height) * 0.58;
    const vignette = ctx.createRadialGradient(
      width * 0.5,
      height * 0.45,
      Math.min(width, height) * 0.18,
      width * 0.5,
      height * 0.5,
      radius
    );
    vignette.addColorStop(
      0,
      isDark ? 'rgba(255, 242, 190, 0.18)' : 'rgba(255, 248, 214, 0.16)'
    );
    vignette.addColorStop(
      0.65,
      isDark ? 'rgba(255, 236, 170, 0.04)' : 'rgba(255, 245, 204, 0.03)'
    );
    vignette.addColorStop(
      1,
      isDark ? 'rgba(38, 22, 2, 0.28)' : 'rgba(92, 58, 10, 0.20)'
    );
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, width, height);
  }

  // 3. Subtle inset double bookplate border.
  const outerInset = 14;
  const innerInset = 18;
  const highlightColor = isDark
    ? 'rgba(255, 236, 176, 0.34)'
    : 'rgba(255, 246, 210, 0.52)';
  const shadowColor = isDark
    ? 'rgba(42, 24, 2, 0.52)'
    : 'rgba(74, 45, 6, 0.42)';
  const inkColor = isDark
    ? 'rgba(34, 18, 0, 0.95)'
    : 'rgba(46, 26, 2, 0.94)';

  if (width > outerInset * 3 && height > outerInset * 3) {
    ctx.lineWidth = 1;
    ctx.strokeStyle = highlightColor;
    ctx.strokeRect(
      outerInset + 0.5,
      outerInset + 1.5,
      width - outerInset * 2 - 1,
      height - outerInset * 2 - 1
    );
    ctx.strokeStyle = shadowColor;
    ctx.strokeRect(
      outerInset + 0.5,
      outerInset + 0.5,
      width - outerInset * 2 - 1,
      height - outerInset * 2 - 1
    );
    ctx.strokeStyle = isDark
      ? 'rgba(54, 32, 4, 0.28)'
      : 'rgba(92, 58, 10, 0.24)';
    ctx.strokeRect(
      innerInset + 0.5,
      innerInset + 0.5,
      width - innerInset * 2 - 1,
      height - innerInset * 2 - 1
    );
  }

  // 4. Debossed tripTitle + ornamental hairline + subtitle.
  const cx = width / 2;
  const titleFontSize = width < 380 ? 19 : 22;
  const titleLineHeight = Math.round(titleFontSize * 1.28);
  const maxTextWidth = Math.max(80, width - 64);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `600 ${titleFontSize}px Georgia, "Times New Roman", serif`;

  const titleLines = wrapTitleLines(ctx, tripTitle, maxTextWidth, 3);
  const totalTitleHeight = titleLines.length * titleLineHeight;
  const blockCenterY = height * 0.46;
  const firstLineY =
    blockCenterY - totalTitleHeight / 2 + titleLineHeight / 2;

  const drawDebossedText = (text: string, x: number, y: number): void => {
    ctx.fillStyle = highlightColor;
    ctx.fillText(text, x, y + 1, maxTextWidth);
    ctx.fillStyle = shadowColor;
    ctx.fillText(text, x, y - 0.75, maxTextWidth);
    ctx.fillStyle = inkColor;
    ctx.fillText(text, x, y, maxTextWidth);
  };

  for (let i = 0; i < titleLines.length; i++) {
    drawDebossedText(titleLines[i], cx, firstLineY + i * titleLineHeight);
  }

  const ruleY =
    titleLines.length > 0
      ? firstLineY + (titleLines.length - 1) * titleLineHeight + titleLineHeight * 0.85
      : blockCenterY;
  const ruleHalfW = Math.min(44, width * 0.12);

  ctx.beginPath();
  ctx.moveTo(cx - ruleHalfW, ruleY + 1);
  ctx.lineTo(cx + ruleHalfW, ruleY + 1);
  ctx.strokeStyle = highlightColor;
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(cx - ruleHalfW, ruleY);
  ctx.lineTo(cx + ruleHalfW, ruleY);
  ctx.strokeStyle = shadowColor;
  ctx.lineWidth = 1;
  ctx.stroke();

  const cleanedSubtitle = subtitle.trim();
  if (cleanedSubtitle) {
    ctx.font = '600 11px "Plus Jakarta Sans Variable", system-ui, -apple-system, sans-serif';
    drawDebossedText(cleanedSubtitle.toUpperCase(), cx, ruleY + 20);
  }
}
