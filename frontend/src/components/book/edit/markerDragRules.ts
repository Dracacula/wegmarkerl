import { MARKER_DROP_SLACK_PX } from '../config/markerKinds';
import type { JournalMarker, JournalMarkerAnchor } from '../domain/bookMarkers';
import { MARKER_CATALOG } from '../domain/catalog';
import { normalizeAngle } from '../domain/geometry';
import type { LeafSide } from '../domain/markerAdd';
import { clampOffset, clampSticky, markerEdgeAt, resizeSticky, slideEdgeMarker, spineSideOf, type EdgeKind, type MarkerEdge, type StickyBox } from '../domain/markerGeometry';

export interface SpineRules {
  sideOf(leafKey: string): LeafSide;
  place(box: StickyBox, leafKey: string): { box: StickyBox; anchor?: JournalMarkerAnchor };
}

interface EdgeBase {
  edge: MarkerEdge;
  offset: number;
  pointer: { x: number; y: number };
}

export interface MarkerGrab {
  marker: JournalMarker;
  leafKey: string;
  leaf: DOMRect;
  centre: { x: number; y: number };
  start: { x: number; y: number };
  base: EdgeBase;
}

interface Pointer {
  clientX: number;
  clientY: number;
}

export interface MarkerStep {
  patch: Partial<JournalMarker>;
  /** Set when the marker jumped to another edge: later moves slide from there. */
  base?: EdgeBase;
}

export const leafPercent = (e: Pointer, leaf: DOMRect) => ({ x: ((e.clientX - leaf.left) / leaf.width) * 100, y: ((e.clientY - leaf.top) / leaf.height) * 100 });

export const edgeBase = (marker: JournalMarker, e: Pointer, leaf: DOMRect): EdgeBase => ({ edge: (marker.edge as MarkerEdge) ?? 'top', offset: marker.offset ?? 50, pointer: leafPercent(e, leaf) });

export function rotatedSticky({ centre }: MarkerGrab, e: Pointer): MarkerStep {
  const angle = (Math.atan2(e.clientX - centre.x, -(e.clientY - centre.y)) * 180) / Math.PI;
  const { minRotation, maxRotation } = MARKER_CATALOG.sticky;
  return { patch: { rotation: Math.min(maxRotation, Math.max(minRotation, normalizeAngle(angle))) } };
}

export function resizedSticky({ marker, leaf, leafKey, start }: MarkerGrab, e: Pointer, spine?: SpineRules): MarkerStep {
  const side = spine && spineSideOf(spine.sideOf(leafKey));
  const { x, y, w } = resizeSticky({ x: marker.x ?? 0, y: marker.y ?? 0, w: marker.w ?? 0 }, marker.rotation ?? 0, e.clientX - start.x, e.clientY - start.y, leaf.width, side);
  return { patch: { x, y, w } };
}

function movedSticky({ marker, leaf, leafKey, start }: MarkerGrab, e: Pointer, spine?: SpineRules): MarkerStep {
  const box = { x: (marker.x ?? 0) + ((e.clientX - start.x) / leaf.width) * 100, y: (marker.y ?? 0) + ((e.clientY - start.y) / leaf.height) * 100, w: marker.w ?? 0 };
  const placed = spine?.place(box, leafKey);
  return { patch: placed ? { ...placed.box, anchor: placed.anchor ?? marker.anchor } : clampSticky(box) };
}

function slidOnEdge({ marker, leaf, base }: MarkerGrab, e: Pointer): MarkerStep {
  const point = leafPercent(e, leaf);
  const kind = marker.kind as EdgeKind;
  const edge = markerEdgeAt(kind, point);
  if (edge !== base.edge) {
    const next = slideEdgeMarker(kind, point);
    return { patch: next, base: { ...next, pointer: point } };
  }
  const along = edge === 'top' || edge === 'bottom' ? point.x - base.pointer.x : point.y - base.pointer.y;
  return { patch: { edge, offset: clampOffset(kind, edge, base.offset + along) } };
}

export const movedMarker = (grab: MarkerGrab, e: Pointer, spine?: SpineRules): MarkerStep => (grab.marker.kind === 'sticky' ? movedSticky(grab, e, spine) : slidOnEdge(grab, e));

/** The first leaf the pointer is over, with some slack around its edges. */
export function leafUnder(leaves: Iterable<HTMLElement>, { clientX, clientY }: Pointer): { node: HTMLElement; box: DOMRect } | undefined {
  const slack = MARKER_DROP_SLACK_PX;
  for (const node of leaves) {
    const box = node.getBoundingClientRect();
    if (clientX < box.left - slack || clientX > box.right + slack || clientY < box.top - slack || clientY > box.bottom + slack) continue;
    return { node, box };
  }
  return undefined;
}
