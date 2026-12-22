import { MARKER_SIZES } from '../config/markers';
import { RIBBON } from '../config/shell';
import { PAGE_H, PAGE_W } from '../config/stage';
import type { JournalMarker } from './bookMarkers';
import type { LeafSide } from './markerAdd';
import { MARKER_CATALOG } from './catalog';

export type MarkerEdge = 'top' | 'right' | 'bottom' | 'left';
export type EdgeKind = keyof typeof MARKER_SIZES;
export interface StickyBox {
  x: number;
  y: number;
  w: number;
}
export interface StageBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

const { maxOverhangFraction, spineOverhangFraction, stage, sticky } = MARKER_CATALOG;
const DEG = Math.PI / 180;
const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));
const horizontalEdge = (edge: MarkerEdge): boolean => edge === 'top' || edge === 'bottom';

/** A sticky is square on the page: its height as a share of the page height. */
export const stickyHeightPct = (w: number): number => (w * stage.w) / stage.h;

/** The edge of a page that lies on the spine. */
export const spineSideOf = (pageSide: LeafSide): LeafSide => (pageSide === 'left' ? 'right' : 'left');

/**
 * The one overhang rule for stickies, as a share of the note's own width (height for the vertical axis).
 * Without `spineSide` both side edges get the spine allowance: a stored note carries no page side and must survive parsing.
 */
export function clampSticky({ x, y, w }: StickyBox, spineSide?: LeafSide): StickyBox {
  const width = clamp(w, sticky.minW, sticky.maxW);
  const height = stickyHeightPct(width);
  const sideways = (edge: LeafSide) => (spineSide === undefined || spineSide === edge ? spineOverhangFraction : maxOverhangFraction) * width;
  const overhangH = maxOverhangFraction * height;
  return {
    x: clamp(x, -sideways('left'), 100 + sideways('right') - width),
    y: clamp(y, -overhangH, 100 + overhangH - height),
    w: width,
  };
}

/** A note belongs to the page its centre is on. Pass the unclamped box: clamping stops the centre at the spine. */
export function crossSpine(box: StickyBox, pageSide: LeafSide): { side: LeafSide; box: StickyBox } | null {
  const centre = box.x + box.w / 2;
  if (pageSide === 'left' ? centre <= 100 : centre >= 0) return null;
  return { side: spineSideOf(pageSide), box: { ...box, x: box.x + (pageSide === 'left' ? -100 : 100) } };
}

/** Edge-marker extents on a page in stage px; the depth never overhangs by more than the cap allows. */
function extents(kind: 'tab', edge: MarkerEdge) {
  const { along, depth, overhang } = MARKER_SIZES[kind];
  const past = Math.min(overhang, maxOverhangFraction * depth);
  return horizontalEdge(edge) ? { w: along, h: depth, past, span: PAGE_W } : { w: depth, h: along, past, span: PAGE_H };
}

/** Offset is the marker's centre along the edge, in percent of the edge; the marker stays whole along it. */
export function clampOffset(kind: EdgeKind, edge: MarkerEdge, offset: number): number {
  const { along } = MARKER_SIZES[kind];
  const span = horizontalEdge(edge) ? PAGE_W : PAGE_H;
  const half = (along / 2 / span) * 100;
  return clamp(Number.isFinite(offset) ? offset : 50, half, 100 - half);
}

/** A ribbon runs over the whole page, from above its top edge to `tail` below its bottom edge. */
export function edgeBox(kind: EdgeKind, edge: MarkerEdge, offset: number, tail: number = RIBBON.tails[0]): StageBox {
  if (kind === 'ribbon') {
    const w = MARKER_SIZES.ribbon.along;
    return { x: (clampOffset(kind, 'top', offset) / 100) * PAGE_W - w / 2, y: -RIBBON.rise, w, h: RIBBON.rise + PAGE_H + tail };
  }
  const { w, h, past, span } = extents(kind, edge);
  const along = (clampOffset(kind, edge, offset) / 100) * span;
  switch (edge) {
    case 'top':
      return { x: along - w / 2, y: -past, w, h };
    case 'bottom':
      return { x: along - w / 2, y: PAGE_H - h + past, w, h };
    case 'left':
      return { x: -past, y: along - h / 2, w, h };
    case 'right':
      return { x: PAGE_W - w + past, y: along - h / 2, w, h };
  }
}

export function nearestEdge(point: { x: number; y: number }): MarkerEdge {
  const distance: Record<MarkerEdge, number> = {
    top: Math.abs(point.y),
    bottom: Math.abs(100 - point.y),
    left: Math.abs(point.x),
    right: Math.abs(100 - point.x),
  };
  return (Object.keys(distance) as MarkerEdge[]).reduce((best, edge) => (distance[edge] < distance[best] ? edge : best));
}

/** A ribbon always hangs from the top; a tab goes to the nearest edge. */
export const markerEdgeAt = (kind: EdgeKind, point: { x: number; y: number }): MarkerEdge => (kind === 'ribbon' ? 'top' : nearestEdge(point));

/** Where a dragged edge marker lands: on the edge nearest the pointer, at the pointer's place along it. */
export function slideEdgeMarker(kind: EdgeKind, point: { x: number; y: number }): { edge: MarkerEdge; offset: number } {
  const edge = markerEdgeAt(kind, point);
  return { edge, offset: clampOffset(kind, edge, horizontalEdge(edge) ? point.x : point.y) };
}

/** The bottom-right handle: pointer travel (screen px) is turned back through the rotation, and the note stays square. */
export function resizeSticky(start: StickyBox, rotationDeg: number, dxScreen: number, dyScreen: number, leafWidthPx: number, spineSide?: LeafSide): StickyBox {
  const r = rotationDeg * DEG;
  const local = (dxScreen * Math.cos(r) + dyScreen * Math.sin(r) + (-dxScreen * Math.sin(r) + dyScreen * Math.cos(r))) / 2;
  return clampSticky({ ...start, w: start.w + (local / leafWidthPx) * 100 }, spineSide);
}

/** The change one arrow press makes; edge markers only slide along their edge. */
export function nudgeMarker(marker: JournalMarker, dx: number, dy: number, step: number, spineSide?: LeafSide): Partial<JournalMarker> {
  if (marker.kind === 'sticky') {
    const { x, y } = clampSticky({ x: (marker.x ?? 0) + dx * step, y: (marker.y ?? 0) + dy * step, w: marker.w ?? sticky.minW }, spineSide);
    return { x, y };
  }
  const edge = marker.edge as MarkerEdge;
  const delta = horizontalEdge(edge) ? dx : dy;
  return { offset: clampOffset(marker.kind as EdgeKind, edge, (marker.offset ?? 50) + delta * step) };
}
