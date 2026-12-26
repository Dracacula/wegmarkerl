import { useLayoutEffect, useRef, useState } from 'react';
import { FALLBACK_VIEWPORT } from '../config/shell';
import { observeSize } from '@/lib/observeSize';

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
    return observeSize(el, read);
  }, []);

  return { ref, viewport };
}
