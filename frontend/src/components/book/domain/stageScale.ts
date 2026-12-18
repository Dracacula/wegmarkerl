import { BOOK_SCALE_MAX, BOOK_SCALE_MIN, PAGE_H, PAGE_W, SPINE_W } from '../config/stage';

export type BookMode = 'spread' | 'single';

export interface BookChrome {
  top: number;
  bottom: number;
  /** Space reserved on each of the left and right sides. */
  side: number;
  /** Height the case adds above and below the pages; it scales with them. */
  frameH?: number;
}

export function bookWidth(mode: BookMode): number {
  return mode === 'spread' ? 2 * PAGE_W + SPINE_W : PAGE_W;
}

/** One scale for the whole book, so the page keeps its ratio at every viewport. */
export function computeBookScale(
  viewport: { w: number; h: number },
  mode: BookMode,
  chrome: BookChrome
): number {
  const availW = viewport.w - 2 * chrome.side;
  const availH = viewport.h - chrome.top - chrome.bottom;
  const fit = Math.min(availW / bookWidth(mode), availH / (PAGE_H + (chrome.frameH ?? 0)));
  return Math.min(BOOK_SCALE_MAX, Math.max(BOOK_SCALE_MIN, fit));
}
