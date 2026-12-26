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
    // The height counts the padding, which changes alone when a bar makes room for the safe area.
    return observeSize(el, read, { box: 'border-box' });
  }, [active]);

  return { ref, height };
}
