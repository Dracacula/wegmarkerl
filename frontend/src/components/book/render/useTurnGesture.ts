import { useRef, type MutableRefObject, type PointerEvent as ReactPointerEvent } from 'react';
import { EDGE_TAP_PX, TOP_GRAB_FRACTION, TURN_HORIZONTAL_RATIO, TURN_START_PX } from '../config/motion';
import { edgeTapDirection, turnIntent, type PressTarget } from '../domain/turnIntent';
import { lostOwnCapture, pointerTypeOf, swallowNextClick, type PointerKind } from '../pointer';
import { itemUnderControl } from '../yieldToItem';
import { isOnText } from './textAt';
import type { TurnDirection } from './TurnLayer';
import type { TurnDrive } from './turnDrive';
import { ELEMENT, LEAF, LEFT_LEAF, MARKER, PAPER, RIGHT_LEAF, TEXT_FIELD } from '../selectors';

const NO_SWIPE = '[data-no-book-swipe="true"]';
const CONTROL = `button, a, input, textarea, select, [contenteditable="true"], ${NO_SWIPE}`;
const PREV_CURL = '[data-testid="book-turn-prev"]';
const TURN_CURL = `${PREV_CURL}, [data-testid="book-turn-next"]`;
const EDITABLE_TEXT = '[data-editable-text="true"]';
const SWIPE_THROUGH = '[data-turn-through="true"]';
const DRAG_TURNS = '[data-drag-turns="true"]';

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
  pointerType: PointerKind;
  release(): void;
  curl?: TurnDirection;
  tap?: { pointerType: PointerKind; box: { left: number; right: number }; outerLeft: boolean; outerRight: boolean };
}

export interface GestureContext {
  hasSelection: boolean;
}

interface Options {
  enabled: () => boolean;
  canStep: (dir: TurnDirection) => boolean;
  onStart: (dir: TurnDirection, grab: 'top' | 'bottom') => void;
  onEdgeTap: (dir: TurnDirection) => void;
  context: MutableRefObject<GestureContext>;
  drive: MutableRefObject<TurnDrive>;
}

function holdNativeDrag(onLetGo: () => void): () => void {
  const stop = (event: Event) => event.preventDefault();
  const release = () => {
    document.removeEventListener('selectstart', stop);
    document.removeEventListener('dragstart', stop);
    window.removeEventListener('pointerup', letGo);
    window.removeEventListener('pointercancel', letGo);
  };
  const letGo = () => {
    release();
    onLetGo();
  };
  document.addEventListener('selectstart', stop);
  document.addEventListener('dragstart', stop);
  window.addEventListener('pointerup', letGo);
  window.addEventListener('pointercancel', letGo);
  return release;
}

/** React hears only the start; every move after it is a ref write (performance invariant). */
export function useTurnGesture({ enabled, canStep, onStart, onEdgeTap, context, drive }: Options) {
  const gesture = useRef<Gesture | null>(null);

  const classify = (target: Element, fine: boolean): PressTarget => {
    if (target.closest(TURN_CURL)) return 'turn-curl';
    if (target.closest(EDITABLE_TEXT)) return 'idle-text';
    const control = target.closest(CONTROL);
    if (control && !control.closest(fine ? `${SWIPE_THROUGH}, ${DRAG_TURNS}` : SWIPE_THROUGH)) return fine || target.closest(NO_SWIPE) ? 'control' : 'press';
    if (target.closest(MARKER) && !control) return 'marker';
    return target.closest(ELEMENT) ? 'element' : 'empty-paper';
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    if (!(enabled() || drive.current.release) || event.button > 0 || !(event.target instanceof Element) || !event.currentTarget.contains(event.target)) return;
    const target = itemUnderControl(event.target, event.clientX, event.clientY) ?? event.target;
    const active = document.activeElement;
    const pointerType = pointerTypeOf(event);
    const fine = pointerType !== 'touch';
    const pressTarget = classify(target, fine);
    const mode = target.closest('[data-mode]')?.getAttribute('data-mode') === 'design' ? 'design' : 'read';
    const intent = turnIntent({
      mode,
      hasSelection: context.current.hasSelection,
      isEditingText: active instanceof Element && event.currentTarget.contains(active) && active.matches(TEXT_FIELD),
      pressTarget,
      pointerType,
      onText: fine && mode === 'read' && isOnText(target, event.clientX, event.clientY),
    });
    const paper = target.closest(PAPER) ?? (target.closest(`${SWIPE_THROUGH}, ${MARKER}, ${EDITABLE_TEXT}`) ? (target.closest(LEAF) ?? event.currentTarget.querySelector(RIGHT_LEAF) ?? event.currentTarget.querySelector(LEFT_LEAF))?.querySelector(PAPER) : null);
    if (intent !== 'turn' || !paper) return;
    const box = paper.getBoundingClientRect();
    const leaf = paper.closest(LEAF);
    const siblings = leaf?.parentElement;
    gesture.current?.release();
    const id = event.pointerId;
    const release = fine
      ? holdNativeDrag(() => {
          if (gesture.current?.id === id && !gesture.current.started) gesture.current = null;
        })
      : () => {};
    gesture.current = {
      id,
      pointerType,
      release,
      x0: event.clientX,
      y0: event.clientY,
      grab: box.height > 0 && (event.clientY - box.top) / box.height < TOP_GRAB_FRACTION ? 'top' : 'bottom',
      lastX: event.clientX,
      lastT: event.timeStamp,
      vx: 0,
      started: false,
      dead: false,
      curl: pressTarget === 'turn-curl' ? (target.closest(PREV_CURL) ? 'prev' : 'next') : undefined,
      tap: pressTarget !== 'empty-paper' || target.closest(SWIPE_THROUGH) ? undefined : {
        pointerType,
        box,
        outerLeft: !leaf || leaf.matches(LEFT_LEAF) || !siblings?.querySelector(LEFT_LEAF),
        outerRight: !leaf || leaf.matches(RIGHT_LEAF) || !siblings?.querySelector(RIGHT_LEAF),
      },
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
    if (Math.abs(dx) <= TURN_START_PX || Math.abs(dx) <= Math.abs(dy) * TURN_HORIZONTAL_RATIO || !enabled()) return;
    const dir: TurnDirection = dx < 0 ? 'next' : 'prev';
    if ((g.curl && g.curl !== dir) || !canStep(dir)) {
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
    if (g.curl) event.currentTarget.style.cursor = 'grabbing';
    event.currentTarget.setPointerCapture?.(event.pointerId);
    onStart(dir, g.grab);
  };

  const finish = (event: ReactPointerEvent<HTMLElement>, cancelled: boolean) => {
    const g = gesture.current;
    if (!g || event.pointerId !== g.id) return;
    gesture.current = null;
    g.release();
    if (g.curl) event.currentTarget.style.cursor = '';
    if (!g.started) {
      if (g.pointerType !== 'touch' && Math.hypot(event.clientX - g.x0, event.clientY - g.y0) > TURN_START_PX) swallowNextClick();
      const dir = !cancelled && g.tap && Math.hypot(event.clientX - g.x0, event.clientY - g.y0) <= TURN_START_PX
        ? edgeTapDirection({ intent: 'turn', x: g.x0, px: EDGE_TAP_PX, ...g.tap })
        : null;
      if (dir) {
        const step: TurnDirection = dir === 'next' ? 'next' : 'prev';
        if (canStep(step)) onEdgeTap(step);
      }
      return;
    }
    drive.current.release = { vx: g.vx, cancelled };
    swallowNextClick();
  };

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: (event: ReactPointerEvent<HTMLElement>) => finish(event, false),
    onPointerCancel: (event: ReactPointerEvent<HTMLElement>) => finish(event, true),
    onLostPointerCapture: (event: ReactPointerEvent<HTMLElement>) => {
      if (lostOwnCapture(event)) finish(event, true);
    },
  };
}
