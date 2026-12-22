import { useLayoutEffect, useRef, type CSSProperties, type MutableRefObject, type ReactNode, type Ref } from 'react';
import {
  AUTO_LIFT_PX,
  MARKER_FOLD_BLEED,
  SETTLE_AUTO_MS,
  SETTLE_DRAG_MS,
  SETTLE_DRAG_PX_PER_MS,
  TURN_STYLE,
} from '../config/motion';
import { BOOK_FRAME_STYLE, BOOK_LAYERS } from '../config/shell';
import { PAGE_H, PAGE_W } from '../config/stage';
import type { BookLeaf } from '../domain/bookSequence';
import type { BookMode } from '../domain/stageScale';
import {
  FLAT_FOLD,
  backClip,
  backMatrix,
  clampCorner,
  easeInOutQuad,
  easeOutCubic,
  foldLine,
  foldWindow,
  followShare,
  frontClip,
  shouldComplete,
  turnFlatness,
  turnRelief,
  type FoldLine,
  type Matrix6,
  type Point,
} from '../domain/turnGeometry';
import { HIDDEN_POSE, markerPoser, type MarkerPose } from './markerTurn';
import type { TurnDrive } from './turnDrive';

export interface SpreadView {
  left?: BookLeaf;
  right?: BookLeaf;
}

export type TurnDirection = 'next' | 'prev';
export type TurnDriver = 'pointer' | 'auto';

interface TurnLayerProps {
  from: SpreadView;
  to: SpreadView;
  dir: TurnDirection;
  driver: TurnDriver;
  mode: BookMode;
  grab: 'top' | 'bottom';
  drive: MutableRefObject<TurnDrive>;
  renderLeaf: (leaf: BookLeaf | undefined) => ReactNode;
  /** The sheet is let go and lands on its own, forward or back. */
  onSettle?: (completes: boolean) => void;
  onDone: (completed: boolean) => void;
}

const PAGE = { w: PAGE_W, h: PAGE_H };
const FILL: CSSProperties = { position: 'absolute', left: 0, top: 0, width: PAGE_W, height: PAGE_H };
const flipX = (pts: readonly Point[]): Point[] => pts.map((p) => ({ x: PAGE_W - p.x, y: p.y }));
/** Mirrors a page about its own upright middle. */
const FLIP = `matrix(-1,0,0,1,${PAGE_W},0)`;
const css = (m: Matrix6) => `matrix(${m.map((v) => v.toFixed(5)).join(',')})`;
/** Longer than the lying part and the flap ever reach from the crease. */
const WINDOW_REACH = 2 * (PAGE_W + PAGE_H);
const MOVING: CSSProperties = { transformOrigin: '0 0', willChange: 'transform' };
const WINDOW: CSSProperties = { ...MOVING, position: 'absolute', left: 0, top: 0, width: WINDOW_REACH, height: WINDOW_REACH, overflow: 'hidden' };
const FRAME_MS = 1000 / 60;
const polygon = (pts: readonly Point[]) => `polygon(${pts.map((p) => `${p.x.toFixed(1)}px ${p.y.toFixed(1)}px`).join(',')})`;

function faces(from: SpreadView, to: SpreadView, dir: TurnDirection, mode: BookMode) {
  if (mode === 'single') {
    return dir === 'next'
      ? { front: from.right, back: undefined, under: to.right, mirrored: false, reverse: false }
      : { front: to.right, back: undefined, under: undefined, mirrored: false, reverse: true };
  }
  return dir === 'next'
    ? { front: from.right, back: to.left, under: to.right, mirrored: false, reverse: false }
    : { front: from.left, back: to.right, under: to.left, mirrored: true, reverse: false };
}

export function TurnLayer({ from, to, dir, driver, mode, grab, drive, renderLeaf, onSettle, onDone }: TurnLayerProps) {
  const { front, back, under, mirrored, reverse } = faces(from, to, dir, mode);
  const rootRef = useRef<HTMLDivElement>(null);
  const frontRef = useRef<HTMLDivElement>(null);
  const frontWindowRef = useRef<HTMLDivElement>(null);
  const backWindowRef = useRef<HTMLDivElement>(null);
  const shadowRef = useRef<HTMLSpanElement>(null);
  const backRef = useRef<HTMLDivElement>(null);
  const shadeRef = useRef<HTMLDivElement>(null);
  const castRef = useRef<HTMLDivElement>(null);
  const tintRef = useRef<HTMLSpanElement>(null);
  const gutterRef = useRef<HTMLSpanElement>(null);
  const single = mode === 'single';
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  const settleRef = useRef(onSettle);
  settleRef.current = onSettle;

  useLayoutEffect(() => {
    const root = rootRef.current;
    const frontEl = frontRef.current;
    const frontWindow = frontWindowRef.current;
    const backWindow = backWindowRef.current;
    const shadow = shadowRef.current;
    const backEl = backRef.current;
    const shade = shadeRef.current;
    const cast = castRef.current;
    const tint = tintRef.current;
    const gutter = gutterRef.current;
    if (!root || !frontEl || !frontWindow || !backWindow || !shadow || !backEl || !shade || !cast || !tint || !gutter) return;

    const rect = root.getBoundingClientRect();
    const scale = rect.width / PAGE_W || 1;
    const cy = grab === 'top' ? 0 : PAGE_H;
    const rest: Point = { x: PAGE_W, y: cy };
    const far: Point = { x: -PAGE_W, y: cy };
    const start = reverse ? far : rest;
    const end = reverse ? rest : far;
    const hinge: Point = { x: 0, y: cy };
    const toSheet = (p: Point): Point => {
      const lx = (p.x - rect.left) / scale;
      return { x: mirrored ? PAGE_W - lx : lx, y: (p.y - rect.top) / scale };
    };

    let held: Point = start;
    /** `swing` runs 0 at the flat resting sheet to 1 at the flat landed one. */
    const land = (swing: number) => {
      const flat = turnFlatness(swing);
      const relief = turnRelief(swing);
      shadow.style.opacity = relief.toFixed(3);
      shade.style.opacity = relief.toFixed(3);
      cast.style.opacity = relief.toFixed(3);
      tint.style.opacity = (1 - flat).toFixed(3);
      gutter.style.opacity = flat.toFixed(3);
      if (single) backWindow.style.opacity = (1 - flat).toFixed(3);
    };
    const progress = () => Math.min(1, Math.max(0, (start.x - held.x) / (start.x - end.x)));
    const markers = markerPoser(root);
    /** `flat` rides on the part still lying, `lifted` on the part turned over. A single page has no far side to land on: there the marker fades in at its new edge. */
    const poseMarkers = (flat: MarkerPose, lifted: MarkerPose) => {
      if (!single) return markers.pose(flat, lifted);
      const turned = progress();
      if (reverse) markers.pose({ opacity: 1 - turned }, flat);
      else markers.pose(flat, { opacity: turned });
    };
    const strip = (el: HTMLElement, at: Point, angle: number, length: number) => {
      el.style.transform = `translate(${at.x}px,${at.y}px) rotate(${angle}rad) scaleX(${length / TURN_STYLE.stripUnit})`;
    };
    const cut = (fold: FoldLine, lifted: boolean) => {
      const { toSheet, fromSheet } = foldWindow(fold, WINDOW_REACH);
      frontWindow.style.transform = css(toSheet);
      frontEl.style.transform = css(fromSheet);
      backWindow.style.transform = css(toSheet);
      backWindow.style.visibility = lifted ? '' : 'hidden';
      cast.style.visibility = lifted ? '' : 'hidden';
      return css(fromSheet);
    };
    const place = (wanted: Point, swing?: number) => {
      held = clampCorner(wanted, hinge, PAGE);
      land(swing ?? (rest.x - held.x) / (rest.x - far.x));
      const dx = rest.x - held.x;
      const dy = rest.y - held.y;
      const d = Math.hypot(dx, dy);
      if (d < 0.5) {
        cut(FLAT_FOLD(PAGE), false);
        poseMarkers({}, HIDDEN_POSE);
        return;
      }
      const fold = foldLine(held, rest);
      const lying = frontClip(fold, PAGE, MARKER_FOLD_BLEED);
      const raised = backClip(fold, PAGE, MARKER_FOLD_BLEED);
      const over = `matrix(${backMatrix(fold).join(',')}) ${FLIP}`;
      poseMarkers(
        lying.length < 3 ? HIDDEN_POSE : { clip: polygon(mirrored ? flipX(lying) : lying) },
        raised.length < 3 ? HIDDEN_POSE : { clip: polygon(mirrored ? raised : flipX(raised)), transform: mirrored ? `${FLIP} ${over} ${FLIP}` : over }
      );
      const nx = dx / d;
      const ny = dy / d;
      const mx = (rest.x + held.x) / 2;
      const my = (rest.y + held.y) / 2;
      const half = Math.max(d / 2, 2);
      backEl.style.transform = `${cut(fold, true)} ${over}`;
      strip(shade, { x: PAGE_W - mx, y: my }, Math.atan2(ny, -nx), half);
      strip(cast, { x: mx, y: my }, Math.atan2(ny, nx), Math.min(TURN_STYLE.castLength, half));
    };

    const clientDirection = (end.x > start.x ? 1 : -1) * (mirrored ? -1 : 1);

    let raf = 0;
    let last: number | null = null;
    let settling: { from: Point; to: Point; ms: number; t0: number | null; complete: boolean } | null = null;
    let finished = false;
    const settle = (complete: boolean) => {
      const target = complete ? end : start;
      const distance = Math.hypot(target.x - held.x, target.y - held.y);
      const [minMs, maxMs] = SETTLE_DRAG_MS;
      const ms = driver === 'auto' ? SETTLE_AUTO_MS : Math.max(minMs, Math.min(maxMs, distance * SETTLE_DRAG_PX_PER_MS));
      settling = { from: held, to: target, ms, t0: null, complete };
      settleRef.current?.(complete);
    };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const share = followShare(last === null ? FRAME_MS : now - last);
      last = now;
      if (!settling) {
        const release = drive.current.release;
        if (release) {
          settle(!release.cancelled && shouldComplete(progress(), release.vx * clientDirection));
        } else if (drive.current.pointer) {
          const target = toSheet(drive.current.pointer);
          place({ x: held.x + (target.x - held.x) * share, y: held.y + (target.y - held.y) * share });
          return;
        } else return;
      }
      const s = settling;
      if (!s) return;
      s.t0 ??= now;
      const k = Math.min(1, (now - s.t0) / s.ms);
      const eased = driver === 'auto' ? easeInOutQuad(k) : easeOutCubic(k);
      const arch = driver === 'auto' ? (cy > PAGE_H / 2 ? -1 : 1) * AUTO_LIFT_PX * Math.sin(Math.PI * eased) : 0;
      const clock = driver === 'auto' ? (reverse ? 1 - k : k) : undefined;
      place({ x: s.from.x + (s.to.x - s.from.x) * eased, y: s.from.y + (s.to.y - s.from.y) * eased + arch }, clock);
      if (k >= 1 && !finished) {
        finished = true;
        cancelAnimationFrame(raf);
        doneRef.current(s.complete);
      }
    };

    place(start);
    if (driver === 'auto') settle(true);
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      markers.clear();
    };
  }, [driver, grab, drive, mirrored, reverse, single]);

  const page = (leaf: BookLeaf | undefined) => (
    <div style={{ ...FILL, transform: mirrored ? 'scaleX(-1)' : undefined }}>{renderLeaf(leaf)}</div>
  );
  /** The paper of a moving side. A picture as the background of the moving element itself is painted again on every frame. */
  const sheet = (background: string) => <div aria-hidden="true" style={{ ...FILL, background }} />;
  /** The same gutter shading the flat leaf carries, so the swap changes nothing. */
  const gutterShade = (testId: string, side: 'leftShade' | 'rightShade', ref?: Ref<HTMLSpanElement>) => (
    <span ref={ref} data-testid={testId} aria-hidden="true" className="absolute inset-0" style={{ background: BOOK_FRAME_STYLE[side], willChange: ref ? 'opacity' : undefined }} />
  );
  const strip: CSSProperties = { position: 'absolute', left: 0, top: -TURN_STYLE.strip / 2, width: TURN_STYLE.stripUnit, height: TURN_STYLE.strip, transformOrigin: '0 50%', willChange: 'transform' };

  return (
    <div ref={rootRef} data-testid="book-turn" data-turn-driver={driver} aria-hidden="true" className="pointer-events-none absolute left-0 top-0" style={{ width: PAGE_W, height: PAGE_H, zIndex: BOOK_LAYERS.turn }}>
      <div style={{ ...FILL, transform: mirrored ? 'scaleX(-1)' : undefined, transformOrigin: '50% 0' }}>
        {!reverse && (
          <div data-testid="turn-under" style={{ ...FILL, zIndex: 1, background: TURN_STYLE.paperFront }}>
            {page(under)}
            {gutterShade('turn-under-gutter', 'rightShade')}
          </div>
        )}
        <div style={{ ...FILL, zIndex: 2, overflow: 'hidden' }}>
          <div ref={castRef} data-testid="turn-cast" style={{ ...strip, background: TURN_STYLE.cast }} />
        </div>
        <div ref={frontWindowRef} style={{ ...WINDOW, zIndex: 3 }}>
          <div ref={frontRef} data-testid="turn-front" style={{ ...FILL, ...MOVING, overflow: 'hidden' }}>
            {sheet(TURN_STYLE.paperFront)}
            {page(front)}
            {gutterShade('turn-front-gutter', 'rightShade')}
          </div>
        </div>
        <div ref={backWindowRef} style={{ ...WINDOW, zIndex: 4 }}>
          <div ref={backRef} data-testid="turn-back" style={{ ...FILL, ...MOVING }}>
            {sheet(TURN_STYLE.paperBack)}
            <span ref={shadowRef} aria-hidden="true" className="absolute inset-0" style={{ boxShadow: TURN_STYLE.backShadow, willChange: 'opacity' }} />
            <div style={{ ...FILL, overflow: 'hidden' }}>
              {back !== undefined && page(back)}
              {gutterShade('turn-back-gutter', 'leftShade', gutterRef)}
              <span ref={tintRef} data-testid="turn-back-tint" aria-hidden="true" className="absolute inset-0 z-[4]" style={{ background: TURN_STYLE.backTint, willChange: 'opacity' }} />
              <div ref={shadeRef} data-testid="turn-shade" className="absolute z-[5]" style={{ ...strip, background: TURN_STYLE.shade }} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
