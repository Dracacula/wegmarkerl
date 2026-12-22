import { RIBBON } from '../config/shell';
import { PAGE_W } from '../config/stage';

/** The page that is today: `left` or `right` of a spread, measured from the spine; `single` shows one page and is measured from its left edge. */
export type RibbonPlacement = 'left' | 'right' | 'single';

const pct = (units: number) => (units / PAGE_W) * 100;
const round = (value: number) => Math.round(value * 100) / 100;
const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/** Horizontal extent of the phone ribbon's default tap target, in px from the page's left edge. */
export function phoneRibbonHit(pageWidth: number): { left: number; right: number } {
  const centre = pageWidth * RIBBON.phone.x;
  return { left: centre - RIBBON.phone.hit / 2, right: centre + RIBBON.phone.hit / 2 };
}

/** Where the ribbon may lie on each page of a spread: clear of the outer edge and of the spine fold. */
const RANGE = {
  left: { min: -pct(PAGE_W - RIBBON.edgePx), max: -pct(RIBBON.w + RIBBON.foldPx) },
  right: { min: pct(RIBBON.foldPx), max: pct(PAGE_W - RIBBON.edgePx - RIBBON.w) },
} as const;
const REST = { left: -pct(RIBBON.restPx + RIBBON.w), right: pct(RIBBON.restPx) } as const;

/** The saved position `x` (percent of a page from the spine, negative on the left page) as drawn: the same spot on whichever page is today. */
export function shownRibbonPct(x: number | undefined, placement: RibbonPlacement): number {
  if (placement === 'single') return x === undefined ? RIBBON.phone.x * 100 : x < 0 ? 100 + x : x;
  if (x === undefined) return round(REST[placement]);
  const onPage = placement === 'left' ? (x < 0 ? x : x - 100) : x < 0 ? 100 + x : x;
  return round(clamp(onPage, RANGE[placement].min, RANGE[placement].max));
}

/** The position to save after moving by `delta` percent; it never leaves the page that is today. */
export function movedRibbonX(x: number | undefined, placement: RibbonPlacement, delta: number): number {
  const shown = shownRibbonPct(x, placement) + delta;
  if (placement !== 'single') return round(clamp(shown, RANGE[placement].min, RANGE[placement].max));
  const onPage = clamp(shown, RIBBON.phone.edgePct, 100 - RIBBON.phone.edgePct);
  return round((x ?? 0) < 0 ? onPage - 100 : onPage);
}
