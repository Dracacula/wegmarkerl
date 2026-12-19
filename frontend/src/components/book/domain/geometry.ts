import { ELEMENT_LIMITS, PAGE_H, PAGE_W } from '../config/stage';
import {
  DEFAULT_SIZE_BOUNDS,
  ELEMENT_SIZE_BOUNDS,
  NOTE_METRICS,
  PROPORTIONAL_CORNER_TYPES,
  ROTATION_SNAP_ANGLES,
  ROTATION_SNAP_THRESHOLD_DEG,
  type ElementSizeBounds,
} from '../config/editing';
import type { JournalElement, JournalElementType, NoteElement } from './chapterTypes';
import { clamp, clampReachable } from './elementSanitize';

export type CornerHandle = 'nw' | 'ne' | 'sw' | 'se';
export type EdgeHandle = 'n' | 'e' | 's' | 'w';

export interface ElementRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface PinchTwistDelta {
  scaleRatio: number;
  rotationDeltaDeg: number;
  centerDx: number;
  centerDy: number;
}

function round3(value: number): number {
  const rounded = Math.round(value * 1000) / 1000;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function getBounds(type?: JournalElementType): ElementSizeBounds {
  return type ? ELEMENT_SIZE_BOUNDS[type] : DEFAULT_SIZE_BOUNDS;
}

function clampPositionOnly(x: number, y: number, w: number, h: number): Point2D {
  return { x: round3(clampReachable(x, w)), y: round3(clampReachable(y, h)) };
}

/** Index of the page whose area holds the box's centre, or -1. `pages` are the visible pages in frame units; a page that is not on screen can never own an element. */
export function pageUnderCentre(topLeft: Point2D, size: { w: number; h: number }, pages: readonly ElementRect[]): number {
  if (pages.length === 0) return -1;
  const cx = topLeft.x + ((size.w / 100) * pages[0].w) / 2;
  const cy = topLeft.y + ((size.h / 100) * pages[0].h) / 2;
  return pages.findIndex((p) => cx >= p.x && cx < p.x + p.w && cy >= p.y && cy < p.y + p.h);
}

/** A frame point as a percentage of the page; negative or above 100 when it lies outside it. */
export function toPageSpace(point: Point2D, page: ElementRect): Point2D {
  return { x: round3(((point.x - page.x) / page.w) * 100), y: round3(((point.y - page.y) / page.h) * 100) };
}

/** Moves never resize: only the position is pulled back to where the server accepts it. */
export function clampMove(rect: ElementRect): ElementRect {
  return { ...rect, ...clampPositionOnly(rect.x, rect.y, rect.w, rect.h) };
}

/** Resize clamp: per-type size bounds, then the server's reachability rule for the position. */
export function clampElementToPage(rect: ElementRect, type?: JournalElementType): ElementRect {
  const bounds = getBounds(type);
  const w = round3(clamp(rect.w, bounds.minW, bounds.maxW));
  const h = round3(clamp(rect.h, bounds.minH, bounds.maxH));
  const pos = clampPositionOnly(rect.x, rect.y, w, h);
  return { x: pos.x, y: pos.y, w, h };
}

export function applyDrag<T extends JournalElement>(el: T, dxPct: number, dyPct: number): T {
  return { ...el, ...clampMove({ x: el.x + dxPct, y: el.y + dyPct, w: el.w, h: el.h }) };
}

/** Corners scale around the opposite corner; proportional types keep their ratio, notes also scale their font. */
export function applyCornerResize<T extends JournalElement>(
  el: T,
  handle: CornerHandle,
  dxPct: number,
  dyPct: number,
): T {
  const bounds = getBounds(el.type);
  const signX = handle === 'ne' || handle === 'se' ? 1 : -1;
  const signY = handle === 'sw' || handle === 'se' ? 1 : -1;
  const anchorX = signX === 1 ? el.x : el.x + el.w;
  const anchorY = signY === 1 ? el.y : el.y + el.h;
  const startW = Math.max(el.w, 0.001);
  const startH = Math.max(el.h, 0.001);

  let newW: number;
  let newH: number;
  if (PROPORTIONAL_CORNER_TYPES.has(el.type)) {
    const ratioW = (startW + signX * dxPct) / startW;
    const ratioH = (startH + signY * dyPct) / startH;
    const rawScale = Math.abs(ratioW - 1) >= Math.abs(ratioH - 1) ? ratioW : ratioH;
    const minScale = Math.max(bounds.minW / startW, bounds.minH / startH);
    const maxScale = Math.min(bounds.maxW / startW, bounds.maxH / startH);
    if (minScale <= maxScale) {
      const scale = clamp(rawScale, minScale, maxScale);
      newW = round3(startW * scale);
      newH = round3(startH * scale);
    } else {
      newW = round3(clamp(startW * rawScale, bounds.minW, bounds.maxW));
      newH = round3(clamp(startH * rawScale, bounds.minH, bounds.maxH));
    }
  } else {
    newW = round3(clamp(startW + signX * dxPct, bounds.minW, bounds.maxW));
    newH = round3(clamp(startH + signY * dyPct, bounds.minH, bounds.maxH));
  }

  const pos = clampPositionOnly(
    signX === 1 ? anchorX : anchorX - newW,
    signY === 1 ? anchorY : anchorY - newH,
    newW,
    newH,
  );
  const next = { ...el, x: pos.x, y: pos.y, w: newW, h: newH };
  if (next.type === 'note') {
    next.fontScale = round3(
      clamp(next.fontScale * (newW / startW), ELEMENT_LIMITS.fontScaleMin, ELEMENT_LIMITS.fontScaleMax),
    );
  }
  return next;
}

/** Edge handles change the box only; the font scale stays. */
export function applyNoteEdgeResize(
  el: NoteElement,
  handle: EdgeHandle,
  dxPct: number,
  dyPct: number,
): NoteElement {
  const bounds = ELEMENT_SIZE_BOUNDS.note;
  let { x, y, w, h } = el;
  switch (handle) {
    case 'e':
      w = round3(clamp(el.w + dxPct, bounds.minW, bounds.maxW));
      break;
    case 'w':
      w = round3(clamp(el.w - dxPct, bounds.minW, bounds.maxW));
      x = el.x + el.w - w;
      break;
    case 's':
      h = round3(clamp(el.h + dyPct, bounds.minH, bounds.maxH));
      break;
    case 'n':
      h = round3(clamp(el.h - dyPct, bounds.minH, bounds.maxH));
      y = el.y + el.h - h;
      break;
  }
  const pos = clampPositionOnly(x, y, w, h);
  return { ...el, x: pos.x, y: pos.y, w, h };
}

/** One ruled note line as a page-height percentage. */
export function getNoteRuledLineHeightPct(fontScale: number): number {
  const scale = clamp(fontScale, ELEMENT_LIMITS.fontScaleMin, ELEMENT_LIMITS.fontScaleMax);
  return NOTE_METRICS.baseFontCqw * NOTE_METRICS.lineHeight * scale * (PAGE_W / PAGE_H);
}

/** Grows in whole ruled lines up to the bottom margin and never shrinks below the current height. */
export function computeNoteAutoGrowHeight(
  el: NoteElement,
  contentHeightPx: number,
  pageHeightPx: number,
): number {
  if (
    !Number.isFinite(contentHeightPx) ||
    !Number.isFinite(pageHeightPx) ||
    pageHeightPx <= 0 ||
    contentHeightPx <= 0
  ) {
    return el.h;
  }
  const requiredPct = (contentHeightPx / pageHeightPx) * 100;
  if (requiredPct <= el.h + 1e-4) return el.h;

  const lineStepPct = getNoteRuledLineHeightPct(el.fontScale);
  const grownH = el.h + Math.ceil((requiredPct - el.h) / lineStepPct) * lineStepPct;
  const maxAllowedH = Math.max(el.h, NOTE_METRICS.bottomMarginPct - el.y);
  return round3(Math.min(grownH, maxAllowedH));
}

export function normalizeAngle(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  let wrapped = ((((deg + 180) % 360) + 360) % 360) - 180;
  if (wrapped === -180 && deg > 0) wrapped = 180;
  return Object.is(wrapped, -0) ? 0 : round3(wrapped);
}

export function snapRotation(deg: number, disableSnap = false): number {
  const wrapped = normalizeAngle(deg);
  if (disableSnap) return wrapped;
  for (const target of ROTATION_SNAP_ANGLES) {
    if (Math.abs(wrapped - target) <= ROTATION_SNAP_THRESHOLD_DEG) return target;
  }
  return wrapped;
}

export function nudgeRotation(deg: number, delta: number): number {
  return normalizeAngle(deg + delta);
}

export function computePinchTwistDelta(
  p1Start: Point2D,
  p2Start: Point2D,
  p1Now: Point2D,
  p2Now: Point2D,
): PinchTwistDelta {
  const centerDx = round3((p1Now.x + p2Now.x) / 2 - (p1Start.x + p2Start.x) / 2);
  const centerDy = round3((p1Now.y + p2Now.y) / 2 - (p1Start.y + p2Start.y) / 2);
  const startDx = p2Start.x - p1Start.x;
  const startDy = p2Start.y - p1Start.y;
  const nowDx = p2Now.x - p1Now.x;
  const nowDy = p2Now.y - p1Now.y;
  const startDist = Math.hypot(startDx, startDy);
  const nowDist = Math.hypot(nowDx, nowDy);

  if (startDist < 1e-6) return { scaleRatio: 1, rotationDeltaDeg: 0, centerDx, centerDy };

  const startAngle = (Math.atan2(startDy, startDx) * 180) / Math.PI;
  const nowAngle = (Math.atan2(nowDy, nowDx) * 180) / Math.PI;
  return {
    scaleRatio: nowDist < 1e-6 ? 0 : round3(nowDist / startDist),
    rotationDeltaDeg: normalizeAngle(nowAngle - startAngle),
    centerDx,
    centerDy,
  };
}

function reorderElements(
  elements: readonly JournalElement[],
  elementId: string,
  move: (index: number, length: number) => number,
): JournalElement[] {
  if (elements.length === 0) return [];
  const ordered = elements
    .map((el, index) => ({ el, index }))
    .sort((a, b) => a.el.zIndex - b.el.zIndex || a.index - b.index)
    .map((entry) => entry.el);

  const currentIdx = ordered.findIndex((el) => el.id === elementId);
  if (currentIdx !== -1) {
    const targetIdx = clamp(move(currentIdx, ordered.length), 0, ordered.length - 1);
    if (targetIdx !== currentIdx) {
      const [moved] = ordered.splice(currentIdx, 1);
      ordered.splice(targetIdx, 0, moved);
    }
  }

  const zIndexById = new Map(ordered.map((el, idx) => [el.id, idx + 1]));
  return elements.map((el) => ({ ...el, zIndex: zIndexById.get(el.id) ?? el.zIndex }));
}

export function normalizeZIndices(elements: readonly JournalElement[]): JournalElement[] {
  return reorderElements(elements, '', (idx) => idx);
}

export function bringForward(elements: readonly JournalElement[], elementId: string): JournalElement[] {
  return reorderElements(elements, elementId, (idx) => idx + 1);
}

export function sendBackward(elements: readonly JournalElement[], elementId: string): JournalElement[] {
  return reorderElements(elements, elementId, (idx) => idx - 1);
}

export function bringToFront(elements: readonly JournalElement[], elementId: string): JournalElement[] {
  return reorderElements(elements, elementId, (_idx, len) => len - 1);
}

export function sendToBack(elements: readonly JournalElement[], elementId: string): JournalElement[] {
  return reorderElements(elements, elementId, () => 0);
}
