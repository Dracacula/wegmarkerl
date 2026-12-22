import { useEffect, useMemo, useRef } from 'react';

interface History {
  commit(label: string): void;
}

/** Turns a run of edits into one undo step, committed once none follows for `ms`. */
export function useCoalescedCommit(history: History, label: string, ms: number) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const live = useRef({ history, label, ms });
  live.current = { history, label, ms };

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    []
  );

  return useMemo(() => {
    const drop = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
    };
    const flush = () => {
      if (!timer.current) return;
      drop();
      live.current.history.commit(live.current.label);
    };
    return {
      /** Call before each edit: the first of a run closes what was pending. */
      touch: () => {
        if (timer.current) clearTimeout(timer.current);
        else live.current.history.commit('pending');
        timer.current = setTimeout(flush, live.current.ms);
      },
      flush,
      drop,
    };
  }, []);
}
