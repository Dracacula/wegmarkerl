import type { CountryGeometry } from '@/components/atlas/countriesData';
import { PLATE_LABEL, type MapPlatePalette } from '../../config/mapPlate';
import { alignLng, type PlatePoint, type PlateProjector, type PlateSize } from '../../domain/plateProjection';
import { labelsCollide, placeLabel, truncateLabel, type PlacedLabel } from './labelPlacement';

function measureLabel(ctx: CanvasRenderingContext2D, text: string): number {
  const measured = typeof ctx.measureText === 'function' ? ctx.measureText(text).width : 0;
  return Number.isFinite(measured) && measured > 0 ? measured : text.length * PLATE_LABEL.fallbackCharWidth;
}

function drawCasedText(ctx: CanvasRenderingContext2D, text: string, { x, y }: PlatePoint, palette: MapPlatePalette): void {
  if (typeof ctx.strokeText === 'function') {
    ctx.strokeStyle = palette.casing;
    ctx.lineWidth = PLATE_LABEL.casing;
    ctx.lineJoin = 'round';
    ctx.strokeText(text, x, y);
  }
  ctx.fillStyle = palette.ink;
  ctx.fillText(text, x, y);
}

export function drawStopLabels(
  ctx: CanvasRenderingContext2D,
  stops: readonly { title: string; point: PlatePoint }[],
  size: PlateSize,
  palette: MapPlatePalette
): void {
  ctx.font = PLATE_LABEL.font.stop;
  ctx.textBaseline = 'middle';

  const placed: PlacedLabel[] = [];
  for (const { title, point } of stops) {
    const text = truncateLabel(title, PLATE_LABEL.maxChars);
    if (!text) continue;
    const label = placeLabel(point, measureLabel(ctx, text), size);
    if (placed.some((other) => labelsCollide(label, other))) continue;
    placed.push(label);
    ctx.textAlign = label.align;
    drawCasedText(ctx, text, label, palette);
  }
}

export function drawCountryNames(
  ctx: CanvasRenderingContext2D,
  countries: readonly CountryGeometry[],
  names: ReadonlyMap<string, string>,
  projector: PlateProjector,
  palette: MapPlatePalette
): void {
  ctx.font = PLATE_LABEL.font.country;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const country of countries) {
    const name = names.get(country.code) ?? names.get(country.code.toUpperCase());
    if (!name) continue;
    const [lng, lat] = country.label;
    drawCasedText(ctx, name, projector.project(alignLng(lng, projector.centerX), lat), palette);
  }
}
