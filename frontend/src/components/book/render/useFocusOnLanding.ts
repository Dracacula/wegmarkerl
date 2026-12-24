import { useCallback, useEffect, useRef } from 'react';
import { BOOK_ROOT, PAGE } from '../selectors';

const PARKED = '[data-testid="book-parked"]';

/** Moves the focus to something on the open page once the page has landed; pages waiting beside it do not count. */
export function useFocusOnLanding(busy: boolean): (selector: string) => void {
  const wanted = useRef<string | null>(null);
  useEffect(() => {
    if (busy || !wanted.current) return;
    const target = [...document.querySelectorAll<HTMLElement>(`${BOOK_ROOT} ${PAGE} ${wanted.current}`)].find((node) => !node.closest(PARKED));
    if (!target) return;
    wanted.current = null;
    target.focus({ preventScroll: true });
  });
  return useCallback((selector) => {
    wanted.current = selector;
  }, []);
}
