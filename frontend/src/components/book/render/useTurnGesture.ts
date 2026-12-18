import { useRef, type MutableRefObject, type PointerEvent as ReactPointerEvent } from 'react';
import { TOP_GRAB_FRACTION, TURN_HORIZONTAL_RATIO, TURN_START_PX } from '../config/motion';
import type { TurnDirection } from './TurnLayer';
import type { TurnDrive } from './turnDrive';

/** Controls and in-place editors keep their own pointer handling. In design mode a placed element is picked up by a drag, so only empty paper turns the page there; when reading, elements are not movable and a swipe over them turns it. */
const NOT_EMPTY_PAPER =
  'button, a, input, textarea, select, [contenteditable="true"], [data-no-book-swipe="true"], [data-mode="design"] [data-element-id]';
const PAPER = '[data-testid="book-page"], [data-testid="book-cover"]';

interface Gesture {
  id: number;
  x0: number;
  y0: number;
  grab: 'top' | 'bottom';
  lastX: number;
  lastT: number;
  vx: number;
  started: boolean;
  dead: boolean;
}

interface Options {
  /** False while a turn is already running. */
  enabled: boolean;
  canStep: (dir: TurnDirection) => boolean;
  onStart: (dir: TurnDirection, grab: 'top' | 'bottom') => void;
  drive: MutableRefObject<TurnDrive>;
}

/** Pointer handlers for a horizontal drag on empty paper. React hears only the start; every move after it is a ref write. */
export function useTurnGesture({ enabled, canStep, onStart, drive }: Options) {
  const gesture = useRef<Gesture | null>(null);

  const onPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    if (!enabled || event.button > 0 || !(event.target instanceof Element)) return;
    if (event.target.closest(NOT_EMPTY_PAPER)) return;
    const paper = event.target.closest(PAPER);
    if (!paper) return;
    // A press whose up/cancel never arrived must not block every later press.
    const box = paper.getBoundingClientRect();
    gesture.current = {
      id: event.pointerId,
      x0: event.clientX,
      y0: event.clientY,
      grab: box.height > 0 && (event.clientY - box.top) / box.height < TOP_GRAB_FRACTION ? 'top' : 'bottom',
      lastX: event.clientX,
      lastT: event.timeStamp,
      vx: 0,
      started: false,
      dead: false,
    };
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const g = gesture.current;
    if (!g || event.pointerId !== g.id || g.dead) return;
    const dt = event.timeStamp - g.lastT;
    if (dt > 0) {
      g.vx = (event.clientX - g.lastX) / dt;
      g.lastX = event.clientX;
      g.lastT = event.timeStamp;
    }
    if (g.started) {
      drive.current.pointer = { x: event.clientX, y: event.clientY };
      return;
    }
    const dx = event.clientX - g.x0;
    const dy = event.clientY - g.y0;
    if (Math.abs(dx) <= TURN_START_PX || Math.abs(dx) <= Math.abs(dy) * TURN_HORIZONTAL_RATIO) return;
    const dir: TurnDirection = dx < 0 ? 'next' : 'prev';
    if (!canStep(dir)) {
      g.dead = true;
      return;
    }
    g.started = true;
    drive.current = {
      origin: { x: g.x0, y: g.y0 },
      pointer: { x: event.clientX, y: event.clientY },
      release: null,
    };
    window.getSelection()?.removeAllRanges();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    onStart(dir, g.grab);
  };

  const finish = (event: ReactPointerEvent<HTMLElement>, cancelled: boolean) => {
    const g = gesture.current;
    if (!g || event.pointerId !== g.id) return;
    gesture.current = null;
    if (g.started) drive.current.release = { vx: g.vx, cancelled };
  };

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: (event: ReactPointerEvent<HTMLElement>) => finish(event, false),
    onPointerCancel: (event: ReactPointerEvent<HTMLElement>) => finish(event, true),
    onLostPointerCapture: (event: ReactPointerEvent<HTMLElement>) => finish(event, true),
  };
}
