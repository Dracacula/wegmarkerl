import type { CSSProperties } from 'react';
import { FIT_SHAPES, FIT_SIZES, PHOTO_FIT, type FitShape, type FitSize } from '../config/photoFit';
import { PAGE_MARGIN_PCT } from '../config/stage';
import type { ElementRect, Point2D } from './geometry';

/** How a photo sits in its frame. `x` and `y` are the share of the hidden part that lies left of and above the frame, so no value can leave a gap. */
export interface PhotoFit {
  x: number;
  y: number;
  zoom: number;
}

export interface Size {
  w: number;
  h: number;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const round = (value: number) => Math.round(value * 10_000) / 10_000;

export const centreFit = (): PhotoFit => ({ x: 0.5, y: 0.5, zoom: PHOTO_FIT.minZoom });

export function parsePhotoFit(raw: unknown): PhotoFit | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const { x, y, zoom } = raw as Record<string, unknown>;
  if (![x, y, zoom].every((n) => typeof n === 'number' && Number.isFinite(n))) return undefined;
  const fit = { x: round(clamp(x as number, 0, 1)), y: round(clamp(y as number, 0, 1)), zoom: round(clamp(zoom as number, PHOTO_FIT.minZoom, PHOTO_FIT.maxZoom)) };
  return fit.x === 0.5 && fit.y === 0.5 && fit.zoom === PHOTO_FIT.minZoom ? undefined : fit;
}

export function parsePhotoFits(raw: unknown): Record<string, PhotoFit> | undefined {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return undefined;
  const fits = Object.entries(raw).flatMap(([id, value]) => {
    const fit = parsePhotoFit(value);
    return fit ? [[id, fit] as const] : [];
  });
  return fits.length > 0 ? Object.fromEntries(fits.slice(-PHOTO_FIT.maxPerGallery)) : undefined;
}

/** The whole picture relative to its frame, in the frame's units. `ratio` is the photo's width over its height. */
export function pictureIn(frame: Size, ratio: number, fit: PhotoFit): Size & { left: number; top: number } {
  const w = Math.max(frame.w, frame.h * ratio) * fit.zoom;
  const h = Math.max(frame.h, frame.w / ratio) * fit.zoom;
  return { w, h, left: -fit.x * (w - frame.w) || 0, top: -fit.y * (h - frame.h) || 0 };
}

const NOTHING_HIDDEN = 1e-6;
const shareFor = (offset: number, hidden: number, current: number) => (hidden > NOTHING_HIDDEN ? clamp(-offset / hidden, 0, 1) : current);

export function panFit(frame: Size, ratio: number, fit: PhotoFit, dx: number, dy: number): PhotoFit {
  const p = pictureIn(frame, ratio, fit);
  return { ...fit, x: shareFor(p.left + dx, p.w - frame.w, fit.x), y: shareFor(p.top + dy, p.h - frame.h, fit.y) };
}

/** Zooms around a point of the frame, its centre by default. */
export function zoomFit(frame: Size, ratio: number, fit: PhotoFit, zoom: number, at: Point2D = { x: frame.w / 2, y: frame.h / 2 }): PhotoFit {
  const next = { ...fit, zoom: clamp(zoom, PHOTO_FIT.minZoom, PHOTO_FIT.maxZoom) };
  const before = pictureIn(frame, ratio, fit);
  const after = pictureIn(frame, ratio, next);
  const scale = next.zoom / fit.zoom;
  return {
    ...next,
    x: shareFor(at.x - (at.x - before.left) * scale, after.w - frame.w, fit.x),
    y: shareFor(at.y - (at.y - before.top) * scale, after.h - frame.h, fit.y),
  };
}

/** For an `object-fit: cover` image that fills its frame. The image box grows by the zoom and both it and the picture in it shift by the same share, so the photo's own size need not be known. */
export function fitImageStyle(fit: PhotoFit | undefined): CSSProperties | undefined {
  if (!fit) return undefined;
  const shift = (share: number) => `${round((-share * (fit.zoom - 1) * 100) / fit.zoom)}%`;
  return {
    width: `${fit.zoom * 100}%`,
    height: `${fit.zoom * 100}%`,
    maxWidth: 'none',
    objectPosition: `${fit.x * 100}% ${fit.y * 100}%`,
    transform: `translate(${shift(fit.x)}, ${shift(fit.y)})`,
  };
}

/** Width over height of a box given in page percent, as it looks on the page. */
export const boxRatio = ({ w, h }: Size): number => (w * PHOTO_FIT.pageRatio) / h;

export function boxFor(shape: FitShape, size: FitSize): Size {
  const w = PHOTO_FIT.textWidthPct * FIT_SIZES.find((s) => s.id === size)!.share;
  return withRatio(w, FIT_SHAPES.find((s) => s.id === shape)!.ratio);
}

const withRatio = (w: number, ratio: number): Size => ({ w: Math.round(w * 1000) / 1000, h: Math.round(((w * PHOTO_FIT.pageRatio) / ratio) * 1000) / 1000 });

/** The other half of a preset changed: a box sized by hand keeps its own shape or width for the part not picked. */
export function resizeBox(box: Size, change: { shape: FitShape } | { size: FitSize }): Size {
  if ('shape' in change) return withRatio(box.w, FIT_SHAPES.find((s) => s.id === change.shape)!.ratio);
  return withRatio(PHOTO_FIT.textWidthPct * FIT_SIZES.find((s) => s.id === change.size)!.share, boxRatio(box));
}

export function presetOf(box: Size): { shape?: FitShape; size?: FitSize } {
  const ratio = boxRatio(box);
  return {
    shape: FIT_SHAPES.find((s) => Math.abs(ratio / s.ratio - 1) <= PHOTO_FIT.ratioTolerance)?.id,
    size: FIT_SIZES.find((s) => Math.abs(PHOTO_FIT.textWidthPct * s.share - box.w) <= PHOTO_FIT.sizeTolerance)?.id,
  };
}

export function shapeNear(ratio: number): FitShape {
  const distance = (r: number) => Math.abs(Math.log(ratio / r));
  return FIT_SHAPES.reduce((best, s) => (distance(s.ratio) < distance(best.ratio) ? s : best)).id;
}

export function placeBox(from: ElementRect, size: Size): ElementRect {
  if (from.w === size.w && from.h === size.h) return from;
  const along = (start: number, was: number, now: number) => clamp(start + (was - now) / 2, PAGE_MARGIN_PCT, Math.max(PAGE_MARGIN_PCT, 100 - PAGE_MARGIN_PCT - now));
  return { x: along(from.x, from.w, size.w), y: along(from.y, from.h, size.h), ...size };
}

/** `photo` is the size of the file at hand, `widthPct` the width on the page. */
export function isBlurry(photo: Size, frameRatio: number, fit: PhotoFit, widthPct: number): boolean {
  const shown = photo.w * Math.min(1, PHOTO_FIT.pageImagePx / Math.max(photo.w, photo.h));
  const visible = shown / pictureIn({ w: 1, h: 1 / frameRatio }, photo.w / photo.h, fit).w;
  return visible < PHOTO_FIT.sharpTextWidthPx * (widthPct / PHOTO_FIT.textWidthPct);
}
