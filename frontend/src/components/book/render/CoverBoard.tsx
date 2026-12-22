import { useLayoutEffect, useRef, type CSSProperties, type MutableRefObject, type ReactNode } from 'react';
import { COVER_BOARD, COVER_BOARD_PX, TURN_STYLE } from '../config/motion';
import { PAGE_H, PAGE_W } from '../config/stage';
import { BOARD_RADIUS, BOOK_FRAME, BOOK_FRAME_STYLE, BOOK_LAYERS } from '../config/shell';
import { coverSlideOffset, easeInOutQuad, easeOutCubic, shouldComplete, turnFlatness } from '../domain/turnGeometry';
import type { BookMode } from '../domain/stageScale';
import type { TurnDriver } from './TurnLayer';
import { markerPoser } from './markerTurn';
import type { TurnDrive } from './turnDrive';
import { BOOK_FRAME_NODE } from '../selectors';

/** The board covers its page block plus the margin on every side; its layout box stays the page size. */
const BOARD_W = PAGE_W + 2 * BOOK_FRAME.margin;
const BOARD_H = PAGE_H + 2 * BOOK_FRAME.margin;

export function CoverBoard({ children }: { children?: ReactNode }) {
  return (
    <div
      data-testid="book-cover"
      className="relative"
      style={{
        width: BOARD_W,
        height: BOARD_H,
        margin: -BOOK_FRAME.margin,
        borderRadius: BOARD_RADIUS.single,
        background: BOOK_FRAME_STYLE.background,
        boxShadow: BOOK_FRAME_STYLE.edge,
      }}
    >
      {children}
    </div>
  );
}

export type BoardDirection = 'open' | 'close';

interface CoverBoardTurnProps {
  dir: BoardDirection;
  mode: BookMode;
  driver: TurnDriver;
  drive: MutableRefObject<TurnDrive>;
  front: ReactNode;
  back: ReactNode;
  onSettle?: (completes: boolean) => void;
  onDone: (completed: boolean) => void;
}

const FACE: CSSProperties = { position: 'absolute', inset: 0, backfaceVisibility: 'hidden' };
/** The linen of a face. A picture as the background of the moving element itself is painted again on every frame. */
const LINEN: CSSProperties = { position: 'absolute', inset: 0, borderRadius: 'inherit', background: TURN_STYLE.boardFace, boxShadow: BOOK_FRAME_STYLE.edge };
const SHADE: CSSProperties = { position: 'absolute', inset: 0, borderRadius: 'inherit', background: '#000', opacity: 'var(--sh, 0)', pointerEvents: 'none' };
/** The inside face ends at the spine, not a board margin past it, and is square there like the open case. */
const BACK: CSSProperties = { ...FACE, right: BOOK_FRAME.margin, borderRadius: `${BOARD_RADIUS.open} 0 0 ${BOARD_RADIUS.open}`, transformOrigin: `${BOARD_W / 2}px 50%` };
const backTransform = (depth: number) => `rotateY(180deg) translateZ(${depth}px)`;
/** The board's swing about the spine, for a page-sized box with its origin in the top left corner; `back` lies on the inside of the board. */
const onBoard = (deg: number, back: boolean) =>
  `translateY(${PAGE_H / 2}px) perspective(${COVER_BOARD.perspective}px) rotateY(${deg.toFixed(2)}deg)${back ? ` translateX(${PAGE_W / 2}px) rotateY(180deg) translateX(${-PAGE_W / 2}px)` : ''} translateY(${-PAGE_H / 2}px)`;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function CoverBoardTurn({ dir, mode, driver, drive, front, back, onSettle, onDone }: CoverBoardTurnProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const castRef = useRef<HTMLDivElement>(null);
  const backRef = useRef<HTMLDivElement>(null);
  const gutterRef = useRef<HTMLSpanElement>(null);
  const edgeRef = useRef<HTMLElement>(null);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  const settleRef = useRef(onSettle);
  settleRef.current = onSettle;

  useLayoutEffect(() => {
    const root = rootRef.current;
    const board = boardRef.current;
    const cast = castRef.current;
    const backFace = backRef.current;
    const gutter = gutterRef.current;
    const edge = edgeRef.current;
    if (!root || !board || !cast || !backFace || !gutter || !edge) return;
    const open = mode === 'single' ? COVER_BOARD.singleOpenDeg : COVER_BOARD.spreadOpenDeg;
    const start = dir === 'open' ? 0 : open;
    const end = dir === 'open' ? open : 0;
    const rect = root.getBoundingClientRect();
    const scale = rect.width / PAGE_W || 1;
    const limit = Math.cos((open * Math.PI) / 180);
    const sheetX = (clientX: number) => (clientX - rect.left) / scale;
    const startX = drive.current.origin ? sheetX(drive.current.origin.x) : 0;

    const frameEl = mode === 'spread' ? root.closest<HTMLElement>(BOOK_FRAME_NODE) : null;
    const edges = frameEl ? Array.from(frameEl.querySelectorAll<HTMLElement>('[data-turn-edges]')) : [];
    /** `openness` runs 0 closed to 1 open; only the open end has a flat spread to hand over to. */
    const land = (openness: number) => {
      const flat = turnFlatness(openness);
      backFace.style.transform = backTransform(Number((COVER_BOARD_PX * (1 - flat)).toFixed(2)));
      edge.style.transform = `rotateY(90deg) scaleX(${(1 - flat).toFixed(3)})`;
      gutter.style.opacity = flat.toFixed(3);
      edges.forEach((el) => (el.style.opacity = flat.toFixed(3)));
      if (mode === 'single') root.style.opacity = (1 - flat).toFixed(3);
    };
    const markers = markerPoser(root);
    let angle = start;
    const set = (deg: number, openness = deg / open) => {
      angle = deg;
      land(openness);
      if (frameEl) frameEl.style.transform = `translateX(${coverSlideOffset(deg, open, PAGE_W).toFixed(2)}px)`;
      const outside = { transform: onBoard(deg, false) };
      const inside = mode === 'single' ? { opacity: clamp(deg / open, 0, 1) } : { transform: onBoard(deg, true) };
      if (dir === 'open') markers.pose(outside, inside);
      else markers.pose(inside, outside);
      const r = (deg * Math.PI) / 180;
      const s = Math.sin(-r);
      board.style.transform = `rotateY(${deg.toFixed(2)}deg)`;
      board.style.setProperty('--sh', (COVER_BOARD.shadeAlpha * s).toFixed(3));
      cast.style.transform = `scaleX(${(Math.cos(r) * COVER_BOARD.castScale).toFixed(4)})`;
      cast.style.opacity = (COVER_BOARD.castAlpha * s).toFixed(3);
    };
    const fromPointer = (clientX: number) => {
      const lx = sheetX(clientX);
      let c: number;
      if (dir === 'open') c = lx >= 0 ? lx / Math.max(COVER_BOARD.minGrabPx, startX) : lx / PAGE_W;
      else if (mode === 'spread') c = lx <= 0 ? -(lx / Math.min(-COVER_BOARD.minGrabPx, startX)) : lx / PAGE_W;
      else c = limit + ((clientX - (drive.current.origin?.x ?? clientX)) / scale / PAGE_W) * 1.25;
      set((-Math.acos(clamp(c, limit, 1)) * 180) / Math.PI);
    };

    let raf = 0;
    let finished = false;
    let settling: { from: number; to: number; ms: number; t0: number | null; complete: boolean } | null = null;
    const settle = (complete: boolean) => {
      const to = complete ? end : start;
      const ms = driver === 'auto' ? COVER_BOARD.autoMs : Math.max(COVER_BOARD.minDragMs, Math.abs(to - angle) * COVER_BOARD.dragMsPerDeg);
      settling = { from: angle, to, ms, t0: null, complete };
      settleRef.current?.(complete);
    };
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (!settling) {
        const release = drive.current.release;
        if (release) {
          const progress = clamp(Math.abs(angle - start) / Math.abs(end - start), 0, 1);
          const towardEnd = (dir === 'open' ? -1 : 1) * release.vx;
          settle(!release.cancelled && shouldComplete(progress, towardEnd));
        } else {
          if (drive.current.pointer) fromPointer(drive.current.pointer.x);
          return;
        }
      }
      const s = settling;
      if (!s) return;
      s.t0 ??= now;
      const k = Math.min(1, (now - s.t0) / s.ms);
      const clock = driver === 'auto' ? (dir === 'open' ? k : 1 - k) : undefined;
      set(s.from + (s.to - s.from) * (driver === 'auto' ? easeInOutQuad(k) : easeOutCubic(k)), clock);
      if (k >= 1 && !finished) {
        finished = true;
        cancelAnimationFrame(raf);
        doneRef.current(s.complete);
      }
    };

    set(start);
    if (driver === 'auto') settle(true);
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      markers.clear();
      if (frameEl) frameEl.style.transform = '';
    };
  }, [dir, mode, driver, drive]);

  const hinge: CSSProperties = { transformOrigin: `${BOOK_FRAME.margin}px 50%` };
  return (
    <div
      ref={rootRef}
      data-testid="book-board"
      data-board-dir={dir}
      aria-hidden="true"
      className="pointer-events-none absolute left-0 top-0"
      style={{ width: PAGE_W, height: PAGE_H, zIndex: BOOK_LAYERS.turn, perspective: COVER_BOARD.perspective, perspectiveOrigin: '0 50%' }}
    >
      <div
        ref={castRef}
        style={{ position: 'absolute', left: -BOOK_FRAME.margin, top: -BOOK_FRAME.margin / 2, width: BOARD_W, height: BOARD_H - BOOK_FRAME.margin, ...hinge, background: TURN_STYLE.boardShadow, filter: `blur(${COVER_BOARD.castBlurPx}px)` }}
      />
      <div ref={boardRef} style={{ position: 'absolute', left: -BOOK_FRAME.margin, top: -BOOK_FRAME.margin, width: BOARD_W, height: BOARD_H, ...hinge, transformStyle: 'preserve-3d' }}>
        <div style={{ ...FACE, borderRadius: BOARD_RADIUS.single }}>
          <span style={LINEN} />
          <div style={{ position: 'absolute', left: BOOK_FRAME.margin, top: BOOK_FRAME.margin }}>{front}</div>
          <span style={SHADE} />
        </div>
        <div ref={backRef} data-testid="board-back" style={{ ...BACK, transform: backTransform(COVER_BOARD_PX) }}>
          <span style={LINEN} />
          <div style={{ position: 'absolute', left: BOOK_FRAME.margin, top: BOOK_FRAME.margin }}>
            {back}
            <span ref={gutterRef} data-testid="board-back-gutter" style={{ position: 'absolute', inset: 0, borderRadius: '3px 0 0 3px', background: BOOK_FRAME_STYLE.leftShade }} />
          </div>
          <span style={SHADE} />
        </div>
        <i
          ref={edgeRef}
          style={{ position: 'absolute', left: BOARD_W, top: 3, width: COVER_BOARD_PX, height: BOARD_H - 6, transformOrigin: '0 50%', transform: 'rotateY(90deg)', background: 'var(--book-linen-edge)' }}
        />
      </div>
    </div>
  );
}
