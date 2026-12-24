import { useState } from 'react';
import type { MembershipOutcome } from '../../state/useChapterMembership';

export type Problem = 'failed' | 'unsaved';

/** One change at a time for the whole panel: while one runs, every action is off. */
export function useStep() {
  const [pending, setPending] = useState<string | null>(null);
  const [problem, setProblem] = useState<{ at: string; kind: Problem } | null>(null);

  const run = async (key: string, at: string, step: () => Promise<MembershipOutcome>): Promise<boolean> => {
    setPending(key);
    setProblem(null);
    const outcome = await step();
    setPending(null);
    if (outcome !== 'failed' && outcome !== 'unsaved') return true;
    setProblem({ at, kind: outcome });
    return false;
  };

  return { pending, busy: pending !== null, problemAt: (at: string) => (problem?.at === at ? problem.kind : null), run, clear: () => setProblem(null) };
}

export type Step = ReturnType<typeof useStep>;
