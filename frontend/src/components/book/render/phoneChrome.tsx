import { findDay } from '../domain/dayScope';
import { chapterStrip, contentsIndex, type TabItem } from '../domain/bookNavigation';
import type { PageTools } from '../edit/PageFlagMenu';
import type { BookLeaf } from '../domain/bookSequence';
import type { UseBookResult } from '../state/useBook';
import type { BookAppChrome } from './BookAppChrome';
import { PageNav } from './PageNav';
import { PhoneHeader } from './PhoneHeader';
import { PhoneMenu, type PhoneMenuChapter } from './PhoneMenu';
import { QuickAdd } from './QuickAdd';
import { saveState } from './saveState';
import { SyncFailures, type SyncBarEntry } from './SyncBar';

interface Inputs {
  enabled: boolean;
  book: UseBookResult;
  leaf: BookLeaf | undefined;
  fallback: { title: string; subtitle?: string };
  design: { design: boolean; setMode(on: boolean): void };
  tabs: readonly TabItem[];
  goTo(index: number): void;
  selectTab(item: TabItem): void;
  /** The chapters whose save state the bar watches. */
  chapters: readonly SyncBarEntry[];
  pageTools: PageTools | null;
  chapter: PhoneMenuChapter | undefined;
  app: BookAppChrome | undefined;
  chapterListRequest: number;
}

export function phoneChrome({ enabled, book, leaf, fallback, design, tabs, goTo, selectTab, chapters, pageTools, chapter, app, chapterListRequest }: Inputs) {
  if (!enabled) return { header: undefined };

  const trip = leaf?.tripId ? book.trips.find((candidate) => candidate.tripId === leaf.tripId) : undefined;
  const doc = trip ? book.chapter(trip.tripId)?.doc : undefined;

  const dayNumberOf = (candidate: BookLeaf): number | null => {
    const dayPage = candidate.pageIndex !== undefined ? doc?.pages[candidate.pageIndex] : undefined;
    return dayPage?.dayNumber ?? (trip ? (findDay(trip, dayPage?.dayId)?.dayNumber ?? null) : null);
  };
  const items = trip ? chapterStrip(book.sequence, trip.tripId, dayNumberOf) : [];
  const save = saveState(book, chapters.map((entry) => entry.tripId));

  return {
    header: (
      <PhoneHeader
        design={design.design}
        onDesign={design.setMode}
        history={book.history}
        saving={save === 'saving'}
        logo={app?.logo}
        quickAdd={<QuickAdd book={book} iconOnly touch />}
        counter={
          <PageNav
            items={items}
            currentKey={leaf?.key}
            onJump={goTo}
            title={fallback.title}
            subtitle={fallback.subtitle}
            tools={design.design ? pageTools : null}
            chapterListRequest={chapterListRequest}
            book={{ onContents: () => goTo(contentsIndex(book.sequence)), chapters: tabs, onSelectChapter: selectTab }}
          />
        }
        menu={<PhoneMenu save={save} design={design.design} failures={<SyncFailures book={book} chapters={chapters} />} chapter={chapter} settings={app?.settings} />}
      />
    ),
  };
}
