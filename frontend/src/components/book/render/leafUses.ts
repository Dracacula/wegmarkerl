import { canStep, stepIndex } from '../domain/bookNavigation';
import { spreadAt, type BookLeaf } from '../domain/bookSequence';
import type { BookMode } from '../domain/stageScale';
import type { SpreadView } from './TurnLayer';

export interface LeafUse {
  leaf: BookLeaf;
  copy: boolean;
}

export const poolId = ({ leaf, copy }: LeafUse) => (copy ? `${leaf.key}|lifted` : leaf.key);

export const leavesOf = (view: SpreadView | null): BookLeaf[] => (view ? [view.left, view.right].filter((leaf) => leaf !== undefined) : []);

interface Wanted {
  sequence: readonly BookLeaf[];
  mode: BookMode;
  open: readonly BookLeaf[];
  turn: { to: number; board: boolean } | null;
  fadeFrom: SpreadView | null;
  /** The leaf whose neighbours are rendered ahead of a turn, or null for none. */
  warmIndex: number | null;
}

/** Every page element the pool has to hold, each once. */
export function leafUses({ sequence, mode, open, turn, fadeFrom, warmIndex }: Wanted): LeafUse[] {
  const uses: LeafUse[] = open.map((leaf) => ({ leaf, copy: false }));
  const add = (leaves: readonly BookLeaf[], copy = false) => {
    for (const leaf of leaves) uses.push({ leaf, copy });
  };
  const at = (index: number) => leavesOf(spreadAt(sequence, index, mode));
  if (turn) {
    add(at(turn.to));
    if (turn.board) add([sequence[0]]);
    else add(open, true);
  }
  add(leavesOf(fadeFrom));
  if (warmIndex !== null && warmIndex < sequence.length) {
    for (const dir of [1, -1] as const) {
      if (canStep(warmIndex, dir, mode, sequence.length)) add(at(stepIndex(warmIndex, dir, mode, sequence.length)));
    }
    if (warmIndex > 0) add(at(warmIndex), true);
  }
  return [...new Map(uses.map((use) => [poolId(use), use])).values()];
}
