import {
  DRAG_START_PX,
  TURN_HORIZONTAL_RATIO,
  TURN_START_PX,
} from '../config/motion';

export type Input = {
  pointer: 'mouse' | 'touch' | 'pen';
  target: 'item' | 'selected-item' | 'paper' | 'handle' | 'tray';
  dx: number;
  dy: number;
  pointers: number;
  /** What a press on a handle does; defaults to resize. */
  handle?: 'resize' | 'rotate';
};

export type Decision = 'none' | 'select' | 'drag' | 'turn' | 'resize' | 'rotate' | 'pinch';

function startsTurn(dx: number, dy: number): boolean {
  return Math.abs(dx) > TURN_START_PX && Math.abs(dx) > Math.abs(dy) * TURN_HORIZONTAL_RATIO;
}

/** A selected item moves. An unselected one takes the selection: from a mouse or pen however far it moves, from a finger only by a tap, so a swipe over it turns the page like one on paper. */
export function decide(input: Input): Decision {
  const { target, dx, dy, pointers } = input;
  if (pointers >= 2) return target === 'selected-item' ? 'pinch' : 'none';

  const dragging = Math.abs(dx) >= DRAG_START_PX || Math.abs(dy) >= DRAG_START_PX;

  switch (target) {
    case 'handle':
      return dragging ? (input.handle ?? 'resize') : 'none';
    case 'paper':
      return startsTurn(dx, dy) ? 'turn' : 'none';
    case 'tray':
      return dragging ? 'drag' : 'none';
    case 'selected-item':
      return dragging ? 'drag' : 'select';
    case 'item':
      if (input.pointer !== 'touch' || Math.hypot(dx, dy) <= TURN_START_PX) return 'select';
      return startsTurn(dx, dy) ? 'turn' : 'none';
  }
}

const ARROWS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
const TURN_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown']);

export function keyAction(key: string, hasSelection: boolean): 'nudge' | 'turn' | 'none' {
  if (hasSelection) return ARROWS.has(key) ? 'nudge' : 'none';
  return TURN_KEYS.has(key) ? 'turn' : 'none';
}
