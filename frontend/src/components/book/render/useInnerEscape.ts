import { useEffect, useRef } from 'react';
import { useBackLayer } from '@/lib/backLayers';

/** For a question inside a panel: while it is mounted, Escape and Back close it alone. With `null` they do nothing. */
export function useInnerEscape(close: (() => void) | null): void {
  useBackLayer();
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    // Window capture runs before the panel's document listener, which would close the whole panel.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      latest.current?.();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);
}
