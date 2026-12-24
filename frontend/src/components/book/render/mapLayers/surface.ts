import { PLATE_LINES, PLATE_VIEW, type MapPlatePalette } from '../../config/mapPlate';
import type { PlateSize } from '../../domain/plateProjection';

export interface PreparedCanvas extends PlateSize {
  ctx: CanvasRenderingContext2D;
}

function backingScale(renderScale: number): number {
  const dpr = typeof window !== 'undefined' && window.devicePixelRatio > 0 ? window.devicePixelRatio : 1;
  const extra = Number.isFinite(renderScale) && renderScale > 1 ? renderScale : 1;
  return Math.min(PLATE_VIEW.maxBackingScale, dpr * extra);
}

/** Writing a canvas size clears and reallocates it, even with the same value. */
function resizeCanvas(canvas: HTMLCanvasElement, width: number, height: number): void {
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
}

export function prepareCanvas(canvas: HTMLCanvasElement, renderScale = 1): PreparedCanvas | null {
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const laidOut = canvas.clientWidth > 0 && canvas.clientHeight > 0;
  const width = laidOut ? canvas.clientWidth : canvas.width;
  const height = laidOut ? canvas.clientHeight : canvas.height;
  if (width <= 0 || height <= 0) return null;

  const scale = laidOut ? backingScale(renderScale) : 1;
  if (laidOut) resizeCanvas(canvas, Math.round(width * scale), Math.round(height * scale));

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  return { ctx, width, height };
}

export function drawPlateBorder({ ctx, width, height }: PreparedCanvas, palette: MapPlatePalette): void {
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = PLATE_LINES.border;
  ctx.strokeRect(0.5, 0.5, width - 1, height - 1);
}
