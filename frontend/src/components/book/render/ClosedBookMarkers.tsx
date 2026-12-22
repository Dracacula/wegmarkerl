import { MARKER_FADE_MS } from '../config/markers';
import { BOOK_FRAME } from '../config/shell';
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
}

/** What peeks out of the closed book. It lies first in the frame, so the case and the cover hide all but the overhang, and takes no press. */
export function ClosedBookMarkers({ peeks, shown, offset }: ClosedBookMarkersProps) {
  return (
    <div
      data-testid="closed-book-markers"
      aria-hidden="true"
      className="pointer-events-none absolute isolate transition-[opacity,visibility] motion-reduce:transition-none"
      style={{ left: BOOK_FRAME.margin + offset, top: BOOK_FRAME.margin, width: PAGE_W, height: PAGE_H, clipPath: SPINE_CLIP.left, opacity: shown ? 1 : 0, visibility: shown ? 'visible' : 'hidden', transitionDuration: `${MARKER_FADE_MS}ms` }}
    >
      {peeks.map(({ marker, mirrored }) => (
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
