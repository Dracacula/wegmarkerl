import { useCallback, useEffect, useRef } from 'react';

/** Tells a late answer apart: it is current only until the next start, a cancel or the page closing. */
export function useLatestRun() {
  const latest = useRef(0);
  const cancel = useCallback(() => {
    latest.current += 1;
  }, []);
  const start = useCallback(() => {
    const run = ++latest.current;
    return () => run === latest.current;
  }, []);
  useEffect(() => cancel, [cancel]);
  return { start, cancel };
}
