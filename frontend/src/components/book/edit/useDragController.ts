import { useCallback, useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { CARRIED_CLONE_ID, DESIGN, type HandleId } from '../config/design';
import { DRAG_START_PX, HOLD_EDGE_PX, HOLD_TURN_MS } from '../config/motion';
import { ELEMENT_LIMITS, PAGE_H, PAGE_W } from '../config/stage';
import type { JournalDocumentV2, JournalElement } from '../domain/chapterDocument';
import type { NoteElement } from '../domain/chapterTypes';
import { PROPORTIONAL_CORNER_TYPES } from '../config/editing';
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
  type ElementRect,
  type Point2D,
} from '../domain/geometry';
import { decide, type Input } from '../domain/gestures';
import { commitElement, dropTarget, type DropTarget } from '../domain/reparent';
import { guidesFor, snapBox, type Guide, type ResizeEdges } from '../domain/snapGuides';
import type { TurnPress } from '../render/useTurnGesture';
import type { GuideStore } from './guideStore';

export interface ElementRef {
  tripId: string;
  pageId: string;
  elementId: string;
}

export interface DropResult {
  tripId: string;
  elementId: string;
  fromPageId: string;
  /** Null when the drop found no page of this chapter: the item goes back to its origin. */
  toPageId: string | null;
  box: ElementRect;
  originBox: ElementRect;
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
  /** A swipe that began on an unselected item turns the page: the turn driver takes the press over. */
  onTurn(press: TurnPress): void;
  guides: GuideStore;
}

const IGNORED = 'input, textarea, select, button, a, [contenteditable="true"], [data-no-book-swipe="true"], [data-design-ui="true"]';
const PAGE = '[data-testid="book-page"]';
const TURN_LAYERS = '[data-testid="book-turn"], [data-testid="book-board"], [data-testid="book-fade"]';
const DEG = Math.PI / 180;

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
  scale: number;
  center: Point2D;
  startAngle: number;
  grab: Point2D;
  clone?: HTMLElement;
  origin?: HTMLElement;
  pinch?: { ids: [number, number]; starts: [Point2D, Point2D] };
}

interface PageInfo {
  tripId: string;
  pageId: string | undefined;
  rect: DOMRect;
}

function designPages(section: HTMLElement): PageInfo[] {
  return [...section.querySelectorAll<HTMLElement>(`${PAGE}[data-mode="design"]`)]
    .filter((node) => !node.closest(TURN_LAYERS))
    .map((node) => ({ tripId: node.dataset.tripId ?? '', pageId: node.dataset.pageId, rect: node.getBoundingClientRect() }))
    .sort((a, b) => a.rect.left - b.rect.left);
}

function frameSpace(section: HTMLElement) {
  const frame = section.querySelector<HTMLElement>('[data-testid="book-frame"]');
  const box = frame?.getBoundingClientRect();
  const scale = frame && box && frame.offsetWidth > 0 ? box.width / frame.offsetWidth : 1;
  const left = box?.left ?? 0;
  const top = box?.top ?? 0;
  return {
    frame,
    point: (x: number, y: number): Point2D => ({ x: (x - left) / scale, y: (y - top) / scale }),
    rect: (r: DOMRect): ElementRect => ({ x: (r.left - left) / scale, y: (r.top - top) / scale, w: r.width / scale || PAGE_W, h: r.height / scale || PAGE_H }),
  };
}

function findElement(doc: JournalDocumentV2 | undefined, ref: ElementRef): JournalElement | undefined {
  return doc?.pages.find((p) => p.id === ref.pageId)?.elements.find((e) => e.id === ref.elementId);
}

function carriedClone(node: HTMLElement, el: JournalElement): HTMLElement {
  const copy = node.cloneNode(true) as HTMLElement;
  const sources = node.querySelectorAll('canvas');
  copy.querySelectorAll('canvas').forEach((canvas, i) => canvas.getContext('2d')?.drawImage(sources[i], 0, 0));
  [copy, ...copy.querySelectorAll<HTMLElement>('[data-element-id], [data-testid]')].forEach((n) => {
    n.removeAttribute('data-element-id');
    n.removeAttribute('data-testid');
  });
  Object.assign(copy.style, { left: '0', top: '0', width: '100%', height: '100%', transform: '', zIndex: '', position: 'absolute' });
  const holder = document.createElement('div');
  holder.dataset.testid = CARRIED_CLONE_ID;
  holder.setAttribute('aria-hidden', 'true');
  Object.assign(holder.style, {
    position: 'absolute',
    left: '0',
    top: '0',
    width: `${(el.w / 100) * PAGE_W}px`,
    height: `${(el.h / 100) * PAGE_H}px`,
    pointerEvents: 'none',
    zIndex: '2000',
    color: 'var(--book-ink)',
    fontFamily: 'var(--font-serif)',
    filter: `drop-shadow(${DESIGN.carried.liftShadow})`,
  });
  holder.style.setProperty('--ju', node.closest<HTMLElement>(PAGE)?.style.getPropertyValue('--ju') ?? '');
  holder.appendChild(copy);
  return holder;
}

export function useDragController(opts: DragControllerOptions) {
  const optsRef = useRef(opts);
  optsRef.current = opts;
  const session = useRef<Session | null>(null);
  const pointers = useRef(new Map<number, Point2D>());
  const raf = useRef(0);
  const hold = useRef<{ dir: 'next' | 'prev'; timer: ReturnType<typeof setTimeout> } | null>(null);

  const clearHold = () => {
    if (hold.current) clearTimeout(hold.current.timer);
    hold.current = null;
  };

  const endVisuals = (s: Session) => {
    cancelAnimationFrame(raf.current);
    raf.current = 0;
    clearHold();
    s.clone?.remove();
    if (s.origin?.isConnected) s.origin.style.opacity = '';
    delete s.section.dataset.carrying;
    optsRef.current.guides.clear();
  };

  const release = () => {
    const s = session.current;
    session.current = null;
    if (s) endVisuals(s);
  };

  useEffect(() => release, []);
  useEffect(() => {
    if (!opts.enabled) release();
  }, [opts.enabled]);

  const watchEdge = (s: Session, x: number, y: number) => {
    const pages = designPages(s.section);
    if (pages.length === 0) return clearHold();
    const left = Math.min(...pages.map((p) => p.rect.left));
    const right = Math.max(...pages.map((p) => p.rect.right));
    const top = Math.min(...pages.map((p) => p.rect.top));
    const bottom = Math.max(...pages.map((p) => p.rect.bottom));
    const inRows = y >= top && y <= bottom;
    const dir = !inRows ? null : Math.abs(x - left) <= HOLD_EDGE_PX ? 'prev' : Math.abs(x - right) <= HOLD_EDGE_PX ? 'next' : null;
    if (hold.current?.dir === dir) return;
    clearHold();
    if (!dir) return;
    hold.current = { dir, timer: setTimeout(() => optsRef.current.onHoldEdge(dir), HOLD_TURN_MS) };
  };

  /** Where a carried item would land for this pointer: the page under it, snapped, and where the clone is drawn. */
  const locate = (s: Session, x: number, y: number) => {
    const ref = s.ref!;
    const el = s.startEl!;
    const space = frameSpace(s.section);
    const pointer = space.point(x, y);
    const pages = designPages(s.section);
    const rects = pages.map((p) => space.rect(p.rect));
    const side = dropTarget(pointer, { left: rects[0], right: rects[1] });
    const index = side === 'left' ? 0 : side === 'right' ? 1 : -1;
    const page = pages[index];
    const topLeft = { x: pointer.x - s.grab.x, y: pointer.y - s.grab.y };
    let target: DropTarget | null = null;
    let hits: Guide[] = [];
    let at = topLeft;
    if (page && page.pageId && page.tripId === ref.tripId) {
      const rect = rects[index];
      const raw = clampMove({ x: ((topLeft.x - rect.x) / rect.w) * 100, y: ((topLeft.y - rect.y) / rect.h) * 100, w: el.w, h: el.h });
      const doc = optsRef.current.getDoc(ref.tripId)?.pages.find((p) => p.id === page.pageId);
      const snapped = doc ? snapBox(raw, guidesFor(doc, ref.elementId)) : { box: raw, hits: [] };
      target = { pageId: page.pageId, box: { ...snapped.box, w: el.w, h: el.h } };
      hits = snapped.hits;
      at = { x: rect.x + (snapped.box.x / 100) * rect.w, y: rect.y + (snapped.box.y / 100) * rect.h };
    }
    return { target, hits, at, pageId: target?.pageId ?? null };
  };

  const paintCarry = (s: Session) => {
    const { target, hits, at, pageId } = locate(s, s.last.x, s.last.y);
    if (s.clone) s.clone.style.transform = `translate(${at.x}px, ${at.y}px)${s.startEl?.rotation ? ` rotate(${s.startEl.rotation}deg)` : ''}`;
    optsRef.current.guides.set(pageId, target ? hits : []);
    watchEdge(s, s.last.x, s.last.y);
  };

  const paintHandle = (s: Session) => {
    const { getDoc, update, guides } = optsRef.current;
    const ref = s.ref!;
    const el = s.startEl!;
    let next: JournalElement | undefined;
    if (s.phase === 'rotate') {
      const angle = Math.atan2(s.last.y - s.center.y, s.last.x - s.center.x);
      next = { ...el, rotation: snapRotation(normalizeAngle(el.rotation + (angle - s.startAngle) / DEG), s.alt) };
    } else if (s.phase === 'pinch' && s.pinch) {
      const [a, b] = s.pinch.ids.map((id) => pointers.current.get(id));
      if (!a || !b) return;
      const d = computePinchTwistDelta(s.pinch.starts[0], s.pinch.starts[1], a, b);
      const size = clampElementToPage(
        { x: el.x, y: el.y, w: el.w * d.scaleRatio, h: el.h * d.scaleRatio },
        el.type,
      );
      const pos = clampMove({
        x: el.x - (size.w - el.w) / 2 + ((d.centerDx / s.scale) / PAGE_W) * 100,
        y: el.y - (size.h - el.h) / 2 + ((d.centerDy / s.scale) / PAGE_H) * 100,
        w: size.w,
        h: size.h,
      });
      next = { ...el, ...pos, rotation: normalizeAngle(el.rotation + d.rotationDeltaDeg) } as JournalElement;
      if (next.type === 'note' && el.type === 'note') {
        next.fontScale = Math.min(ELEMENT_LIMITS.fontScaleMax, Math.max(ELEMENT_LIMITS.fontScaleMin, el.fontScale * d.scaleRatio));
      }
    } else {
      const handle = s.handle!;
      const rad = -el.rotation * DEG;
      const dx = (s.last.x - s.start.x) / s.scale;
      const dy = (s.last.y - s.start.y) / s.scale;
      const ux = ((dx * Math.cos(rad) - dy * Math.sin(rad)) / PAGE_W) * 100;
      const uy = ((dx * Math.sin(rad) + dy * Math.cos(rad)) / PAGE_H) * 100;
      const edge = handle.length === 1;
      next = edge
        ? applyNoteEdgeResize(el as NoteElement, handle as EdgeHandle, ux, uy)
        : applyCornerResize(el, handle as CornerHandle, ux, uy);
      if (!el.rotation && (edge || !PROPORTIONAL_CORNER_TYPES.has(el.type))) {
        const edges: ResizeEdges = edge
          ? { x: handle === 'w' ? 'lo' : handle === 'e' ? 'hi' : undefined, y: handle === 'n' ? 'lo' : handle === 's' ? 'hi' : undefined }
          : { x: handle.includes('w') ? 'lo' : 'hi', y: handle.includes('n') ? 'lo' : 'hi' };
        const page = getDoc(ref.tripId)?.pages.find((p) => p.id === ref.pageId);
        if (page) {
          const snapped = snapBox(next, guidesFor(page, ref.elementId), undefined, edges);
          next = { ...next, ...snapped.box };
          guides.set(ref.pageId, snapped.hits);
        }
      }
    }
    const done = next;
    update(ref.tripId, (doc) => commitElement(doc, ref.pageId, done));
  };

  const paint = (s: Session) => (s.phase === 'drag' ? paintCarry(s) : paintHandle(s));

  const schedule = (s: Session) => {
    if (raf.current) return;
    raf.current = requestAnimationFrame(() => {
      raf.current = 0;
      if (session.current === s) paint(s);
    });
  };

  const beginDrag = (s: Session) => {
    const { select, getDoc } = optsRef.current;
    const ref = s.ref!;
    const node = s.downTarget.closest<HTMLElement>('[data-element-id]');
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
    const node = s.section.querySelector(`[data-element-id="${el.id}"]`);
    const box = node?.getBoundingClientRect();
    s.startEl = el;
    s.center = box ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : s.start;
    s.startAngle = Math.atan2(s.start.y - s.center.y, s.start.x - s.center.x);
    optsRef.current.commit('pending');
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
    optsRef.current.commit('pending');
  };

  const finish = (s: Session, label: string) => {
    paint(s);
    release();
    optsRef.current.commit(label);
  };

  const onPointerDown = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    const { enabled, selected } = optsRef.current;
    const at = { x: event.clientX, y: event.clientY };
    pointers.current.set(event.pointerId, at);
    const current = session.current;
    if (current) {
      if (current.phase === 'pending' && current.pointer === 'touch' && current.target === 'selected-item' && event.pointerType === 'touch' && event.pointerId !== current.pointerId) {
        beginPinch(current, event.pointerId);
      }
      return;
    }
    const target = event.target;
    if (!enabled || event.button > 0 || !(target instanceof Element)) return;
    if (target.closest(IGNORED)) return;
    const page = target.closest<HTMLElement>(PAGE);
    if (!page || page.dataset.mode !== 'design' || page.closest(TURN_LAYERS)) return;

    const handleNode = target.closest<HTMLElement>('[data-handle]');
    const elementNode = target.closest<HTMLElement>('[data-element-id]');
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
    const pointerType = event.pointerType === 'touch' || event.pointerType === 'pen' ? event.pointerType : 'mouse';
    session.current = {
      pointerId: event.pointerId,
      pointer: pointerType,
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
        if (s.target === 'item') {
          optsRef.current.onTurn({ pointerId: s.pointerId, clientX: s.start.x, clientY: s.start.y, timeStamp: event.timeStamp, target: s.downTarget });
        }
        return;
      }
      const began =
        decision === 'drag' ? beginDrag(s) : decision === 'resize' || decision === 'rotate' ? beginHandle(s, decision) : true;
      if (!began) {
        session.current = null;
        return;
      }
      if (s.phase !== 'pending') event.currentTarget.setPointerCapture?.(event.pointerId);
      else return;
    }
    schedule(s);
  }, []);

  const onPointerUp = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    pointers.current.delete(event.pointerId);
    const s = session.current;
    if (!s) return;
    if (s.phase === 'pinch') {
      if (s.pinch?.ids.includes(event.pointerId)) {
        if (s.startEl && s.ref) {
          const { ref } = s;
          paint(s);
          optsRef.current.update(ref.tripId, (doc) => {
            const el = findElement(doc, ref);
            return el ? commitElement(doc, ref.pageId, { ...el, rotation: snapRotation(el.rotation) }) : doc;
          });
        }
        release();
        optsRef.current.commit('pinch');
      }
      return;
    }
    if (event.pointerId !== s.pointerId) return;
    s.last = { x: event.clientX, y: event.clientY };
    const { select, onCommit } = optsRef.current;
    switch (s.phase) {
      case 'pending': {
        const moved = Math.hypot(s.last.x - s.start.x, s.last.y - s.start.y) >= DRAG_START_PX;
        session.current = null;
        if (s.target === 'paper') {
          if (!moved) select(null);
        } else if (s.ref && s.target !== 'handle') select(s.ref);
        break;
      }
      case 'drag': {
        const ref = s.ref!;
        const landing = locate(s, s.last.x, s.last.y);
        const origin = s.startEl!;
        const originBox = { x: origin.x, y: origin.y, w: origin.w, h: origin.h };
        release();
        onCommit({
          tripId: ref.tripId,
          elementId: ref.elementId,
          fromPageId: ref.pageId,
          toPageId: landing.target?.pageId ?? null,
          box: landing.target?.box ?? originBox,
          originBox,
        });
        if (landing.target) select({ ...ref, pageId: landing.target.pageId });
        break;
      }
      default:
        finish(s, s.phase);
    }
  }, []);

  const onPointerCancel = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    pointers.current.delete(event.pointerId);
    const s = session.current;
    if (!s || (event.pointerId !== s.pointerId && s.phase !== 'pinch')) return;
    const changed = s.phase === 'resize' || s.phase === 'rotate' || s.phase === 'pinch';
    release();
    if (changed) optsRef.current.commit('cancel');
  }, []);

  return { onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onLostPointerCapture: onPointerCancel };
}
