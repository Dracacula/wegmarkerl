import type { Point } from '../domain/turnGeometry';

/** What the pointer tells a running turn. Written on every move and read in rAF, so a drag never renders React. */
export interface TurnDrive {
  origin: Point | null;
  pointer: Point | null;
  release: { vx: number; cancelled: boolean } | null;
}

export const newTurnDrive = (): TurnDrive => ({ origin: null, pointer: null, release: null });
