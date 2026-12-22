import { MARKER_FADE_MS } from '../config/markers';
import { BOOK_FRAME, BOOK_LAYERS } from '../config/shell';
import { PAGE_H, PAGE_W } from '../config/stage';
import type { PeekMarker } from '../domain/markerPeek';
import { markerBox, SPINE_CLIP } from './markerBox';
import { RibbonVisual, StickyVisual, TabVisual } from './markers/MarkerVisual';

interface ClosedBookMarkersProps {
  peeks: readonly PeekMarker[];
  /** Only the closed front cover is on screen. */
  shown: boolean;
  /** Where the cover's page starts within the frame, past the margin. */
  offset: number;
  /** The sticky notes, which lie over the chapter tabs as in the open book; without it the edge markers, behind the case. */
  over?: boolean;
}

/** Everything past the spine except the cover itself, with its rounded fore-edge corners. */
const AROUND_COVER = (() => {
  const { margin: m, radius: r } = BOOK_FRAME;
  const [right, bottom, far] = [PAGE_W + m, PAGE_H + m, PAGE_W + PAGE_H];
  return `path("M0 ${-far} H${far} V${far} H0 V${bottom} H${right - r} A${r} ${r} 0 0 0 ${right} ${bottom - r} V${r - m} A${r} ${r} 0 0 0 ${right - r} ${-m} H0 Z")`;
})();

/** What peeks out of the closed book. Only the overhang shows, and it takes no press. */
export function ClosedBookMarkers({ peeks, shown, offset, over = false }: ClosedBookMarkersProps) {
  return (
    <div
      data-testid={over ? 'closed-book-stickies' : 'closed-book-markers'}
      aria-hidden="true"
      className="pointer-events-none absolute isolate transition-[opacity,visibility] motion-reduce:transition-none"
      style={{ left: BOOK_FRAME.margin + offset, top: BOOK_FRAME.margin, width: PAGE_W, height: PAGE_H, clipPath: over ? AROUND_COVER : SPINE_CLIP.left, zIndex: over ? BOOK_LAYERS.stickies : undefined, opacity: shown ? 1 : 0, visibility: shown ? 'visible' : 'hidden', transitionDuration: `${MARKER_FADE_MS}ms` }}
    >
      {peeks.filter(({ marker }) => (marker.kind === 'sticky') === over).map(({ marker, mirrored }) => (
        <div key={marker.id} data-peek-id={marker.id} className="absolute" style={markerBox(marker)}>
          {marker.kind === 'ribbon' ? (
            <RibbonVisual marker={marker} />
          ) : marker.kind === 'tab' ? (
            <TabVisual marker={marker} />
          ) : (
            <div className="absolute inset-0" style={mirrored ? { transform: 'scaleX(-1)' } : undefined}>
              <StickyVisual marker={marker} />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
