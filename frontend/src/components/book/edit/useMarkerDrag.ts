import { useCallback, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import type { JournalMarker } from '../domain/bookMarkers';
import { decide, type Input } from '../domain/gestures';
import { lostOwnCapture, pointerTypeOf } from '../pointer';
import { DRAG_IGNORED, MARKER, PAPER } from '../selectors';
import { edgeBase, movedMarker, resizedSticky, rotatedSticky, type MarkerGrab, type SpineRules } from './markerDragRules';
import { useMarkerTileDrag, type TileDrop } from './useMarkerTileDrag';

export interface MarkerDragOptions {
  enabled: boolean;
  markers: readonly JournalMarker[];
  selectedId: string | null;
  select(id: string | null): void;
  patch(id: string, patch: Partial<JournalMarker>): void;
  begin(): void;
  commit(label: string): void;
  raise?(id: string): void;
  spine?: SpineRules;
  cancelEdit(): void;
  onTap?(id: string, wasSelected: boolean): void;
  onTileDrop?: TileDrop;
}

type Phase = 'pending' | 'drag' | 'resize' | 'rotate';

interface Session extends MarkerGrab {
  pointerId: number;
  pointer: Input['pointer'];
  id: string;
  wasSelected: boolean;
  section: HTMLElement;
  handle?: 'resize' | 'rotate';
  phase: Phase;
}

const TILE = '[data-marker-tile]';
const HANDLE = '[data-marker-handle]';
const LEAF = '[data-marker-leaf]';

function grabMarker(e: ReactPointerEvent<HTMLElement>, target: Element, node: HTMLElement, o: MarkerDragOptions): Session | null {
  const marker = o.markers.find((m) => m.id === node.dataset.markerId);
  const leafNode = node.closest<HTMLElement>(LEAF);
  if (!marker || !leafNode) return null;
  const leaf = leafNode.getBoundingClientRect();
  const box = node.getBoundingClientRect();
  return {
    pointerId: e.pointerId,
    pointer: pointerTypeOf(e),
    id: marker.id,
    wasSelected: o.selectedId === marker.id,
    section: e.currentTarget,
    handle: target.closest<HTMLElement>(HANDLE)?.dataset.markerHandle as Session['handle'],
    start: { x: e.clientX, y: e.clientY },
    marker,
    leafKey: leafNode.dataset.markerLeafKey ?? '',
    leaf,
    centre: { x: box.left + box.width / 2, y: box.top + box.height / 2 },
    base: edgeBase(marker, e, leaf),
    phase: 'pending',
  };
}

/** What the first real movement of a press turns it into. */
function intentOf(s: Session, e: ReactPointerEvent<HTMLElement>) {
  return decide({ pointer: s.pointer, target: s.handle ? 'handle' : s.wasSelected ? 'selected-item' : 'item', dx: e.clientX - s.start.x, dy: e.clientY - s.start.y, pointers: 1, handle: s.handle });
}

function startCarry(s: Session, phase: Exclude<Phase, 'pending'>, o: MarkerDragOptions) {
  s.phase = phase;
  window.getSelection()?.removeAllRanges();
  if (phase === 'drag') s.section.dataset.carrying = 'true';
  o.begin();
  if (phase === 'drag') o.raise?.(s.id);
}

function carry(s: Session, e: ReactPointerEvent<HTMLElement>, o: MarkerDragOptions) {
  const step = s.phase === 'rotate' ? rotatedSticky(s, e) : s.phase === 'resize' ? resizedSticky(s, e, o.spine) : movedMarker(s, e, o.spine);
  if (step.base) s.base = step.base;
  o.patch(s.id, step.patch);
}

function tap(s: Session, e: ReactPointerEvent<HTMLElement>, opts: { current: MarkerDragOptions }) {
  const tapped = s.wasSelected || decide({ pointer: s.pointer, target: 'item', dx: e.clientX - s.start.x, dy: e.clientY - s.start.y, pointers: 1 }) === 'select';
  if (!tapped) return;
  if (opts.current.selectedId !== s.id) opts.current.select(s.id);
  opts.current.onTap?.(s.id, s.wasSelected);
}

export function useMarkerDrag(options: MarkerDragOptions) {
  const opts = useRef(options);
  opts.current = options;
  const session = useRef<Session | null>(null);
  const tiles = useMarkerTileDrag(opts);

  const finish = useCallback((save: boolean) => {
    const s = session.current;
    session.current = null;
    if (!s || s.phase === 'pending') return;
    delete s.section.dataset.carrying;
    if (save) opts.current.commit('marker');
    else opts.current.cancelEdit();
  }, []);

  const onPointerDown = useCallback((e: ReactPointerEvent<HTMLElement>) => {
    const o = opts.current;
    if (!o.enabled || e.button !== 0 || !(e.target instanceof Element)) return;
    const target = e.target;
    const tileNode = target.closest<HTMLElement>(TILE);
    if (tileNode) {
      if (!session.current) tiles.press(tileNode, e);
      return;
    }
    if (target.closest(DRAG_IGNORED) && !target.closest(HANDLE)) return;
    const node = target.closest<HTMLElement>(MARKER);
    if (!node) {
      if (o.selectedId !== null && target.closest(PAPER)) o.select(null);
      return;
    }
    const grabbed = !session.current && grabMarker(e, target, node, o);
    if (!grabbed) return;
    session.current = grabbed;
    // A finger may be on its way to a page turn: it selects when it is lifted without having moved.
    if (grabbed.pointer === 'touch' && !grabbed.wasSelected) return;
    // Without this a mouse drag over the page also starts a text selection, which steals the pointer capture.
    e.preventDefault();
    if (o.selectedId !== grabbed.id) o.select(grabbed.id);
    e.currentTarget.setPointerCapture?.(e.pointerId);
  }, [tiles]);

  const onPointerMove = useCallback((e: ReactPointerEvent<HTMLElement>) => {
    if (tiles.owns(e.pointerId)) return tiles.move(e);
    const s = session.current;
    if (!s || s.pointerId !== e.pointerId) return;
    const o = opts.current;
    if (s.phase === 'pending') {
      const intent = intentOf(s, e);
      if (intent === 'turn') {
        session.current = null;
        if (o.selectedId !== null) o.select(null);
        return;
      }
      if (intent !== 'drag' && intent !== 'resize' && intent !== 'rotate') return;
      startCarry(s, intent, o);
    }
    carry(s, e, o);
  }, [tiles]);

  const onPointerUp = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      if (tiles.owns(e.pointerId)) return tiles.drop(e);
      const s = session.current;
      if (s?.pointerId !== e.pointerId) return;
      if (s.phase === 'pending' && !s.handle) tap(s, e, opts);
      finish(true);
    },
    [finish, tiles],
  );

  const onPointerCancel = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      if (tiles.owns(e.pointerId)) return tiles.end();
      if (session.current?.pointerId !== e.pointerId) return;
      finish(false);
    },
    [finish, tiles],
  );

  const onLostPointerCapture = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      if (tiles.owns(e.pointerId)) return;
      if (session.current?.pointerId === e.pointerId && lostOwnCapture(e)) finish(false);
    },
    [finish, tiles],
  );

  const cancel = useCallback((): boolean => {
    if (tiles.active()) return tiles.cancel();
    if (session.current?.phase === undefined || session.current.phase === 'pending') return false;
    finish(false);
    return true;
  }, [finish, tiles]);

  return { onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onLostPointerCapture, cancel, active: () => session.current !== null || tiles.active() };
}
