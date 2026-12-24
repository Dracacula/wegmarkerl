import type { Point } from '../domain/turnGeometry';

export interface TurnDrive {
  origin: Point | null;
  pointer: Point | null;
  release: { vx: number; cancelled: boolean } | null;
}

export const newTurnDrive = (): TurnDrive => ({ origin: null, pointer: null, release: null });
