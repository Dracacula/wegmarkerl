import { createElement, useEffect, useRef, useState } from 'react';
import { Ribbon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { TRAY_PAGE_TABS } from '../config/tray';
import { DEFAULT_RIBBON_COLOUR } from '../domain/markerLooks';
import { TabColourSwatches } from './TabColourSwatches';
import type { TrayPageTab } from './Tray';
import type { BookEdits } from './useBookEdits';

export interface RibbonTarget {
  colour: string | undefined;
  /** Today's page is on screen: only there the ribbon is selected and moved. */
  shown: boolean;
  edits: BookEdits;
  /** The place one key step that way, past any ribbon in the way. */
  stepped(dir: 1 | -1): number;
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
export function useRibbonSession({ design, blocked, onSelected, colour, edits, stepped }: Options) {
  const { t } = useTranslation();
  const [leadRequest, setLeadRequest] = useState(0);
  const [wanted, setWanted] = useState(false);
  const selected = wanted && design && !blocked;
  if (wanted && (!design || blocked)) setWanted(false);
  const settle = useRef(edits.settle);
  settle.current = edits.settle;

  useEffect(() => {
    if (!selected) return;
    const release = (event: Event) => {
      if (!(event.target instanceof Element && event.target.closest('[data-today-ribbon], [data-testid="tray"]'))) setWanted(false);
    };
    document.addEventListener('pointerdown', release, true);
    return () => {
      document.removeEventListener('pointerdown', release, true);
      settle.current();
    };
  }, [selected]);

  const select = () => {
    setWanted(true);
    setLeadRequest((count) => count + 1);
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
    if (heading) edits.ribbon.nudge(stepped(heading));
    return ARROWS.includes(event.key);
  };

  const shownColour = colour ?? DEFAULT_RIBBON_COLOUR;
  const tabs: TrayPageTab[] = selected
    ? [
        {
          id: TRAY_PAGE_TABS.ribbon,
          pageId: TRAY_PAGE_TABS.ribbon,
          lead: { request: leadRequest },
          label: t('book.ribbon.tab'),
          icon: createElement(Ribbon, { 'aria-hidden': true, width: 15, height: 15, style: { color: `var(--book-tab-${shownColour})` } }),
          render: ({ touch, wrap }) => createElement(TabColourSwatches, { value: shownColour, onPick: (next: string) => edits.ribbon.set({ colour: next }), touch, wrap }),
        },
      ]
    : [];

  return { selected, select, move: (next: number) => edits.ribbon.set({ x: next }), handleKey, tabs };
}
