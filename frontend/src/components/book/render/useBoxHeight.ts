import { useLayoutEffect, useRef, useState } from 'react';
import { observeSize } from './observeSize';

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
    return observeSize(el, read);
  }, [active]);

  return { ref, height };
}
