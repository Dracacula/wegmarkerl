import type { CSSProperties } from 'react';
import type { JournalMarker } from '../domain/bookMarkers';
import { edgeBox, stickyHeightPct, type EdgeKind, type MarkerEdge } from '../domain/markerGeometry';

/** Cuts a leaf's markers at its spine edge only; the other three sides stay open. */
export const SPINE_CLIP = { left: 'inset(-100% -100% -100% 0)', right: 'inset(-100% 0 -100% -100%)' } as const;

/** Where a marker lies on its page. */
export function markerBox(marker: JournalMarker): CSSProperties {
  if (marker.kind === 'sticky') {
    return { left: `${marker.x}%`, top: `${marker.y}%`, width: `${marker.w}%`, height: `${stickyHeightPct(marker.w ?? 0)}%`, transform: marker.rotation ? `rotate(${marker.rotation}deg)` : undefined };
  }
  const { x, y, w, h } = edgeBox(marker.kind as EdgeKind, marker.edge as MarkerEdge, marker.offset ?? 50);
  return { left: x, top: y, width: w, height: h };
}
