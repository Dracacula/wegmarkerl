import { useEffect, useRef, type RefObject } from 'react';
import { EDITABLE_TARGET } from '../selectors';

const NEXT_KEYS = ['ArrowRight', 'PageDown'];
const PREV_KEYS = ['ArrowLeft', 'PageUp'];

interface Options {
  paused: boolean;
  running: RefObject<unknown>;
  step(direction: 1 | -1): void;
  /** Gets every key first; true means it was used. */
  onKey?(event: KeyboardEvent): boolean;
}

export function useTurnKeys({ paused, running, step, onKey }: Options) {
  const stepRef = useRef(step);
  stepRef.current = step;
  const onKeyRef = useRef(onKey);
  onKeyRef.current = onKey;
  useEffect(() => {
    if (paused) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.target instanceof Element && event.target.closest(EDITABLE_TARGET)) return;
      const turnKey = NEXT_KEYS.includes(event.key) || PREV_KEYS.includes(event.key);
      if (turnKey && event.repeat && running.current) {
        event.preventDefault();
        return;
      }
      if (onKeyRef.current?.(event)) {
        event.preventDefault();
        return;
      }
      if (NEXT_KEYS.includes(event.key)) stepRef.current(1);
      else if (PREV_KEYS.includes(event.key)) stepRef.current(-1);
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [paused, running]);
}
