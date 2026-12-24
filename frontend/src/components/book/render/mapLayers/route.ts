import { PLATE_LINES, PLATE_STOP, type MapPlatePalette } from '../../config/mapPlate';
import { greatCircle, type GeoPoint, type PlatePoint, type PlateProjector } from '../../domain/plateProjection';

export interface RouteStop extends GeoPoint {
  title: string;
  countryCode: string | null;
  alignedLng: number;
  point: PlatePoint;
}

function inSameCountry(a: RouteStop, b: RouteStop): boolean {
  const code = a.countryCode?.trim().toUpperCase();
  return !!code && code === b.countryCode?.trim().toUpperCase();
}

function strokeSegments(ctx: CanvasRenderingContext2D, segments: readonly PlatePoint[][], dashed: boolean, palette: MapPlatePalette): void {
  if (segments.length === 0) return;
  const { route } = PLATE_LINES;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (typeof ctx.setLineDash === 'function') ctx.setLineDash(dashed ? [...route.dash] : []);
  if (dashed) ctx.globalAlpha = route.dashedAlpha;

  ctx.beginPath();
  for (const [first, ...rest] of segments) {
    ctx.moveTo(first.x, first.y);
    for (const point of rest) ctx.lineTo(point.x, point.y);
  }
  ctx.strokeStyle = palette.casing;
  ctx.lineWidth = route.casing;
  ctx.stroke();
  ctx.strokeStyle = palette.ink;
  ctx.lineWidth = route.ink;
  ctx.stroke();
  ctx.restore();
}

export function drawRoute(ctx: CanvasRenderingContext2D, stops: readonly RouteStop[], projector: PlateProjector, palette: MapPlatePalette): void {
  const inCountry: PlatePoint[][] = [];
  const crossBorder: PlatePoint[][] = [];
  stops.slice(1).forEach((to, i) => {
    const from = stops[i];
    if (inSameCountry(from, to)) inCountry.push([from.point, to.point]);
    else crossBorder.push(greatCircle(from, to, from.alignedLng).map((p) => projector.project(p.alignedLng, p.lat)));
  });
  strokeSegments(ctx, crossBorder, true, palette);
  strokeSegments(ctx, inCountry, false, palette);
}

export function drawStops(ctx: CanvasRenderingContext2D, stops: readonly RouteStop[], palette: MapPlatePalette): void {
  for (const { point } of stops) {
    ctx.beginPath();
    ctx.arc(point.x, point.y, PLATE_STOP.radius, 0, Math.PI * 2);
    ctx.fillStyle = palette.stop;
    ctx.fill();
    ctx.strokeStyle = palette.casing;
    ctx.lineWidth = PLATE_STOP.casing;
    ctx.stroke();
  }
}
