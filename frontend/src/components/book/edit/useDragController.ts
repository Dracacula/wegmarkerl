import { useCallback, useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import type { Point2D } from '../domain/geometry';
import { settlePinch } from '../domain/handleEdit';
import { commitElement } from '../domain/reparent';
import { lostOwnCapture, pointerTypeOf } from '../pointer';
import { itemUnderControl } from '../yieldToItem';
import { beginPinch, leavePending } from './dragBegin';
import { dropElement, dropFromTray, tapPress } from './dragEnd';
import { paint } from './dragPaint';
import { findElement, isSecondFinger, pagePress, type DragControllerOptions, type ElementRef, type Session } from './dragSession';
import { createHoldEdge } from './holdEdge';

export type { DragControllerOptions, DropResult, ElementRef, TrayDragSource, TrayDrop } from './dragSession';

const TRAY_ITEM = '[data-tray-item]';
const TRAY_SCOPE = '[data-tray-trip]';

const newSession = (event: ReactPointerEvent<HTMLElement>, at: Point2D) => ({
  pointerId: event.pointerId,
  pointer: pointerTypeOf(event),
  start: at,
  last: at,
  alt: false,
  phase: 'pending' as const,
  section: event.currentTarget,
  scale: 1,
  center: at,
  startAngle: 0,
  grab: { x: 0, y: 0 },
});

export function useDragController(opts: DragControllerOptions) {
  const optsRef = useRef(opts);
  optsRef.current = opts;
  const session = useRef<Session | null>(null);
  const pointers = useRef(new Map<number, Point2D>());
  const raf = useRef(0);
  const hold = useRef(createHoldEdge((dir) => optsRef.current.onHoldEdge(dir))).current;

  const release = useCallback(() => {
    const s = session.current;
    session.current = null;
    pointers.current.clear();
    cancelAnimationFrame(raf.current);
    raf.current = 0;
    hold.clear();
    if (!s) return;
    s.clone?.remove();
    if (s.origin?.isConnected) s.origin.style.opacity = '';
    delete s.section.dataset.carrying;
    optsRef.current.guides.clear();
    // The gesture's own change is written right after this and has to come first.
    if (s.letNewsIn) queueMicrotask(s.letNewsIn);
  }, [hold]);

  const cancel = useCallback((): boolean => {
    const s = session.current;
    if (!s || s.phase === 'pending') return false;
    const { startDoc, ref } = s;
    release();
    if (startDoc && ref) optsRef.current.update(ref.tripId, () => startDoc);
    return true;
  }, [release]);

  useEffect(() => release, [release]);
  useEffect(() => {
    if (!opts.enabled) release();
  }, [opts.enabled, release]);

  const paintNow = (s: Session) => paint(s, optsRef, pointers.current, hold);

  const schedule = (s: Session) => {
    if (raf.current) return;
    raf.current = requestAnimationFrame(() => {
      raf.current = 0;
      if (session.current === s) paintNow(s);
    });
  };

  const finishEdit = (s: Session, label: string) => {
    paintNow(s);
    release();
    optsRef.current.commit(label);
  };

  const finishPinch = (s: Session, ref: ElementRef) => {
    paintNow(s);
    optsRef.current.update(ref.tripId, (doc) => {
      const el = findElement(doc, ref);
      return el ? commitElement(doc, ref.pageId, settlePinch(el)) : doc;
    });
    release();
    optsRef.current.commit('pinch');
  };

  const startTrayPress = (event: ReactPointerEvent<HTMLElement>, node: HTMLElement, at: Point2D) => {
    const source = optsRef.current.tray;
    const tripId = node.closest<HTMLElement>(TRAY_SCOPE)?.dataset.trayTrip ?? '';
    const type = node.dataset.trayItem ?? '';
    const value = node.dataset.trayValue;
    const probe = source && tripId ? source.probe(type, value, tripId) : null;
    if (!probe) return;
    session.current = {
      ...newSession(event, at),
      target: 'tray',
      downTarget: node,
      tray: { tripId, type, value, label: node.dataset.trayLabel ?? '', probe },
    };
  };

  const onPointerDown = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    const { enabled, selected } = optsRef.current;
    const at = { x: event.clientX, y: event.clientY };
    pointers.current.set(event.pointerId, at);
    const current = session.current;
    if (current) {
      if (isSecondFinger(current, event)) {
        beginPinch(current, event.pointerId, pointers.current, optsRef);
        if (current.phase === 'pinch') current.letNewsIn ??= optsRef.current.holdNews?.();
      }
      return;
    }
    if (!enabled || event.button > 0 || !(event.target instanceof Element)) return;
    const target = itemUnderControl(event.target, at.x, at.y) ?? event.target;
    const trayNode = target.closest<HTMLElement>(TRAY_ITEM);
    if (trayNode) {
      startTrayPress(event, trayNode, at);
      return;
    }
    const press = pagePress(target, selected);
    if (press) session.current = { ...newSession(event, at), ...press, alt: event.altKey, downTarget: target };
  }, []);

  const onPointerMove = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    if (pointers.current.has(event.pointerId)) pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const s = session.current;
    if (!s) return;
    const active = event.pointerId === s.pointerId || (s.phase === 'pinch' && s.pinch?.ids.includes(event.pointerId));
    if (!active) return;
    if (event.pointerId === s.pointerId) {
      s.last = { x: event.clientX, y: event.clientY };
      s.alt = event.altKey;
    }
    if (s.phase === 'pending' && !leavePending(s, event, pointers.current.size, optsRef, () => (session.current = null))) return;
    s.letNewsIn ??= optsRef.current.holdNews?.();
    schedule(s);
  }, []);

  const onPointerUp = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    pointers.current.delete(event.pointerId);
    const s = session.current;
    if (!s) return;
    if (s.phase === 'pinch') {
      if (s.pinch?.ids.includes(event.pointerId) && s.ref) finishPinch(s, s.ref);
      return;
    }
    if (event.pointerId !== s.pointerId) return;
    s.last = { x: event.clientX, y: event.clientY };
    if (s.phase === 'pending') {
      session.current = null;
      tapPress(s, optsRef);
    } else if (s.phase !== 'drag') finishEdit(s, s.phase);
    else if (s.tray) dropFromTray(s, optsRef, release);
    else dropElement(s, optsRef, release);
  }, []);

  const onPointerCancel = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    pointers.current.delete(event.pointerId);
    const s = session.current;
    if (!s || (event.pointerId !== s.pointerId && s.phase !== 'pinch')) return;
    if (!cancel()) session.current = null;
  }, [cancel]);

  const onLostPointerCapture = (event: ReactPointerEvent<HTMLElement>) => {
    if (lostOwnCapture(event)) onPointerCancel(event);
  };

  return { onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onLostPointerCapture, cancel };
}
