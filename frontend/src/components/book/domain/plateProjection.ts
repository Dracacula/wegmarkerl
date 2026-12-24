import { PLATE_ARC, PLATE_VIEW } from '../config/mapPlate';

export interface PlatePoint {
  x: number;
  y: number;
}

export interface PlateSize {
  width: number;
  height: number;
}

export interface GeoPoint {
  latitude: number;
  longitude: number;
}

export interface AlignedPoint {
  alignedLng: number;
  lat: number;
}

export type GeoBox = readonly [west: number, south: number, east: number, north: number];

export interface PlateProjector {
  project(alignedLng: number, lat: number): PlatePoint;
  centerX: number;
  viewWest: number;
  viewEast: number;
  viewSouth: number;
  viewNorth: number;
}

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

export function alignLng(lng: number, refLng: number): number {
  const delta = ((((lng - refLng) % 360) + 540) % 360) - 180;
  return refLng + (delta === -180 && lng > refLng ? 180 : delta);
}

function mercatorYDeg(lat: number): number {
  const clamped = Math.max(-PLATE_VIEW.maxMercatorLat, Math.min(PLATE_VIEW.maxMercatorLat, lat));
  return Math.log(Math.tan(Math.PI / 4 + (clamped * DEG_TO_RAD) / 2)) * RAD_TO_DEG;
}

function inverseMercatorYDeg(yDeg: number): number {
  const lat = (2 * Math.atan(Math.exp(yDeg * DEG_TO_RAD)) - Math.PI / 2) * RAD_TO_DEG;
  return Math.max(-90, Math.min(90, lat));
}

/** A plain mean would put a trip over the antimeridian (RU, FJ) on the wrong side of the globe. */
function circularMeanLng(lngs: readonly number[]): number {
  let sinSum = 0;
  let cosSum = 0;
  for (const lng of lngs) {
    sinSum += Math.sin(lng * DEG_TO_RAD);
    cosSum += Math.cos(lng * DEG_TO_RAD);
  }
  if (Math.hypot(sinSum, cosSum) <= 1e-6) return lngs[0] ?? 0;
  return Math.atan2(sinSum, cosSum) * RAD_TO_DEG;
}

/** Each stop aligns to the one before it, or a route over the antimeridian jumps a full turn. */
function unwrapStops(stops: readonly GeoPoint[], refLng: number): number[] {
  let previous = refLng;
  return stops.map(({ longitude }) => (previous = alignLng(longitude, previous)));
}

function boxCorners([west, south, east, north]: GeoBox, refLng: number): AlignedPoint[] {
  const mid = alignLng((west + east) / 2, refLng);
  const halfSpan = Math.max(0, (east - west) / 2);
  return [
    { alignedLng: mid - halfSpan, lat: south },
    { alignedLng: mid + halfSpan, lat: north },
  ];
}

function spanOf(values: readonly number[]): { center: number; span: number } {
  const min = Math.min(...values);
  const max = Math.max(...values);
  return { center: (min + max) / 2, span: Math.max(PLATE_VIEW.minSpanDeg, max - min) };
}

function innerLength(length: number): number {
  const padding = Math.max(PLATE_VIEW.padding.min, length * PLATE_VIEW.padding.ratio);
  return Math.max(1, length - padding * 2);
}

export function fitPlate(
  boxes: readonly GeoBox[],
  stops: readonly GeoPoint[],
  { width, height }: PlateSize
): { projector: PlateProjector; stopLngs: number[] } {
  const refLng = circularMeanLng(
    boxes.length > 0 ? boxes.map(([west, , east]) => (west + east) / 2) : stops.map((stop) => stop.longitude)
  );
  const stopLngs = unwrapStops(stops, refLng);
  const points = [
    ...boxes.flatMap((box) => boxCorners(box, refLng)),
    ...stops.map((stop, i) => ({ alignedLng: stopLngs[i], lat: stop.latitude })),
  ];

  const x = spanOf(points.map((point) => point.alignedLng));
  const y = spanOf(points.map((point) => mercatorYDeg(point.lat)));
  const scale = Math.min(innerLength(width) / x.span, innerLength(height) / y.span);
  const halfViewX = width / 2 / scale;
  const halfViewY = height / 2 / scale;

  return {
    stopLngs,
    projector: {
      project: (alignedLng, lat) => ({
        x: width / 2 + (alignedLng - x.center) * scale,
        y: height / 2 - (mercatorYDeg(lat) - y.center) * scale,
      }),
      centerX: x.center,
      viewWest: x.center - halfViewX,
      viewEast: x.center + halfViewX,
      viewSouth: inverseMercatorYDeg(y.center - halfViewY),
      viewNorth: inverseMercatorYDeg(y.center + halfViewY),
    },
  };
}

type Vector = readonly [number, number, number];

function toVector({ latitude, longitude }: GeoPoint): Vector {
  const lat = latitude * DEG_TO_RAD;
  const lng = longitude * DEG_TO_RAD;
  return [Math.cos(lat) * Math.cos(lng), Math.cos(lat) * Math.sin(lng), Math.sin(lat)];
}

const clampUnit = (value: number) => Math.max(-1, Math.min(1, value));

export function greatCircle(from: GeoPoint, to: GeoPoint, fromAlignedLng: number): AlignedPoint[] {
  const start = { alignedLng: fromAlignedLng, lat: from.latitude };
  const a = toVector(from);
  const b = toVector(to);
  const omega = Math.acos(clampUnit(a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
  const sinOmega = Math.sin(omega);
  const steps = Math.min(PLATE_ARC.maxSteps, Math.ceil((omega * RAD_TO_DEG) / PLATE_ARC.stepDeg));

  if (steps <= 1 || Math.abs(sinOmega) < 1e-4) {
    return [start, { alignedLng: alignLng(to.longitude, fromAlignedLng), lat: to.latitude }];
  }

  const points = [start];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const weightA = Math.sin((1 - t) * omega) / sinOmega;
    const weightB = Math.sin(t * omega) / sinOmega;
    const [x, y, z] = a.map((value, axis) => weightA * value + weightB * b[axis]);
    points.push({
      alignedLng: alignLng(Math.atan2(y, x) * RAD_TO_DEG, points[i - 1].alignedLng),
      lat: Math.asin(clampUnit(z)) * RAD_TO_DEG,
    });
  }
  return points;
}
