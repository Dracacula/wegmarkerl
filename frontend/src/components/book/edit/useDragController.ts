import { useCallback, useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { DESIGN, type HandleId } from '../config/design';
import { DRAG_START_PX } from '../config/motion';
import { PAGE_H, PAGE_W } from '../config/stage';
import type { JournalDocumentV2, JournalElement } from '../domain/chapterDocument';
import { guidesFor } from '../domain/snapGuides';
import type { CornerHandle, EdgeHandle, ElementRect, Point2D } from '../domain/geometry';
import { decide, type Input } from '../domain/gestures';
import { pinchElement, resizeByHandle, rotateByPointer, settlePinch } from '../domain/handleEdit';
import { mayLandIn } from '../domain/crossDocument';
import { commitElement } from '../domain/reparent';
import { lostOwnCapture } from '../pointerCapture';
import { itemUnderControl, PAGE, TURN_LAYERS } from '../yieldToItem';
import { bookBounds, carriedClone, designPages, frameSpace, locate, trayGhost } from './carry';
import type { GuideStore } from './guideStore';
import { createHoldEdge } from './holdEdge';

export interface ElementRef {
  tripId: string;
  pageId: string;
  elementId: string;
}

export interface DropResult {
  /** The document the item comes from. */
  tripId: string;
  elementId: string;
  fromPageId: string;
  /** Null when the drop found no page that may take the item: it goes back to its origin. */
  toPageId: string | null;
  /** The document of `toPageId`; another one than `tripId` only for an element that may cross. */
  toTripId: string | null;
  box: ElementRect;
  originBox: ElementRect;
}

export interface TrayDrop {
  tripId: string;
  type: string;
  value: string | undefined;
  toPageId: string;
  box: ElementRect;
}

/** A tray item is the drag source: the controller carries it and reports where it landed; a drop on no page of the chapter reports nothing. */
export interface TrayDragSource {
  /** The element the item would become, which sizes the carried card; null while the item cannot be added. */
  probe(type: string, value: string | undefined, tripId: string): JournalElement | null;
  onDrop(drop: TrayDrop): void;
}

export interface DragControllerOptions {
  enabled: boolean;
  selected: ElementRef | null;
  select(ref: ElementRef | null): void;
  getDoc(tripId: string): JournalDocumentV2 | undefined;
  update(tripId: string, fn: (doc: JournalDocumentV2) => JournalDocumentV2): void;
  commit(label: string): void;
  onCommit(result: DropResult): void;
  onHoldEdge(dir: 'next' | 'prev'): void;
  guides: GuideStore;
  tray?: TrayDragSource;
}

const IGNORED = 'input, textarea, select, button, a, [contenteditable="true"], [data-no-book-swipe="true"], [data-design-ui="true"]';
const OPEN_ELEMENT = '[data-element-id]';
const TRAY_ITEM = '[data-tray-item]';
const TRAY_SCOPE = '[data-tray-trip]';

type Phase = 'pending' | 'drag' | 'resize' | 'rotate' | 'pinch';

interface Session {
  pointerId: number;
  pointer: Input['pointer'];
  target: Input['target'];
  handle?: HandleId;
  ref?: ElementRef;
  start: Point2D;
  last: Point2D;
  alt: boolean;
  phase: Phase;
  section: HTMLElement;
  downTarget: Element;
  startEl?: JournalElement;
  /** The document as it was when a handle edit began, so Escape can put it back exactly. */
  startDoc?: JournalDocumentV2;
  scale: number;
  center: Point2D;
  startAngle: number;
  grab: Point2D;
  clone?: HTMLElement;
  origin?: HTMLElement;
  pinch?: { ids: [number, number]; starts: [Point2D, Point2D] };
  tray?: { tripId: string; type: string; value: string | undefined; label: string; probe: JournalElement };
}

function findElement(doc: JournalDocumentV2 | undefined, ref: ElementRef): JournalElement | undefined {
  return doc?.pages.find((p) => p.id === ref.pageId)?.elements.find((e) => e.id === ref.elementId);
}

/** Pointer state machine of design mode: select, carry across pages, resize, rotate, pinch. The geometry lives in `domain/handleEdit` and `edit/carry`. */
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
  }, [hold]);

  /** Drops whatever is in flight without a commit: a carried item simply stays where it was. */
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

  const tripOf = (s: Session) => s.tray?.tripId ?? s.ref!.tripId;

  const landing = (s: Session) =>
    locate({
      section: s.section,
      accepts: (target) => (s.tray ? target === tripOf(s) : mayLandIn(s.startEl!.type, tripOf(s), target)),
      element: s.startEl!,
      grab: s.grab,
      x: s.last.x,
      y: s.last.y,
      pageDoc: (tripId, pageId) => optsRef.current.getDoc(tripId)?.pages.find((p) => p.id === pageId),
    });

  const paintCarry = (s: Session) => {
    const { target, hits, at, pageId } = landing(s);
    const rotate = s.startEl?.rotation ? ` rotate(${s.startEl.rotation}deg)` : '';
    if (s.clone) s.clone.style.transform = `translate(${at.x}px, ${at.y}px)${rotate}`;
    optsRef.current.guides.set(pageId, target ? hits : []);
    hold.update(s.last.x, s.last.y, bookBounds(designPages(s.section)));
  };

  const paintHandle = (s: Session) => {
    const { getDoc, update, guides } = optsRef.current;
    const ref = s.ref!;
    const el = s.startEl!;
    let next: JournalElement;
    if (s.phase === 'rotate') {
      next = rotateByPointer(el, s.startAngle, Math.atan2(s.last.y - s.center.y, s.last.x - s.center.x), s.alt);
    } else if (s.phase === 'pinch' && s.pinch) {
      const a = pointers.current.get(s.pinch.ids[0]);
      const b = pointers.current.get(s.pinch.ids[1]);
      if (!a || !b) return;
      next = pinchElement(el, s.pinch.starts, [a, b], s.scale);
    } else {
      const page = getDoc(ref.tripId)?.pages.find((p) => p.id === ref.pageId);
      const result = resizeByHandle(el, s.handle as CornerHandle | EdgeHandle, s.last.x - s.start.x, s.last.y - s.start.y, s.scale, page ? guidesFor(page, ref.elementId) : []);
      next = result.el;
      guides.set(ref.pageId, result.hits);
    }
    update(ref.tripId, (doc) => commitElement(doc, ref.pageId, next));
  };

  const paint = (s: Session) => (s.phase === 'drag' ? paintCarry(s) : paintHandle(s));

  const schedule = (s: Session) => {
    if (raf.current) return;
    raf.current = requestAnimationFrame(() => {
      raf.current = 0;
      if (session.current === s) paint(s);
    });
  };

  const beginTrayDrag = (s: Session) => {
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
  };

  const beginDrag = (s: Session) => {
    if (s.tray) return beginTrayDrag(s);
    const { select, getDoc } = optsRef.current;
    const ref = s.ref!;
    const node = s.downTarget.closest<HTMLElement>(OPEN_ELEMENT);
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
  };

  const beginHandle = (s: Session, phase: 'resize' | 'rotate') => {
    const el = s.ref && findElement(optsRef.current.getDoc(s.ref.tripId), s.ref);
    if (!el) return false;
    const box = s.section.querySelector(`[data-element-id="${el.id}"]`)?.getBoundingClientRect();
    s.startEl = el;
    s.center = box ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : s.start;
    s.startAngle = Math.atan2(s.start.y - s.center.y, s.start.x - s.center.x);
    optsRef.current.commit('pending');
    s.startDoc = optsRef.current.getDoc(s.ref!.tripId);
    window.getSelection()?.removeAllRanges();
    s.phase = phase;
    return true;
  };

  const beginPinch = (s: Session, second: number) => {
    const el = s.ref && findElement(optsRef.current.getDoc(s.ref.tripId), s.ref);
    const a = pointers.current.get(s.pointerId);
    const b = pointers.current.get(second);
    if (!el || !a || !b) return;
    s.startEl = el;
    s.pinch = { ids: [s.pointerId, second], starts: [a, b] };
    s.phase = 'pinch';
    window.getSelection()?.removeAllRanges();
    optsRef.current.commit('pending');
    s.startDoc = optsRef.current.getDoc(s.ref!.tripId);
  };

  const finishEdit = (s: Session, label: string) => {
    paint(s);
    release();
    optsRef.current.commit(label);
  };

  const startTrayPress = (event: ReactPointerEvent<HTMLElement>, node: HTMLElement, at: Point2D) => {
    const source = optsRef.current.tray;
    const tripId = node.closest<HTMLElement>(TRAY_SCOPE)?.dataset.trayTrip ?? '';
    const type = node.dataset.trayItem ?? '';
    const value = node.dataset.trayValue;
    const probe = source && tripId ? source.probe(type, value, tripId) : null;
    if (!probe) return;
    session.current = {
      pointerId: event.pointerId,
      pointer: event.pointerType === 'touch' || event.pointerType === 'pen' ? event.pointerType : 'mouse',
      target: 'tray',
      start: at,
      last: at,
      alt: false,
      phase: 'pending',
      section: event.currentTarget,
      downTarget: node,
      scale: 1,
      center: at,
      startAngle: 0,
      grab: { x: 0, y: 0 },
      tray: { tripId, type, value, label: node.dataset.trayLabel ?? '', probe },
    };
  };

  const onPointerDown = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    const { enabled, selected } = optsRef.current;
    const at = { x: event.clientX, y: event.clientY };
    pointers.current.set(event.pointerId, at);
    const current = session.current;
    if (current) {
      const second = current.phase === 'pending' && current.pointer === 'touch' && current.target === 'selected-item' && event.pointerType === 'touch' && event.pointerId !== current.pointerId;
      if (second) beginPinch(current, event.pointerId);
      return;
    }
    if (!enabled || event.button > 0 || !(event.target instanceof Element)) return;
    const target = itemUnderControl(event.target, at.x, at.y) ?? event.target;
    const trayNode = target.closest<HTMLElement>(TRAY_ITEM);
    if (trayNode) {
      startTrayPress(event, trayNode, at);
      return;
    }
    if (target.closest(IGNORED)) return;
    const page = target.closest<HTMLElement>(PAGE);
    if (!page || page.dataset.mode !== 'design' || page.closest(TURN_LAYERS)) return;

    const handleNode = target.closest<HTMLElement>('[data-handle]');
    const elementNode = target.closest<HTMLElement>(OPEN_ELEMENT);
    const tripId = page.dataset.tripId ?? '';
    const pageId = page.dataset.pageId ?? '';
    let kind: Input['target'] = 'paper';
    let ref: ElementRef | undefined;
    if (handleNode && selected) {
      kind = 'handle';
      ref = selected;
    } else if (elementNode?.dataset.elementId && pageId) {
      ref = { tripId, pageId, elementId: elementNode.dataset.elementId };
      kind = selected && selected.pageId === pageId && selected.elementId === ref.elementId ? 'selected-item' : 'item';
    }
    session.current = {
      pointerId: event.pointerId,
      pointer: event.pointerType === 'touch' || event.pointerType === 'pen' ? event.pointerType : 'mouse',
      target: kind,
      handle: handleNode?.dataset.handle as HandleId | undefined,
      ref,
      start: at,
      last: at,
      alt: event.altKey,
      phase: 'pending',
      section: event.currentTarget,
      downTarget: target,
      scale: page.getBoundingClientRect().width / PAGE_W || 1,
      center: at,
      startAngle: 0,
      grab: { x: 0, y: 0 },
    };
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

    if (s.phase === 'pending') {
      const decision = decide({
        pointer: s.pointer,
        target: s.target,
        dx: s.last.x - s.start.x,
        dy: s.last.y - s.start.y,
        pointers: pointers.current.size,
        handle: s.handle === 'rotate' ? 'rotate' : 'resize',
      });
      if (decision === 'turn') {
        session.current = null;
        if (optsRef.current.selected) optsRef.current.select(null);
        return;
      }
      const began = decision === 'drag' ? beginDrag(s) : decision === 'resize' || decision === 'rotate' ? beginHandle(s, decision) : true;
      if (!began) {
        session.current = null;
        if (s.target === 'paper' && optsRef.current.selected) optsRef.current.select(null);
        return;
      }
      if (s.phase === 'pending') {
        // Without capture, a release outside the book would leave the press open. A finger is captured by what it touched.
        if (s.target === 'item' && s.pointer !== 'touch' && Math.hypot(s.last.x - s.start.x, s.last.y - s.start.y) >= DRAG_START_PX) event.currentTarget.setPointerCapture?.(event.pointerId);
        return;
      }
      event.currentTarget.setPointerCapture?.(event.pointerId);
    }
    schedule(s);
  }, []);

  const onPointerUp = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    pointers.current.delete(event.pointerId);
    const s = session.current;
    if (!s) return;
    if (s.phase === 'pinch') {
      if (!s.pinch?.ids.includes(event.pointerId) || !s.ref) return;
      const { ref } = s;
      paint(s);
      optsRef.current.update(ref.tripId, (doc) => {
        const el = findElement(doc, ref);
        return el ? commitElement(doc, ref.pageId, settlePinch(el)) : doc;
      });
      release();
      optsRef.current.commit('pinch');
      return;
    }
    if (event.pointerId !== s.pointerId) return;
    s.last = { x: event.clientX, y: event.clientY };
    const { select, onCommit } = optsRef.current;
    if (s.phase === 'pending') {
      session.current = null;
      if (s.target === 'paper') select(null);
      else if (s.ref && s.target !== 'handle' && decide({ pointer: s.pointer, target: s.target, dx: s.last.x - s.start.x, dy: s.last.y - s.start.y, pointers: 1 }) === 'select') select(s.ref);
    } else if (s.phase === 'drag' && s.tray) {
      const { tripId, type, value } = s.tray;
      const drop = landing(s);
      release();
      if (drop.target) optsRef.current.tray?.onDrop({ tripId, type, value, toPageId: drop.target.pageId, box: drop.target.box });
    } else if (s.phase === 'drag') {
      const ref = s.ref!;
      const drop = landing(s);
      const origin = s.startEl!;
      const originBox = { x: origin.x, y: origin.y, w: origin.w, h: origin.h };
      release();
      onCommit({
        tripId: ref.tripId,
        elementId: ref.elementId,
        fromPageId: ref.pageId,
        toPageId: drop.target?.pageId ?? null,
        toTripId: drop.target?.tripId ?? null,
        box: drop.target?.box ?? originBox,
        originBox,
      });
      if (drop.target) select({ tripId: drop.target.tripId, pageId: drop.target.pageId, elementId: ref.elementId });
    } else {
      finishEdit(s, s.phase);
    }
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
