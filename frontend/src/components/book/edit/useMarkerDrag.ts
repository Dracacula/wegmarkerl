import { useCallback, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import type { JournalMarker, JournalMarkerAnchor } from '../domain/bookMarkers';
import type { LeafSide } from '../domain/markerAdd';
import { MARKER_CATALOG } from '../domain/catalog';
import { normalizeAngle } from '../domain/geometry';
import { decide, type Input } from '../domain/gestures';
import { clampSticky, markerEdgeAt, clampOffset, resizeSticky, slideEdgeMarker, spineSideOf, type EdgeKind, type MarkerEdge, type StickyBox } from '../domain/markerGeometry';
import { MARKER_DROP_SLACK_PX, MARKER_GHOST } from '../config/markerKinds';
import { lostOwnCapture } from '../pointerCapture';

export interface MarkerDragOptions {
  enabled: boolean;
  markers: readonly JournalMarker[];
  selectedId: string | null;
  select(id: string | null): void;
  patch(id: string, patch: Partial<JournalMarker>): void;
  /** Called once when a press turns into a drag: it flushes pending history and remembers the start. */
  begin(): void;
  commit(label: string): void;
  /** A drag began: the carried note goes on top. */
  raise?(id: string): void;
  /** The spine under a sticky: which side of the book a leaf is, and where a box relative to it lands. */
  spine?: {
    sideOf(leafKey: string): LeafSide;
    place(box: StickyBox, leafKey: string): { box: StickyBox; anchor?: JournalMarkerAnchor };
  };
  /** Puts the document back to where `begin` found it. */
  cancelEdit(): void;
  /** A press on a marker that neither moved nor dragged a handle. */
  onTap?(id: string, wasSelected: boolean): void;
  /** A tray tile was dragged and released over a leaf: where, in percent of that leaf (outside 0..100 when it is just past the edge). */
  onTileDrop?(kind: string, leafKey: string, point: { x: number; y: number }): void;
}

type Phase = 'pending' | 'drag' | 'resize' | 'rotate';

interface Session {
  pointerId: number;
  pointer: Input['pointer'];
  id: string;
  /** Selected before this press: only then may it move. */
  wasSelected: boolean;
  section: HTMLElement;
  handle?: 'resize' | 'rotate';
  start: { x: number; y: number };
  marker: JournalMarker;
  leafKey: string;
  leaf: DOMRect;
  centre: { x: number; y: number };
  /** Edge markers: the edge and offset the slide is measured from, and the pointer position (page %) at that moment. */
  base: { edge: MarkerEdge; offset: number; pointer: { x: number; y: number } };
  phase: Phase;
}

interface TileSession {
  pointerId: number;
  pointer: Input['pointer'];
  kind: string;
  node: HTMLElement;
  start: { x: number; y: number };
  ghost?: HTMLElement;
}

const TILE = '[data-marker-tile]';
const LEAF_KEY = '[data-marker-leaf-key]';
const MARKER = '[data-marker-id]';
const HANDLE = '[data-marker-handle]';
const LEAF = '[data-marker-leaf]';
const PAPER = '[data-testid="book-page"], [data-testid="book-cover"]';
const IGNORED = 'input, textarea, select, button, a, [contenteditable="true"], [data-no-book-swipe="true"], [data-design-ui="true"]';

const pointerType = (e: ReactPointerEvent): Input['pointer'] => (e.pointerType === 'touch' ? 'touch' : e.pointerType === 'pen' ? 'pen' : 'mouse');
const pct = (e: { clientX: number; clientY: number }, leaf: DOMRect) => ({ x: ((e.clientX - leaf.left) / leaf.width) * 100, y: ((e.clientY - leaf.top) / leaf.height) * 100 });

/** Pointer handling for ribbons, tabs and sticky notes in design mode. Only a finger that swipes over an unselected marker reaches the page turn. */
export function useMarkerDrag(options: MarkerDragOptions) {
  const opts = useRef(options);
  opts.current = options;
  const session = useRef<Session | null>(null);
  const tile = useRef<TileSession | null>(null);

  const endTile = useCallback(() => {
    tile.current?.ghost?.remove();
    tile.current = null;
  }, []);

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
      if (!tile.current && !session.current && tileNode.dataset.markerTile) {
        tile.current = { pointerId: e.pointerId, pointer: pointerType(e), kind: tileNode.dataset.markerTile, node: tileNode, start: { x: e.clientX, y: e.clientY } };
      }
      return;
    }
    if (target.closest(IGNORED) && !target.closest(HANDLE)) return;
    const node = target.closest<HTMLElement>(MARKER);
    if (!node) {
      if (o.selectedId !== null && target.closest(PAPER)) o.select(null);
      return;
    }
    const marker = o.markers.find((m) => m.id === node.dataset.markerId);
    const leafNode = node.closest<HTMLElement>(LEAF);
    if (!marker || !leafNode || session.current) return;
    const leaf = leafNode.getBoundingClientRect();
    const box = node.getBoundingClientRect();
    const handle = target.closest<HTMLElement>(HANDLE)?.dataset.markerHandle as Session['handle'];
    const start = { x: e.clientX, y: e.clientY };
    session.current = {
      pointerId: e.pointerId,
      pointer: pointerType(e),
      id: marker.id,
      wasSelected: o.selectedId === marker.id,
      section: e.currentTarget,
      handle,
      start,
      marker,
      leafKey: leafNode.dataset.markerLeafKey ?? '',
      leaf,
      centre: { x: box.left + box.width / 2, y: box.top + box.height / 2 },
      base: { edge: (marker.edge as MarkerEdge) ?? 'top', offset: marker.offset ?? 50, pointer: pct(e, leaf) },
      phase: 'pending',
    };
    // A finger may be on its way to a page turn: it selects when it is lifted without having moved.
    if (session.current.pointer === 'touch' && !session.current.wasSelected) return;
    // Without this a mouse drag over the page also starts a text selection, which steals the pointer capture.
    e.preventDefault();
    if (o.selectedId !== marker.id) o.select(marker.id);
    e.currentTarget.setPointerCapture?.(e.pointerId);
  }, []);

  const moveTile = useCallback((t: TileSession, e: ReactPointerEvent<HTMLElement>) => {
    if (!t.ghost) {
      const decision = decide({ pointer: t.pointer, target: 'tray', dx: e.clientX - t.start.x, dy: e.clientY - t.start.y, pointers: 1 });
      if (decision !== 'drag') return;
      const box = t.node.getBoundingClientRect();
      const ghost = t.node.cloneNode(true) as HTMLElement;
      ghost.querySelectorAll('[data-testid]').forEach((n) => n.removeAttribute('data-testid'));
      ghost.removeAttribute('data-testid');
      ghost.removeAttribute('data-marker-tile');
      ghost.setAttribute('data-marker-ghost', t.kind);
      ghost.setAttribute('aria-hidden', 'true');
      Object.assign(ghost.style, { position: 'fixed', left: '0', top: '0', width: `${box.width}px`, height: `${box.height}px`, pointerEvents: 'none', zIndex: MARKER_GHOST.zIndex, opacity: MARKER_GHOST.opacity });
      document.body.appendChild(ghost);
      t.ghost = ghost;
      e.currentTarget.setPointerCapture?.(e.pointerId);
      window.getSelection()?.removeAllRanges();
    }
    const box = t.node.getBoundingClientRect();
    t.ghost.style.transform = `translate(${e.clientX - box.width / 2}px, ${e.clientY - box.height / 2}px)`;
  }, []);

  const onPointerMove = useCallback((e: ReactPointerEvent<HTMLElement>) => {
    if (tile.current?.pointerId === e.pointerId) return moveTile(tile.current, e);
    const s = session.current;
    if (!s || s.pointerId !== e.pointerId) return;
    const o = opts.current;
    const dx = e.clientX - s.start.x;
    const dy = e.clientY - s.start.y;
    if (s.phase === 'pending') {
      const decision = decide({ pointer: s.pointer, target: s.handle ? 'handle' : s.wasSelected ? 'selected-item' : 'item', dx, dy, pointers: 1, handle: s.handle });
      if (decision === 'turn') {
        session.current = null;
        if (o.selectedId !== null) o.select(null);
        return;
      }
      if (decision !== 'drag' && decision !== 'resize' && decision !== 'rotate') return;
      s.phase = decision;
      window.getSelection()?.removeAllRanges();
      if (decision === 'drag') s.section.dataset.carrying = 'true';
      o.begin();
      if (decision === 'drag') o.raise?.(s.id);
    }
    const { marker, leaf } = s;
    if (s.phase === 'rotate') {
      const angle = (Math.atan2(e.clientX - s.centre.x, -(e.clientY - s.centre.y)) * 180) / Math.PI;
      const { minRotation, maxRotation } = MARKER_CATALOG.sticky;
      o.patch(s.id, { rotation: Math.min(maxRotation, Math.max(minRotation, normalizeAngle(angle))) });
      return;
    }
    if (s.phase === 'resize') {
      const side = o.spine && spineSideOf(o.spine.sideOf(s.leafKey));
      const { x, y, w } = resizeSticky({ x: marker.x ?? 0, y: marker.y ?? 0, w: marker.w ?? 0 }, marker.rotation ?? 0, dx, dy, leaf.width, side);
      o.patch(s.id, { x, y, w });
      return;
    }
    if (marker.kind === 'sticky') {
      const box = { x: (marker.x ?? 0) + (dx / leaf.width) * 100, y: (marker.y ?? 0) + (dy / leaf.height) * 100, w: marker.w ?? 0 };
      const placed = o.spine?.place(box, s.leafKey);
      o.patch(s.id, placed ? { ...placed.box, anchor: placed.anchor ?? marker.anchor } : clampSticky(box));
      return;
    }
    const point = pct(e, leaf);
    const kind = marker.kind as EdgeKind;
    const edge = markerEdgeAt(kind, point);
    if (edge !== s.base.edge) {
      const next = slideEdgeMarker(kind, point);
      s.base = { ...next, pointer: point };
      o.patch(s.id, next);
      return;
    }
    const along = edge === 'top' || edge === 'bottom' ? point.x - s.base.pointer.x : point.y - s.base.pointer.y;
    o.patch(s.id, { edge, offset: clampOffset(kind, edge, s.base.offset + along) });
  }, [moveTile]);

  const dropTile = useCallback(
    (t: TileSession, e: ReactPointerEvent<HTMLElement>) => {
      const dropped = t.ghost !== undefined;
      endTile();
      if (!dropped) return;
      // The drag ends on the section, so the tile's own click would add a second marker.
      const swallow = (event: Event) => event.stopPropagation();
      window.addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
      const slack = MARKER_DROP_SLACK_PX;
      for (const leafNode of e.currentTarget.querySelectorAll<HTMLElement>(LEAF_KEY)) {
        const box = leafNode.getBoundingClientRect();
        if (e.clientX < box.left - slack || e.clientX > box.right + slack || e.clientY < box.top - slack || e.clientY > box.bottom + slack) continue;
        opts.current.onTileDrop?.(t.kind, leafNode.dataset.markerLeafKey ?? '', pct(e, box));
        return;
      }
    },
    [endTile],
  );

  const onPointerUp = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      if (tile.current?.pointerId === e.pointerId) return dropTile(tile.current, e);
      const s = session.current;
      if (s?.pointerId !== e.pointerId) return;
      if (s.phase === 'pending' && !s.handle) {
        const tapped = s.wasSelected || decide({ pointer: s.pointer, target: 'item', dx: e.clientX - s.start.x, dy: e.clientY - s.start.y, pointers: 1 }) === 'select';
        if (tapped && opts.current.selectedId !== s.id) opts.current.select(s.id);
        if (tapped) opts.current.onTap?.(s.id, s.wasSelected);
      }
      finish(true);
    },
    [finish, dropTile],
  );

  const onPointerCancel = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      if (tile.current?.pointerId === e.pointerId) return endTile();
      if (session.current?.pointerId !== e.pointerId) return;
      finish(false);
    },
    [finish, endTile],
  );

  const onLostPointerCapture = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      if (tile.current?.pointerId === e.pointerId) return;
      if (session.current?.pointerId === e.pointerId && lostOwnCapture(e)) finish(false);
    },
    [finish],
  );

  /** Escape mid-drag: true when a drag was running and has been undone. */
  const cancel = useCallback((): boolean => {
    if (tile.current) {
      const carrying = tile.current.ghost !== undefined;
      endTile();
      return carrying;
    }
    if (session.current?.phase === undefined || session.current.phase === 'pending') return false;
    finish(false);
    return true;
  }, [finish, endTile]);

  return { onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onLostPointerCapture, cancel, active: () => session.current !== null || tile.current !== null };
}
