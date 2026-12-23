import { PLATE_LABEL } from '../../config/mapPlate';
import type { PlatePoint, PlateSize } from '../../domain/plateProjection';

export interface PlacedLabel extends PlatePoint {
  anchor: PlatePoint;
  align: 'left' | 'right';
  left: number;
  right: number;
}

const { edge, gap, minDistance, offset } = PLATE_LABEL;

export function truncateLabel(text: string, maxChars: number): string {
  const trimmed = text.trim();
  if (trimmed.length <= maxChars) return trimmed;
  return `${trimmed.slice(0, maxChars - 1).trimEnd()}...`;
}

export function placeLabel(anchor: PlatePoint, textWidth: number, { width, height }: PlateSize): PlacedLabel {
  const y = Math.max(edge.y, Math.min(height - edge.y, anchor.y + offset.y));
  if (anchor.x + offset.x + textWidth > width - edge.x) {
    const x = Math.max(edge.x + textWidth, Math.min(width - edge.x, anchor.x - offset.x));
    return { anchor, align: 'right', x, y, left: x - textWidth, right: x };
  }
  const x = Math.max(edge.x, Math.min(width - edge.x - textWidth, anchor.x + offset.x));
  return { anchor, align: 'left', x, y, left: x, right: x + textWidth };
}

export function labelsCollide(a: PlacedLabel, b: PlacedLabel): boolean {
  if (Math.hypot(a.anchor.x - b.anchor.x, a.anchor.y - b.anchor.y) < minDistance) return true;
  return Math.abs(a.y - b.y) < minDistance && a.left < b.right + gap && a.right > b.left - gap;
}
