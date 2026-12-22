import { useEffect, useRef, useState } from 'react';
import { RIBBON } from '../config/shell';
import { PAGE_W } from '../config/stage';
import { movedRibbonX, type RibbonPlacement } from '../domain/ribbonPlacement';
import type { BookEdits } from './useBookEdits';

export interface RibbonTarget {
  x: number | undefined;
  placement: RibbonPlacement;
  /** Today's page is on screen, so the ribbon is too. */
  shown: boolean;
  edits: BookEdits;
}

interface Options extends RibbonTarget {
  design: boolean;
  /** Something else is selected: the ribbon lets go. */
  blocked: boolean;
  /** The ribbon was selected: whatever else was selected is let go. */
  onSelected(): void;
}

const HEADING: Record<string, 1 | -1> = { ArrowLeft: -1, ArrowRight: 1 };
const ARROWS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];

/** The today ribbon while designing: selection, keyboard nudges and the saved sideways position. */
export function useRibbonSession({ design, blocked, onSelected, x, placement, edits }: Options) {
  const [wanted, setWanted] = useState(false);
  const selected = wanted && design && !blocked;
  if (wanted && (!design || blocked)) setWanted(false);
  const settle = useRef(edits.settle);
  settle.current = edits.settle;

  useEffect(() => {
    if (!selected) return;
    const release = (event: Event) => {
      if (!(event.target instanceof Element && event.target.closest('[data-today-ribbon]'))) setWanted(false);
    };
    document.addEventListener('pointerdown', release, true);
    return () => {
      document.removeEventListener('pointerdown', release, true);
      settle.current();
    };
  }, [selected]);

  const select = () => {
    setWanted(true);
    onSelected();
  };

  /** Returns true when the key was the ribbon's, so the book does not turn the page on it. */
  const handleKey = (event: KeyboardEvent): boolean => {
    if (!selected) return false;
    if (event.key === 'Escape') {
      setWanted(false);
      return true;
    }
    const heading = HEADING[event.key];
    if (heading) edits.ribbon.nudge(movedRibbonX(x, placement, (heading * RIBBON.nudgePx * 100) / PAGE_W, heading));
    return ARROWS.includes(event.key);
  };

  return { selected, select, move: edits.ribbon.set, handleKey };
}
