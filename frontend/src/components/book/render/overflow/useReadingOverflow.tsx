import { useMemo, useRef, useState, type ReactNode } from 'react';
import type { StageMode } from '../PageRenderContext';
import { ReadTrigger, ReadTriggerUnder, type ScrolledReadAll } from './ReadTrigger';

interface Options {
  element: { scrollable?: boolean };
  mode: StageMode;
  /** What the button that opens the element in full is called. */
  name: string;
  open?(origin: HTMLElement): void;
}

interface ReadingOverflow {
  overflows: boolean;
  box: { scrolls: boolean; readAll?: ScrolledReadAll; onOverflow(overflows: boolean): void };
  /** Goes before the element's own box. */
  behind: ReactNode;
  /** Goes after it. */
  above: ReactNode;
}

/** What an element does with content that does not fit: a tap opens it in full, and it scrolls if it is set to. While designing it does neither, a drag moves it. */
export function useReadingOverflow({ element, mode, name, open }: Options): ReadingOverflow {
  const [overflows, setOverflows] = useState(false);
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const openRef = useRef(open);
  openRef.current = open;
  const reading = mode !== 'design';
  const scrolls = reading && element.scrollable === true;
  const opens = reading && open !== undefined;
  const readAll = useMemo<ScrolledReadAll | undefined>(
    () => (opens ? { name, open: (origin) => openRef.current?.(origin), onFocused: setFocused, onHovered: setHovered } : undefined),
    [opens, name]
  );
  const shown = overflows && readAll !== undefined;
  return {
    overflows,
    box: { scrolls, readAll, onOverflow: setOverflows },
    behind: shown && scrolls ? <ReadTriggerUnder name={readAll.name} open={readAll.open} ring={focused ? 'focus' : hovered ? 'hover' : undefined} /> : null,
    above: shown && !scrolls ? <ReadTrigger name={readAll.name} open={readAll.open} /> : null,
  };
}
