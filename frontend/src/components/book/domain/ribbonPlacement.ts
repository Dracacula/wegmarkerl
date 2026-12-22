import { RIBBON } from '../config/shell';
import { PAGE_W } from '../config/stage';
import type { LeafSide } from './markerAdd';

const pct = (units: number) => (units / PAGE_W) * 100;
const round = (value: number) => Math.round(value * 100) / 100;
const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/** Where the ribbon may lie on each page: clear of the outer edge and of the spine fold. */
const RANGE = {
  left: { min: -pct(PAGE_W - RIBBON.edgePx), max: -pct(RIBBON.w + RIBBON.foldPx) },
  right: { min: pct(RIBBON.foldPx), max: pct(PAGE_W - RIBBON.edgePx - RIBBON.w) },
} as const;
const REST = { left: -pct(RIBBON.restPx + RIBBON.w), right: pct(RIBBON.restPx) } as const;

/** The saved position `x` (percent of a page from the spine, negative on the left page) as drawn: the same spot on whichever page is today. */
export function shownRibbonPct(x: number | undefined, side: LeafSide): number {
  if (x === undefined) return round(REST[side]);
  const onPage = side === 'left' ? (x < 0 ? x : x - 100) : x < 0 ? 100 + x : x;
  return round(clamp(onPage, RANGE[side].min, RANGE[side].max));
}

/** The position to save for a today ribbon drawn at `offset`, its centre in percent of the page. */
export const ribbonXAt = (offset: number, side: LeafSide): number => shownRibbonPct(offset - pct(RIBBON.w / 2) - (side === 'left' ? 100 : 0), side);

/** The position to save after moving by `delta` percent; it never leaves the page that is today. */
export function movedRibbonX(x: number | undefined, side: LeafSide, delta: number): number {
  return round(clamp(shownRibbonPct(x, side) + delta, RANGE[side].min, RANGE[side].max));
}
