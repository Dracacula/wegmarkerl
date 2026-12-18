import { ELEMENT_LIMITS, PAGE_H, PAGE_W } from '../config/stage';
import { PROPORTIONAL_CORNER_TYPES } from '../config/editing';
import type { JournalElement, NoteElement } from './chapterTypes';
import {
  applyCornerResize,
  applyNoteEdgeResize,
  clampElementToPage,
  clampMove,
  computePinchTwistDelta,
  normalizeAngle,
  snapRotation,
  type CornerHandle,
  type EdgeHandle,
  type Point2D,
} from './geometry';
import { snapBox, type Guide, type ResizeEdges } from './snapGuides';

const DEG = Math.PI / 180;

/** Pointer deltas arrive in screen px; `scale` is screen px per stage px. The delta is turned back through the item's rotation so handles follow the item. */
export function resizeByHandle(
  el: JournalElement,
  handle: CornerHandle | EdgeHandle,
  dxScreen: number,
  dyScreen: number,
  scale: number,
  guides: readonly Guide[],
): { el: JournalElement; hits: Guide[] } {
  const rad = -el.rotation * DEG;
  const dx = dxScreen / scale;
  const dy = dyScreen / scale;
  const dxPct = ((dx * Math.cos(rad) - dy * Math.sin(rad)) / PAGE_W) * 100;
  const dyPct = ((dx * Math.sin(rad) + dy * Math.cos(rad)) / PAGE_H) * 100;
  const edge = handle.length === 1;
  let next: JournalElement = edge
    ? applyNoteEdgeResize(el as NoteElement, handle as EdgeHandle, dxPct, dyPct)
    : applyCornerResize(el, handle as CornerHandle, dxPct, dyPct);
  let hits: Guide[] = [];
  if (!el.rotation && (edge || !PROPORTIONAL_CORNER_TYPES.has(el.type))) {
    const edges: ResizeEdges = edge
      ? { x: handle === 'w' ? 'lo' : handle === 'e' ? 'hi' : undefined, y: handle === 'n' ? 'lo' : handle === 's' ? 'hi' : undefined }
      : { x: handle.includes('w') ? 'lo' : 'hi', y: handle.includes('n') ? 'lo' : 'hi' };
    const snapped = snapBox(next, guides, undefined, edges);
    next = { ...next, ...snapped.box };
    hits = snapped.hits;
  }
  return { el: next, hits };
}

export function rotateByPointer(el: JournalElement, startAngleRad: number, nowAngleRad: number, disableSnap: boolean): JournalElement {
  return { ...el, rotation: snapRotation(normalizeAngle(el.rotation + (nowAngleRad - startAngleRad) / DEG), disableSnap) };
}

/** Two fingers: scale around the item's centre, follow the fingers' centre and twist; rotation stays raw until `settlePinch`. */
export function pinchElement(el: JournalElement, starts: readonly [Point2D, Point2D], nows: readonly [Point2D, Point2D], scale: number): JournalElement {
  const d = computePinchTwistDelta(starts[0], starts[1], nows[0], nows[1]);
  const size = clampElementToPage({ x: el.x, y: el.y, w: el.w * d.scaleRatio, h: el.h * d.scaleRatio }, el.type);
  const pos = clampMove({
    x: el.x - (size.w - el.w) / 2 + (d.centerDx / scale / PAGE_W) * 100,
    y: el.y - (size.h - el.h) / 2 + (d.centerDy / scale / PAGE_H) * 100,
    w: size.w,
    h: size.h,
  });
  const next = { ...el, ...pos, rotation: normalizeAngle(el.rotation + d.rotationDeltaDeg) } as JournalElement;
  if (next.type === 'note' && el.type === 'note') {
    next.fontScale = Math.min(ELEMENT_LIMITS.fontScaleMax, Math.max(ELEMENT_LIMITS.fontScaleMin, el.fontScale * d.scaleRatio));
  }
  return next;
}

export function settlePinch(el: JournalElement): JournalElement {
  return { ...el, rotation: snapRotation(el.rotation) };
}
