import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { useStableCallback } from '@/lib/useStableCallback';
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
  box: { scrolls: boolean; readAll?: ScrolledReadAll; onOverflow(overflows: boolean, hasRoom: boolean): void };
  /** Goes before the element's own box. */
  behind: ReactNode;
  /** Goes after it. */
  above: ReactNode;
}

/** What an element does with content that does not fit: a tap opens it in full, and it scrolls if it is set to. While designing it does neither, a drag moves it. */
export function useReadingOverflow({ element, mode, name, open }: Options): ReadingOverflow {
  const [overflows, setOverflows] = useState(false);
  const [hasRoom, setHasRoom] = useState(true);
  const onOverflow = useCallback((next: boolean, room: boolean) => {
    setOverflows(next);
    setHasRoom(room);
  }, []);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const openNewest = useStableCallback((origin: HTMLElement) => open?.(origin));
  const reading = mode !== 'design';
  const scrolls = reading && element.scrollable === true;
  const opens = reading && open !== undefined;
  const readAll = useMemo<ScrolledReadAll | undefined>(
    () => (opens ? { name, open: openNewest, buttonRef, onFocused: setFocused, onHovered: setHovered } : undefined),
    [opens, name, openNewest]
  );
  const shown = overflows && readAll !== undefined;
  const live = scrolls && hasRoom;
  return {
    overflows,
    box: { scrolls, readAll, onOverflow },
    behind: shown && live ? <ReadTriggerUnder name={readAll.name} open={(origin) => readAll.open(buttonRef.current ?? origin)} ring={focused ? 'focus' : hovered ? 'hover' : undefined} /> : null,
    above: shown && !live ? <ReadTrigger name={readAll.name} open={readAll.open} /> : null,
  };
}
