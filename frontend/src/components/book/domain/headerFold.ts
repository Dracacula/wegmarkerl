export interface FoldStep {
  id: string;
  /** Pixels the item gives back when it becomes its icon. */
  saves: number;
}

interface FoldInput {
  /** Room from the switch's right edge to the end of the group, before the clearance. */
  available: number;
  /** Width of the group with every label showing. */
  natural: number;
  /** In the order the items give way. */
  steps: readonly FoldStep[];
  clearance: number;
}

/** The ids that turn into icons: as few as keep the group the clearance away from the switch, never more than there are. */
export function foldHeader({ available, natural, steps, clearance }: FoldInput): string[] {
  const limit = available - clearance;
  const folded: string[] = [];
  let width = natural;
  for (const step of steps) {
    if (width <= limit) break;
    if (step.saves <= 0) continue;
    folded.push(step.id);
    width -= step.saves;
  }
  return folded;
}
