import type { CSSProperties } from 'react';
import { BOOK_FRAME, TABS } from '../config/shell';
import { PAGE_H, PAGE_W } from '../config/stage';
import type { LeafSide } from '../domain/markerAdd';
import { stickyHeightPct, edgeBox, type MarkerEdge } from '../domain/markerGeometry';
import type { ShownMarker } from '../domain/markerLooks';

/** By page side: cuts at the spine edge only, the other three sides stay open. */
export const SPINE_CLIP: Record<LeafSide, string> = { right: 'inset(-100% -100% -100% 0)', left: 'inset(-100% 0 -100% -100%)' };

const FAR = PAGE_W + PAGE_H;
/** The chapter tabs reach this far over the page's outer edge. */
const TAB_BITE = TABS.overlap - BOOK_FRAME.margin;
/** Everything past a page except over the spine and the page itself: what a covered marker shows. `bite` takes in the outer strip of the page too. */
const aroundPage = (side: LeafSide, bite: number): string =>
  side === 'right'
    ? `path("M0 ${-FAR} H${FAR} V${FAR} H0 V${PAGE_H} H${PAGE_W - bite} V0 H0 Z")`
    : `path("M${PAGE_W} ${-FAR} H${-FAR} V${FAR} H${PAGE_W} V${PAGE_H} H${bite} V0 H${PAGE_W} Z")`;
/** The same around the closed cover, which is a board margin larger and has round fore-edge corners. */
const AROUND_COVER = (() => {
  const { margin: m, radius: r } = BOOK_FRAME;
  const [right, bottom] = [PAGE_W + m, PAGE_H + m];
  return `path("M0 ${-FAR} H${FAR} V${FAR} H0 V${bottom} H${right - r} A${r} ${r} 0 0 0 ${right} ${bottom - r} V${r - m} A${r} ${r} 0 0 0 ${right - r} ${-m} H0 Z")`;
})();

/** `uncovered`: its page is on screen while pages turn, so it goes on over the chapter tabs without a gap. */
export const aroundClip = (side: LeafSide, { underCover, uncovered }: { underCover: boolean; uncovered: boolean }): string => (underCover ? AROUND_COVER : aroundPage(side, uncovered ? TAB_BITE : 0));

/** Where a marker lies on its page. */
export function markerBox(marker: ShownMarker): CSSProperties {
  if (marker.kind === 'sticky') {
    return { left: `${marker.x}%`, top: `${marker.y}%`, width: `${marker.w}%`, height: `${stickyHeightPct(marker.w ?? 0)}%`, transform: marker.rotation ? `rotate(${marker.rotation}deg)` : undefined };
  }
  const { x, y, w, h } = edgeBox(marker.kind, marker.edge as MarkerEdge, marker.offset ?? 50, marker.tail);
  return { left: x, top: y, width: w, height: h };
}
