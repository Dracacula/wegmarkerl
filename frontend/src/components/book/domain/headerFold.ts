export interface FoldStep {
  id: string;
  saves: number;
}

interface FoldInput {
  available: number;
  natural: number;
  steps: readonly FoldStep[];
  clearance: number;
}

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
