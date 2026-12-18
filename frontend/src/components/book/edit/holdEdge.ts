import { HOLD_EDGE_PX, HOLD_TURN_MS } from '../config/motion';

export interface EdgeBounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
}
export type EdgeDir = 'next' | 'prev';

export function edgeZone(x: number, y: number, bounds: EdgeBounds, edgePx = HOLD_EDGE_PX): EdgeDir | null {
  if (y < bounds.top || y > bounds.bottom) return null;
  if (Math.abs(x - bounds.left) <= edgePx) return 'prev';
  if (Math.abs(x - bounds.right) <= edgePx) return 'next';
  return null;
}

/** Hold at the book's outer edge for HOLD_TURN_MS and `onFire` runs once; it re-arms only after the pointer leaves the zone. */
export function createHoldEdge(onFire: (dir: EdgeDir) => void, holdMs = HOLD_TURN_MS) {
  let current: { dir: EdgeDir; timer: ReturnType<typeof setTimeout> } | null = null;

  const clear = () => {
    if (current) clearTimeout(current.timer);
    current = null;
  };

  return {
    update(x: number, y: number, bounds: EdgeBounds | null) {
      const dir = bounds ? edgeZone(x, y, bounds) : null;
      if (current?.dir === dir) return;
      clear();
      if (dir) current = { dir, timer: setTimeout(() => onFire(dir), holdMs) };
    },
    clear,
    pending: () => current !== null,
  };
}
