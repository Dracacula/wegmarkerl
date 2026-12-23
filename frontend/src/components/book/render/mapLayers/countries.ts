import type { CountryGeometry, CountryPolygon } from '@/components/atlas/countriesData';
import { PLATE_LINES, type MapPlatePalette } from '../../config/mapPlate';
import { alignLng, type GeoBox, type PlateProjector } from '../../domain/plateProjection';

interface CountryPaint {
  fill: string;
  stroke: string;
  lineWidth: number;
}

const WORLD_COPIES = [0, -360, 360] as const;

function isInViewLat([, south, , north]: GeoBox, projector: PlateProjector): boolean {
  return north >= projector.viewSouth && south <= projector.viewNorth;
}

function visibleCopies([west, , east]: GeoBox, projector: PlateProjector): number[] {
  const mid = alignLng((west + east) / 2, projector.centerX);
  const halfSpan = Math.max(0, (east - west) / 2);
  return WORLD_COPIES.map((shift) => mid + shift).filter(
    (copy) => copy + halfSpan >= projector.viewWest && copy - halfSpan <= projector.viewEast
  );
}

function tracePolygon(ctx: CanvasRenderingContext2D, polygon: CountryPolygon, mid: number, projector: PlateProjector): boolean {
  const rings = polygon.rings.filter((ring) => ring.length >= 3);
  for (const ring of rings) {
    ring.forEach(([lng, lat], i) => {
      if (!Number.isFinite(lng) || !Number.isFinite(lat)) return;
      const { x, y } = projector.project(alignLng(lng, mid), lat);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
  }
  return rings.length > 0;
}

function drawCountry(ctx: CanvasRenderingContext2D, country: CountryGeometry, projector: PlateProjector, paint: CountryPaint): void {
  if (!isInViewLat(country.bbox, projector)) return;

  let traced = false;
  ctx.beginPath();
  for (const polygon of country.polygons) {
    if (!isInViewLat(polygon.bbox, projector)) continue;
    for (const mid of visibleCopies(polygon.bbox, projector)) {
      traced = tracePolygon(ctx, polygon, mid, projector) || traced;
    }
  }
  if (!traced) return;

  ctx.fillStyle = paint.fill;
  ctx.fill('evenodd');
  ctx.strokeStyle = paint.stroke;
  ctx.lineWidth = paint.lineWidth;
  ctx.lineJoin = 'round';
  ctx.stroke();
}

export function drawCountries(
  ctx: CanvasRenderingContext2D,
  all: readonly CountryGeometry[],
  visited: readonly CountryGeometry[],
  projector: PlateProjector,
  palette: MapPlatePalette
): void {
  const visitedCodes = new Set(visited.map((country) => country.code.toUpperCase()));
  const neighbor = { fill: palette.neighborFill, stroke: palette.neighborStroke, lineWidth: PLATE_LINES.neighbor };
  for (const country of all) {
    if (!visitedCodes.has(country.code.toUpperCase())) drawCountry(ctx, country, projector, neighbor);
  }
  visited.forEach((country, i) =>
    drawCountry(ctx, country, projector, {
      fill: palette.countryFills[i % palette.countryFills.length],
      stroke: palette.countryStroke,
      lineWidth: PLATE_LINES.country,
    })
  );
}
