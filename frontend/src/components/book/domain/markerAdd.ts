import { NEW_MARKER } from '../config/markerKinds';
import type { JournalMarker, JournalMarkerAnchor, JournalMarkerKind } from './bookMarkers';
import type { BookLeaf } from './bookSequence';
import { MARKER_CATALOG } from './catalog';
import { clampOffset, clampSticky, slideEdgeMarker, stickyHeightPct, type EdgeKind, type MarkerEdge } from './markerGeometry';

export type LeafSide = 'left' | 'right';

export interface AddTarget {
  anchor: JournalMarkerAnchor;
  /** Which leaf of the frame it is; the fore edge is the left edge of the left leaf and the right edge of the right leaf. */
  side: LeafSide;
  leafKey: string;
}

/** The leaf a stored marker is drawn on; markers sharing a leaf are stepped apart whatever their anchor. */
export type MarkerLeafOf = (marker: JournalMarker) => string | undefined;

const FRONT_MATTER_OF: Partial<Record<BookLeaf['kind'], string>> = { cover: 'cover', 'inside-cover': 'bookplate' };

export const markersFull = (markers: readonly JournalMarker[]): boolean => markers.length >= MARKER_CATALOG.max;

/** The anchor a marker of this kind can have on a leaf, or none: a ribbon or sticky needs a page, a tab may hang on a chapter that has none yet. */
function anchorFor(kind: JournalMarkerKind, leaf: BookLeaf, pageIdOf: (leaf: BookLeaf) => string | undefined): JournalMarkerAnchor | undefined {
  const front = FRONT_MATTER_OF[leaf.kind] ?? (leaf.kind === 'contents' && (leaf.pageIndex ?? 0) === 0 ? 'contents' : undefined);
  if (front) return { frontMatter: front };
  if (!leaf.tripId || leaf.kind === 'padding') return undefined;
  const pageId = pageIdOf(leaf);
  if (pageId !== undefined) return { chapterTripId: leaf.tripId, pageId };
  return kind === 'tab' ? { chapterTripId: leaf.tripId } : undefined;
}

const SIDE_ORDER: Record<JournalMarkerKind, readonly LeafSide[]> = {
  ribbon: ['right', 'left'],
  sticky: ['right', 'left'],
  tab: ['left', 'right'],
};

/** The page a tap adds to: the right leaf of the frame, else the left one; a tab prefers the left, since the chapter tabs fill the right fore edge. */
export function addTargetFor(
  kind: JournalMarkerKind,
  view: { left?: BookLeaf; right?: BookLeaf },
  pageIdOf: (leaf: BookLeaf) => string | undefined
): AddTarget | undefined {
  for (const side of SIDE_ORDER[kind]) {
    const leaf = view[side];
    const anchor = leaf && anchorFor(kind, leaf, pageIdOf);
    if (anchor) return { anchor, side, leafKey: leaf.key };
  }
  return undefined;
}

/** The first of the kind's start spots (then one step on, and so on) that no marker of the page holds; the start spot again when all are taken. */
function freeSpot(candidates: readonly number[], taken: readonly number[], gap: number): number {
  return candidates.find((c) => taken.every((t) => Math.abs(t - c) >= gap)) ?? candidates[0];
}

function edgeOffset(kind: EdgeKind, edge: MarkerEdge, start: number, step: number, taken: readonly number[]): number {
  const candidates: number[] = [];
  for (let at = start; clampOffset(kind, edge, at) === at && candidates.length < 100; at += step) candidates.push(at);
  return freeSpot(candidates.length ? candidates : [clampOffset(kind, edge, start)], taken, Math.abs(step) * 0.75);
}

function edgeMarker(kind: 'ribbon' | 'tab', target: AddTarget, onLeaf: readonly JournalMarker[], id: string): JournalMarker {
  const near = onLeaf.filter((m) => m.kind === kind);
  const { anchor, side } = target;
  if (kind === 'ribbon') {
    const { edge, colour, fromOuter, step } = NEW_MARKER.ribbon;
    const dir = side === 'right' ? -1 : 1;
    const start = side === 'right' ? 100 - fromOuter : fromOuter;
    return { id, kind, anchor, edge, colour, offset: edgeOffset(kind, edge, start, dir * step, near.filter((m) => m.edge === edge).map((m) => m.offset ?? 0)) };
  }
  const { colour, text, along, step } = NEW_MARKER.tab;
  return { id, kind, anchor, edge: side, colour, text, offset: edgeOffset(kind, side, along, step, near.filter((m) => m.edge === side).map((m) => m.offset ?? 0)) };
}

function stickyMarker(target: AddTarget, onLeaf: readonly JournalMarker[], id: string): JournalMarker {
  const { tint, rotation, w, inset, y: startY, step } = NEW_MARKER.sticky;
  const x = target.side === 'right' ? 100 - inset - w : inset;
  const rows: number[] = [];
  for (let at = startY; at + stickyHeightPct(w) <= 100 - inset; at += step) rows.push(at);
  const taken = onLeaf.filter((m) => m.kind === 'sticky' && Math.abs((m.x ?? 0) - x) < step).map((m) => m.y ?? 0);
  return { id, kind: 'sticky', anchor: target.anchor, text: '', tint, rotation, w, x, y: freeSpot(rows, taken, step * 0.75) };
}

/** A marker for the tap path: on the fore edge of the target, stepped off any marker already there. */
export function newMarker(kind: JournalMarkerKind, target: AddTarget, existing: readonly JournalMarker[], id: string, leafOf: MarkerLeafOf): JournalMarker {
  const onLeaf = existing.filter((m) => leafOf(m) === target.leafKey);
  return kind === 'sticky' ? stickyMarker(target, onLeaf, id) : edgeMarker(kind, target, onLeaf, id);
}

/** A marker for the drag path: an edge marker snaps to the edge nearest the drop point (page %), a sticky is centred on it. */
export function newMarkerAt(kind: JournalMarkerKind, anchor: JournalMarkerAnchor, point: { x: number; y: number }, id: string, spineSide?: LeafSide): JournalMarker {
  if (kind === 'sticky') {
    const { tint, rotation, w } = NEW_MARKER.sticky;
    const { x, y } = clampSticky({ x: point.x - w / 2, y: point.y - stickyHeightPct(w) / 2, w }, spineSide);
    return { id, kind, anchor, text: '', tint, rotation, w, x, y };
  }
  const { edge, offset } = slideEdgeMarker(kind, point);
  const look = kind === 'ribbon' ? { colour: NEW_MARKER.ribbon.colour } : { colour: NEW_MARKER.tab.colour, text: NEW_MARKER.tab.text };
  return { id, kind, anchor, edge, offset, ...look };
}
