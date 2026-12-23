import { BOOK_SCALE_MAX, BOOK_SCALE_MIN, PAGE_H, PAGE_W, SPINE_W } from '../config/stage';
import { clamp } from './values';

export type BookMode = 'spread' | 'single';

export interface BookChrome {
  top: number;
  bottom: number;
  side: number;
  frameH?: number;
}

export function bookWidth(mode: BookMode): number {
  return mode === 'spread' ? 2 * PAGE_W + SPINE_W : PAGE_W;
}

export function computeBookScale(
  viewport: { w: number; h: number },
  mode: BookMode,
  chrome: BookChrome
): number {
  const availW = viewport.w - 2 * chrome.side;
  const availH = viewport.h - chrome.top - chrome.bottom;
  const fit = Math.min(availW / bookWidth(mode), availH / (PAGE_H + (chrome.frameH ?? 0)));
  return clamp(fit, BOOK_SCALE_MIN, BOOK_SCALE_MAX);
}
