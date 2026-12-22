import { useLayoutEffect, useRef, useState } from 'react';

export function useBoxHeight(active: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!active || !el) {
      setHeight(0);
      return;
    }
    const read = () => setHeight((cur) => (cur === el.offsetHeight ? cur : el.offsetHeight));
    read();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(read);
    observer.observe(el);
    return () => observer.disconnect();
  }, [active]);

  return { ref, height };
}
