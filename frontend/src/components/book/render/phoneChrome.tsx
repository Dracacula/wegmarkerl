import type { ReactNode } from 'react';
import type { TFunction } from 'i18next';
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
  /** The one page on screen. */
  leaf: BookLeaf | undefined;
  /** Title and subtitle of the cover, the contents and every chapter leaf that is not a day. */
  fallback: { title: string; subtitle?: string };
  design: { design: boolean; setMode(on: boolean): void };
  tabs: readonly TabItem[];
  goTo(index: number): void;
  selectTab(item: TabItem): void;
  onBack(): void;
  sync: ReactNode;
  pageMenu: ReactNode;
  addButton: ReactNode;
}

/** Sheet f's header, page strip and bottom bar; none of them exists on the desktop spread. */
export function phoneChrome({ t, enabled, book, leaf, fallback, design, tabs, goTo, selectTab, onBack, sync, pageMenu, addButton }: Inputs) {
  if (!enabled) return { header: undefined, strip: undefined, bottomBar: undefined };

  const trip = leaf?.tripId ? book.trips.find((candidate) => candidate.tripId === leaf.tripId) : undefined;
  const doc = trip ? book.chapter(trip.tripId)?.doc : undefined;
  const page = leaf?.pageIndex !== undefined ? doc?.pages[leaf.pageIndex] : undefined;
  const { title, subtitle } = phoneHeading({ design: design.design, page, number: leaf?.number ?? null, fillMode: doc?.fillMode ?? 'autopilot', trip, today: book.today, fallback, t });

  const items = trip && doc ? chapterStrip(book.sequence, trip.tripId, (candidate) => (candidate.pageIndex !== undefined ? (doc.pages[candidate.pageIndex]?.dayNumber ?? null) : null)) : [];

  return {
    header: (
      <PhoneHeader title={title} subtitle={subtitle} design={design.design} onBack={onBack} onDesign={design.setMode} history={book.history} sync={sync} pageMenu={pageMenu} />
    ),
    strip: items.length > 0 ? <PageStrip items={items} currentKey={leaf?.key} onJump={goTo} afterCurrent={design.design ? addButton : undefined} /> : undefined,
    bottomBar: design.design ? undefined : (
      <PhoneBar tabs={tabs} onContents={() => goTo(contentsIndex(book.sequence))} onSelectTab={selectTab} quickAdd={<QuickAdd book={book} variant="bar" />} />
    ),
  };
}
