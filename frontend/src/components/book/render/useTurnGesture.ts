import { useRef, type MutableRefObject, type PointerEvent as ReactPointerEvent } from 'react';
import { EDGE_TAP_PX, TOP_GRAB_FRACTION, TURN_HORIZONTAL_RATIO, TURN_START_PX } from '../config/motion';
import { edgeTapDirection, turnIntent, type PressTarget } from '../domain/turnIntent';
import { lostOwnCapture } from '../pointerCapture';
import { itemUnderControl } from '../yieldToItem';
import { isOnText } from './textAt';
import type { TurnDirection } from './TurnLayer';
import type { TurnDrive } from './turnDrive';

/** Controls and in-place editors keep their own pointer handling. */
const CONTROL = 'button, a, input, textarea, select, [contenteditable="true"], [data-no-book-swipe="true"]';
export const TEXT_FIELD = 'input, textarea, select, [contenteditable=""], [contenteditable="true"]';
const PREV_CURL = '[data-testid="book-turn-prev"]';
const TURN_CURL = `${PREV_CURL}, [data-testid="book-turn-next"]`;
const ELEMENT = '[data-element-id]';
const MARKER = '[data-marker-id]';
/** Text that is typed in place; until it has the focus a finger may swipe over it. */
const EDITABLE_TEXT = '[data-editable-text="true"]';
/** A photo that opens full size on a tap, or the buttons of a contents row, still give way to a swipe: only a drag turns the page, a tap never does. */
const SWIPE_THROUGH = '[data-turn-through="true"]';
/** A control that a mouse or pen may drag past to turn; a finger's press stays with it. */
const DRAG_TURNS = '[data-drag-turns="true"]';
const PAPER = '[data-testid="book-page"], [data-testid="book-cover"]';
const LEAF = '[data-testid="book-leaf-left"], [data-testid="book-leaf-right"]';
const LEFT_LEAF = '[data-testid="book-leaf-left"]';
const RIGHT_LEAF = '[data-testid="book-leaf-right"]';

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
  pointerType: 'mouse' | 'pen' | 'touch';
  /** Gives the page its native selection and drag back. */
  release(): void;
  /** A grabbed corner turns its own way only. */
  curl?: TurnDirection;
  tap?: { pointerType: 'mouse' | 'pen' | 'touch'; box: { left: number; right: number }; outerLeft: boolean; outerRight: boolean };
}

/** What the design session knows and the DOM does not; design mode itself is read from the page's `data-mode`. */
export interface GestureContext {
  hasSelection: boolean;
}

interface Options {
  /** False while a finger still holds a turning page; a page that lands on its own gives way to a new swipe. */
  enabled: () => boolean;
  canStep: (dir: TurnDirection) => boolean;
  onStart: (dir: TurnDirection, grab: 'top' | 'bottom') => void;
  /** A touch tap on empty paper at the book's outer edge. */
  onEdgeTap: (dir: TurnDirection) => void;
  context: MutableRefObject<GestureContext>;
  drive: MutableRefObject<TurnDrive>;
}

/** The click that ends a swipe lands on whatever lay under the finger; it must not open a photo. */
function swallowNextClick() {
  const stop = (event: Event) => event.stopPropagation();
  window.addEventListener('click', stop, { capture: true, once: true });
  setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 0);
}

/** A mouse or pen press that may become a turn selects no text and drags no image until it is let go, wherever that happens. */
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

/** Pointer handlers for a horizontal drag on a page curl or on the paper. React hears only the start; every move after it is a ref write. */
export function useTurnGesture({ enabled, canStep, onStart, onEdgeTap, context, drive }: Options) {
  const gesture = useRef<Gesture | null>(null);

  const classify = (target: Element, fine: boolean): PressTarget => {
    if (target.closest(TURN_CURL)) return 'turn-curl';
    if (target.closest(EDITABLE_TEXT)) return 'idle-text';
    const control = target.closest(CONTROL);
    if (control && !control.closest(fine ? `${SWIPE_THROUGH}, ${DRAG_TURNS}` : SWIPE_THROUGH)) return 'control';
    if (target.closest(MARKER)) return 'marker';
    return target.closest(ELEMENT) ? 'element' : 'empty-paper';
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    if (!(enabled() || drive.current.release) || event.button > 0 || !(event.target instanceof Element)) return;
    const target = itemUnderControl(event.target, event.clientX, event.clientY) ?? event.target;
    const active = document.activeElement;
    const pointerType = event.pointerType === 'touch' || event.pointerType === 'pen' ? event.pointerType : 'mouse';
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
    const paper = target.closest(PAPER) ?? (target.closest(`${SWIPE_THROUGH}, ${MARKER}, ${EDITABLE_TEXT}`) ? (target.closest(LEAF) ?? event.currentTarget.querySelector(RIGHT_LEAF))?.querySelector(PAPER) : null);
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
