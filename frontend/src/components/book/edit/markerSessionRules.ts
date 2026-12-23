import { MARKER_NUDGE_PCT } from '../config/markers';
import type { JournalMarker, JournalMarkerKind } from '../domain/bookMarkers';
import type { BookLeaf } from '../domain/bookSequence';
import { createClientId } from '../domain/chapterDocument';
import { addTargetFor, newMarkerAt, type LeafSide } from '../domain/markerAdd';
import { nudgeMarker, spineSideOf, stickyHeightPct, type StickyBox } from '../domain/markerGeometry';
import type { SpineRules } from './markerDragRules';

interface DropContext {
  sequence: readonly BookLeaf[];
  pageIdOf(leaf: BookLeaf): string | undefined;
  sideOf(leafKey: string): LeafSide;
  place: SpineRules['place'];
}

/** The marker a tile dropped on a leaf makes; a sticky is centred under the pointer. */
export function droppedMarker(kind: JournalMarkerKind, leafKey: string, point: { x: number; y: number }, { sequence, pageIdOf, sideOf, place }: DropContext): JournalMarker | null {
  const leaf = sequence.find((candidate) => candidate.key === leafKey);
  const target = leaf && addTargetFor(kind, { right: leaf }, pageIdOf);
  if (!target) return null;
  const marker = newMarkerAt(kind, target.anchor, point, createClientId(), spineSideOf(sideOf(leafKey)));
  if (marker.kind !== 'sticky') return marker;
  const w = marker.w ?? 0;
  const placed = place({ x: point.x - w / 2, y: point.y - stickyHeightPct(w) / 2, w }, leafKey);
  return { ...marker, ...placed.box, anchor: placed.anchor ?? marker.anchor };
}

export function nudgedSticky(marker: JournalMarker, [dx, dy]: readonly [number, number], leafKey: string, place: SpineRules['place']): Partial<JournalMarker> {
  const box: StickyBox = { x: (marker.x ?? 0) + dx * MARKER_NUDGE_PCT, y: (marker.y ?? 0) + dy * MARKER_NUDGE_PCT, w: marker.w ?? 0 };
  const placed = place(box, leafKey);
  return { x: placed.box.x, y: placed.box.y, ...(placed.anchor && { anchor: placed.anchor }) };
}

export function nudgedEdgeMarker(marker: JournalMarker, [dx, dy]: readonly [number, number], settle: (marker: JournalMarker, dir?: 1 | -1) => JournalMarker): Partial<JournalMarker> {
  const patch = nudgeMarker(marker, dx, dy, MARKER_NUDGE_PCT);
  const dir = Math.sign(dx) as 1 | -1 | 0;
  return marker.kind === 'ribbon' && dir !== 0 ? { ...patch, offset: settle({ ...marker, ...patch }, dir).offset } : patch;
}
