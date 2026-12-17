import { useLayoutEffect, useRef, useState } from 'react';
import { FALLBACK_VIEWPORT } from '../config/shell';

/** The desk's own box, so the book is scaled to the room it actually has. */
export function useDeskViewport() {
  const ref = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState<{ w: number; h: number }>(FALLBACK_VIEWPORT);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => {
      const { width, height } = el.getBoundingClientRect();
      if (width > 0 && height > 0) setViewport((cur) => (cur.w === width && cur.h === height ? cur : { w: width, h: height }));
    };
    read();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(read);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return { ref, viewport };
}
