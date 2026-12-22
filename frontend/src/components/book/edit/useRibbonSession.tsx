import { useEffect, useRef, useState } from 'react';
import { Ribbon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { TRAY_PAGE_TABS } from '../config/tray';
import { TabColourSwatches } from './TabColourSwatches';
import { tabIcon } from './pageTabs';
import type { TrayPageTab } from './Tray';
import type { BookEdits } from '../state/editingApi';

export interface RibbonTarget {
  colour: string | undefined;
  foil: string;
  shown: boolean;
  edits: BookEdits;
  stepped(dir: 1 | -1): number;
}

interface Options extends RibbonTarget {
  design: boolean;
  blocked: boolean;
  onSelected(): void;
}

const HEADING: Record<string, 1 | -1> = { ArrowLeft: -1, ArrowRight: 1 };
const ARROWS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];

export function useRibbonSession({ design, blocked, onSelected, colour, foil, edits, stepped }: Options) {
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

  const own = colour !== undefined && colour !== 'brass';
  const cover = { color: foil === 'blind' ? 'var(--book-cloth)' : 'var(--book-brass)', label: t('book.ribbon.asCover') };
  const tabs: TrayPageTab[] = selected
    ? [
        {
          id: TRAY_PAGE_TABS.ribbon,
          pageId: TRAY_PAGE_TABS.ribbon,
          lead: { request: leadRequest },
          label: t('book.ribbon.tab'),
          icon: tabIcon(Ribbon, { color: own ? `var(--book-tab-${colour})` : cover.color }),
          render: ({ touch, wrap }) => <TabColourSwatches value={colour ?? 'brass'} brass={cover} onPick={(next: string) => edits.ribbon.set({ colour: next })} touch={touch} wrap={wrap} />,
        },
      ]
    : [];

  return { selected, select, move: (next: number) => edits.ribbon.set({ x: next }), handleKey, tabs };
}
