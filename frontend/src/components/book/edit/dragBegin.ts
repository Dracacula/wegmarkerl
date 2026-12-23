import type { PointerEvent as ReactPointerEvent, RefObject } from 'react';
import { DESIGN } from '../config/design';
import { DRAG_START_PX } from '../config/motion';
import { PAGE_H, PAGE_W } from '../config/stage';
import { decide } from '../domain/gestures';
import { ELEMENT, PAGE } from '../selectors';
import { carriedClone, frameSpace, trayGhost } from './carry';
import { findElement, type DragControllerOptions, type Session } from './dragSession';

type Options = RefObject<DragControllerOptions>;

function beginTrayDrag(s: Session) {
  const space = frameSpace(s.section);
  if (!s.tray || !space.frame) return false;
  const el = s.tray.probe;
  s.startEl = el;
  s.grab = { x: ((el.w / 100) * PAGE_W) / 2, y: ((el.h / 100) * PAGE_H) / 2 };
  s.clone = trayGhost(s.tray.label, el);
  space.frame.appendChild(s.clone);
  s.section.dataset.carrying = 'true';
  window.getSelection()?.removeAllRanges();
  s.phase = 'drag';
  return true;
}

function beginDrag(s: Session, opts: Options) {
  if (s.tray) return beginTrayDrag(s);
  const { select, getDoc } = opts.current;
  const ref = s.ref!;
  const node = s.downTarget.closest<HTMLElement>(ELEMENT);
  const el = findElement(getDoc(ref.tripId), ref);
  const space = frameSpace(s.section);
  const pageNode = node?.closest<HTMLElement>(PAGE);
  if (!node || !el || !pageNode || !space.frame) return false;
  select(ref);
  s.startEl = el;
  const page = space.rect(pageNode.getBoundingClientRect());
  const pointer = space.point(s.start.x, s.start.y);
  s.grab = { x: pointer.x - (page.x + (el.x / 100) * PAGE_W), y: pointer.y - (page.y + (el.y / 100) * PAGE_H) };
  s.clone = carriedClone(node, el);
  space.frame.appendChild(s.clone);
  s.origin = node;
  node.style.opacity = String(DESIGN.carried.originOpacity);
  s.section.dataset.carrying = 'true';
  window.getSelection()?.removeAllRanges();
  s.phase = 'drag';
  return true;
}

function beginHandle(s: Session, phase: 'resize' | 'rotate', opts: Options) {
  const el = s.ref && findElement(opts.current.getDoc(s.ref.tripId), s.ref);
  if (!el) return false;
  const box = s.section.querySelector(`[data-element-id="${el.id}"]`)?.getBoundingClientRect();
  s.startEl = el;
  s.center = box ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : s.start;
  s.startAngle = Math.atan2(s.start.y - s.center.y, s.start.x - s.center.x);
  opts.current.commit('pending');
  s.startDoc = opts.current.getDoc(s.ref!.tripId);
  window.getSelection()?.removeAllRanges();
  s.phase = phase;
  return true;
}

export function beginPinch(s: Session, second: number, pointers: ReadonlyMap<number, { x: number; y: number }>, opts: Options) {
  const el = s.ref && findElement(opts.current.getDoc(s.ref.tripId), s.ref);
  const a = pointers.get(s.pointerId);
  const b = pointers.get(second);
  if (!el || !a || !b) return;
  s.startEl = el;
  s.pinch = { ids: [s.pointerId, second], starts: [a, b] };
  s.phase = 'pinch';
  window.getSelection()?.removeAllRanges();
  opts.current.commit('pending');
  s.startDoc = opts.current.getDoc(s.ref!.tripId);
}

/** Moves a pending press on. True once there is something to paint; `abandon` drops the press. */
export function leavePending(s: Session, event: ReactPointerEvent<HTMLElement>, pointerCount: number, opts: Options, abandon: () => void): boolean {
  const decision = decide({
    pointer: s.pointer,
    target: s.target,
    dx: s.last.x - s.start.x,
    dy: s.last.y - s.start.y,
    pointers: pointerCount,
    handle: s.handle === 'rotate' ? 'rotate' : 'resize',
  });
  if (decision === 'turn') {
    abandon();
    if (opts.current.selected) opts.current.select(null);
    return false;
  }
  const began = decision === 'drag' ? beginDrag(s, opts) : decision === 'resize' || decision === 'rotate' ? beginHandle(s, decision, opts) : true;
  if (!began) {
    abandon();
    if (s.target === 'paper' && opts.current.selected) opts.current.select(null);
    return false;
  }
  if (s.phase === 'pending') {
    // Without capture, a release outside the book would leave the press open. A finger is captured by what it touched.
    if (s.target === 'item' && s.pointer !== 'touch' && Math.hypot(s.last.x - s.start.x, s.last.y - s.start.y) >= DRAG_START_PX) event.currentTarget.setPointerCapture?.(event.pointerId);
    return false;
  }
  event.currentTarget.setPointerCapture?.(event.pointerId);
  return true;
}
