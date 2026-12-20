import type { ReactNode } from 'react';
import type { TFunction } from 'i18next';
import { findDay } from '../domain/dayScope';
import { chapterStrip, contentsIndex, type TabItem } from '../domain/bookNavigation';
import type { PageTools } from '../edit/PageFlagMenu';
import type { BookLeaf } from '../domain/bookSequence';
import type { UseBookResult } from '../state/useBook';
import { PageNav } from './PageNav';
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
  pageTools: PageTools | null;
  chapterMenu: ReactNode;
  designAction: ReactNode;
}

export function phoneChrome({ t, enabled, book, leaf, fallback, design, tabs, goTo, selectTab, onBack, sync, saveStatus, pageTools, chapterMenu, designAction }: Inputs) {
  if (!enabled) return { header: undefined };

  const trip = leaf?.tripId ? book.trips.find((candidate) => candidate.tripId === leaf.tripId) : undefined;
  const doc = trip ? book.chapter(trip.tripId)?.doc : undefined;
  const page = leaf?.pageIndex !== undefined ? doc?.pages[leaf.pageIndex] : undefined;
  const { title, subtitle } = phoneHeading({ design: design.design, page, number: leaf?.number ?? null, fillMode: doc?.fillMode ?? 'autopilot', trip, today: book.today, fallback, t });

  const dayNumberOf = (candidate: BookLeaf): number | null => {
    const dayPage = candidate.pageIndex !== undefined ? doc?.pages[candidate.pageIndex] : undefined;
    return dayPage?.dayNumber ?? (trip ? (findDay(trip, dayPage?.dayId)?.dayNumber ?? null) : null);
  };
  const items = trip ? chapterStrip(book.sequence, trip.tripId, dayNumberOf) : [];

  const counter = (
    <PageNav
      items={items}
      currentKey={leaf?.key}
      onJump={goTo}
      title={fallback.title}
      subtitle={fallback.subtitle}
      tools={design.design ? pageTools : null}
      book={{ onContents: () => goTo(contentsIndex(book.sequence)), chapters: tabs, onSelectChapter: selectTab }}
    />
  );

  return {
    header: (
      <PhoneHeader
        title={title}
        subtitle={subtitle}
        design={design.design}
        onBack={onBack}
        onDesign={design.setMode}
        history={book.history}
        sync={sync}
        status={saveStatus}
        chapterMenu={chapterMenu}
        designAction={designAction}
        counter={counter}
        quickAdd={<QuickAdd book={book} variant="header" iconOnly />}
      />
    ),
  };
}
