import { NEW_MARKER } from '../config/markerKinds';
import type { JournalMarker, JournalMarkerAnchor, JournalMarkerKind } from './bookMarkers';
import type { BookLeaf } from './bookSequence';
import { MARKER_CATALOG } from './catalog';
import { clampOffset, clampSticky, slideEdgeMarker, stickyHeightPct, type EdgeKind, type LeafSide, type MarkerEdge } from './markerGeometry';
import { frontMatterOf } from './markerPlacement';

export type { LeafSide };

export interface AddTarget {
  anchor: JournalMarkerAnchor;
  side: LeafSide;
  leafKey: string;
}

export type MarkerLeafOf = (marker: JournalMarker) => string | undefined;

export const markersFull = (markers: readonly JournalMarker[]): boolean => markers.length >= MARKER_CATALOG.max;

function anchorFor(kind: JournalMarkerKind, leaf: BookLeaf, pageIdOf: (leaf: BookLeaf) => string | undefined): JournalMarkerAnchor | undefined {
  const front = frontMatterOf(leaf);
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

export function newMarker(kind: JournalMarkerKind, target: AddTarget, existing: readonly JournalMarker[], id: string, leafOf: MarkerLeafOf): JournalMarker {
  const onLeaf = existing.filter((m) => leafOf(m) === target.leafKey);
  return kind === 'sticky' ? stickyMarker(target, onLeaf, id) : edgeMarker(kind, target, onLeaf, id);
}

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
