import { RIBBON } from '../config/shell';
import { PAGE_W } from '../config/stage';

/** `spread` is measured from the spine; `cover` and `single` show one page and are measured from its left edge. */
export type RibbonPlacement = 'spread' | 'cover' | 'single';

const pct = (units: number) => (units / PAGE_W) * 100;
const round = (value: number) => Math.round(value * 100) / 100;
const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/** Horizontal extent of the phone ribbon's default tap target, in px from the page's left edge. */
export function phoneRibbonHit(pageWidth: number): { left: number; right: number } {
  const centre = pageWidth * RIBBON.phone.x;
  return { left: centre - RIBBON.phone.hit / 2, right: centre + RIBBON.phone.hit / 2 };
}

/** The saved position `x` (percent of a page from the spine, negative on the left page) as the placement draws it. */
export function shownRibbonPct(x: number | undefined, placement: RibbonPlacement): number {
  if (x === undefined) return placement === 'single' ? RIBBON.phone.x * 100 : round(pct(RIBBON.restPx));
  return placement !== 'spread' && x < 0 ? 100 + x : x;
}

/** The position to save after moving by `delta` percent. `heading` is the way a nudge goes across the spine fold. */
export function movedRibbonX(x: number | undefined, placement: RibbonPlacement, delta: number, heading?: 1 | -1): number {
  const shown = shownRibbonPct(x, placement) + delta;
  if (placement !== 'spread') {
    const onPage = clamp(shown, RIBBON.phone.edgePct, 100 - RIBBON.phone.edgePct);
    return round((x ?? 0) < 0 ? onPage - 100 : onPage);
  }
  const next = clamp(shown, -pct(PAGE_W - RIBBON.edgePx), pct(PAGE_W - RIBBON.edgePx - RIBBON.w));
  const left = -pct(RIBBON.w + RIBBON.foldPx);
  const right = pct(RIBBON.foldPx);
  if (next <= left || next >= right) return round(next);
  const toLeft = heading ? heading < 0 : next - left < right - next;
  return round(toLeft ? left : right);
}
