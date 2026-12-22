import type { CSSProperties } from 'react';
import { MARKER_FOLD_BLEED } from '../config/motion';
import { BOOK_FRAME } from '../config/shell';
import { PAGE_H, PAGE_W } from '../config/stage';
import type { LeafSide } from '../domain/markerAdd';
import { stickyHeightPct, edgeBox, type MarkerEdge } from '../domain/markerGeometry';
import type { PeekSide, ShownMarker } from '../domain/markerLooks';

/** By page side: cuts at the spine edge only, the other three sides stay open. */
export const SPINE_CLIP: Record<LeafSide, string> = { right: 'inset(-100% -100% -100% 0)', left: 'inset(-100% 0 -100% -100%)' };

const REACH = MARKER_FOLD_BLEED;
/** Everything past a page except over the spine and the page itself: what a covered marker shows. The chapter tabs start at the same edge. */
const aroundPage = (side: LeafSide): string =>
  side === 'right'
    ? `path("M0 ${-REACH} H${PAGE_W + REACH} V${PAGE_H + REACH} H0 V${PAGE_H} H${PAGE_W} V0 H0 Z")`
    : `path("M${PAGE_W} ${-REACH} H${-REACH} V${PAGE_H + REACH} H${PAGE_W} V${PAGE_H} H0 V0 H${PAGE_W} Z")`;
/** The same around the closed cover, which is a board margin larger and has round fore-edge corners. */
const AROUND_COVER = (() => {
  const { margin: m, radius: r } = BOOK_FRAME;
  const [right, bottom] = [PAGE_W + m, PAGE_H + m];
  return `path("M0 ${-REACH} H${PAGE_W + REACH} V${PAGE_H + REACH} H0 V${bottom} H${right - r} A${r} ${r} 0 0 0 ${right} ${bottom - r} V${r - m} A${r} ${r} 0 0 0 ${right - r} ${-m} H0 Z")`;
})();

/** Only what lies past one page edge, still cut at the spine. */
function pastEdge(side: LeafSide, edge: PeekSide): string {
  const inset = { top: -REACH, right: side === 'right' ? -REACH : 0, bottom: -REACH, left: side === 'left' ? -REACH : 0 };
  if (edge === 'top') inset.bottom = PAGE_H;
  if (edge === 'bottom') inset.top = PAGE_H;
  if (edge === 'left') inset.right = PAGE_W;
  if (edge === 'right') inset.left = PAGE_W;
  return `inset(${inset.top}px ${inset.right}px ${inset.bottom}px ${inset.left}px)`;
}
const NOTHING = 'inset(50%)';

/**
 * What a covered marker shows, given the page edges it reaches past. A rectangle wherever one is enough: over a turning page a
 * `path()` costs the browser a mask of its full size, drawn again on every turn.
 */
export function aroundClip(side: LeafSide, underCover: boolean, past: readonly PeekSide[]): string {
  if (underCover) return AROUND_COVER;
  if (past.length === 0) return NOTHING;
  return past.length === 1 ? pastEdge(side, past[0]) : aroundPage(side);
}

/** Where a marker lies on its page. */
export function markerBox(marker: ShownMarker): CSSProperties {
  if (marker.kind === 'sticky') {
    return { left: `${marker.x}%`, top: `${marker.y}%`, width: `${marker.w}%`, height: `${stickyHeightPct(marker.w ?? 0)}%`, transform: marker.rotation ? `rotate(${marker.rotation}deg)` : undefined };
  }
  const { x, y, w, h } = edgeBox(marker.kind, marker.edge as MarkerEdge, marker.offset ?? 50, marker.tail);
  return { left: x, top: y, width: w, height: h };
}
