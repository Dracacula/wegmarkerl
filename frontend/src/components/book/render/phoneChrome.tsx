import type { ReactNode } from 'react';
import type { TFunction } from 'i18next';
import { findDay } from '../domain/dayScope';
import { chapterStrip, contentsIndex, type TabItem } from '../domain/bookNavigation';
import type { BookLeaf } from '../domain/bookSequence';
import type { UseBookResult } from '../state/useBook';
import { PageStrip } from './PageStrip';
import { PhoneBar } from './PhoneBar';
import { PhoneHeader } from './PhoneHeader';
import { phoneHeading } from './phoneHeading';
import { QuickAdd } from './QuickAdd';

interface Inputs {
  t: TFunction;
  enabled: boolean;
  book: UseBookResult;
  leaf: BookLeaf | undefined;
  fallback: { title: string; subtitle?: string };
  design: { design: boolean; setMode(on: boolean): void };
  tabs: readonly TabItem[];
  goTo(index: number): void;
  selectTab(item: TabItem): void;
  onBack(): void;
  sync: ReactNode;
  saveStatus: ReactNode;
  pageMenu: ReactNode;
  chapterMenu: ReactNode;
  designAction: ReactNode;
  addButton: ReactNode;
}

export function phoneChrome({ t, enabled, book, leaf, fallback, design, tabs, goTo, selectTab, onBack, sync, saveStatus, pageMenu, chapterMenu, designAction, addButton }: Inputs) {
  if (!enabled) return { header: undefined, strip: undefined, bottomBar: undefined };

  const trip = leaf?.tripId ? book.trips.find((candidate) => candidate.tripId === leaf.tripId) : undefined;
  const doc = trip ? book.chapter(trip.tripId)?.doc : undefined;
  const page = leaf?.pageIndex !== undefined ? doc?.pages[leaf.pageIndex] : undefined;
  const { title, subtitle } = phoneHeading({ design: design.design, page, number: leaf?.number ?? null, fillMode: doc?.fillMode ?? 'autopilot', trip, today: book.today, fallback, t });

  const dayNumberOf = (candidate: BookLeaf): number | null => {
    const dayPage = candidate.pageIndex !== undefined ? doc?.pages[candidate.pageIndex] : undefined;
    return dayPage?.dayNumber ?? (trip ? (findDay(trip, dayPage?.dayId)?.dayNumber ?? null) : null);
  };
  const items = trip ? chapterStrip(book.sequence, trip.tripId, dayNumberOf) : [];

  return {
    header: (
      <PhoneHeader title={title} subtitle={subtitle} design={design.design} onBack={onBack} onDesign={design.setMode} history={book.history} sync={sync} status={saveStatus} chapterMenu={chapterMenu} designAction={designAction} />
    ),
    strip: items.length > 0 ? <PageStrip items={items} currentKey={leaf?.key} onJump={goTo} afterCurrent={design.design ? <>{addButton}{pageMenu}</> : undefined} /> : undefined,
    bottomBar: design.design ? undefined : (
      <PhoneBar tabs={tabs} onContents={() => goTo(contentsIndex(book.sequence))} onSelectTab={selectTab} quickAdd={<QuickAdd book={book} variant="bar" />} />
    ),
  };
}
