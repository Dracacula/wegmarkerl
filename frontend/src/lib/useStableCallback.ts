import { useCallback, useLayoutEffect, useRef } from 'react';

/** One identity for a handler that always runs its newest version, so whoever receives it need not redraw. Not for use while rendering. */
export function useStableCallback<Args extends unknown[], Result>(callback: (...args: Args) => Result): (...args: Args) => Result {
  const newest = useRef(callback);
  useLayoutEffect(() => {
    newest.current = callback;
  });
  return useCallback((...args: Args) => newest.current(...args), []);
}
