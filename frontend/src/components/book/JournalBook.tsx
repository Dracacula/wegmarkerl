import { useCallback, useEffect, useMemo, useState } from 'react';
import { Bookmark, List } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { SPREAD_MEDIA_QUERY } from './config/shell';
import {
  buildTabItems,
  canStep,
  chapterOpenerIndex,
  chapterTitle,
  contentsIndex,
  normalizeIndex,
  pageLabel,
  stackSteps,
  stepIndex,
  todayLeafIndex,
  visibleTabs,
  type TabItem,
} from './domain/bookNavigation';
import { spreadAt, type BookLeaf } from './domain/bookSequence';
import { patchPageElement } from './domain/patchElement';
import type { BookMode } from './domain/stageScale';
import { useBook } from './state/useBook';
import { hasUnsavedWork, useUnsavedGuard } from './state/useUnsavedGuard';
import { BlankPage } from './render/BlankPage';
import { BookActionsContext, type BookActions } from './render/BookActionsContext';
import { BookShell, CoverBoard, type PagerLink } from './render/BookShell';
import { ChapterTabs, TodayRibbon, type RibbonPlacement } from './render/ChapterTabs';
import { Lightbox, type LightboxState } from './render/Lightbox';
import { PageStage } from './render/PageStage';
import { UnsavedDialog } from './render/UnsavedDialog';

export interface JournalBookProps {
  initialTripId?: string;
  onNavigateToAtlas(code?: string): void;
}

const EDITABLE_TARGET = 'input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="dialog"]';
const NEXT_KEYS = ['ArrowRight', 'PageDown'];
const PREV_KEYS = ['ArrowLeft', 'PageUp'];

export function JournalBook({ initialTripId, onNavigateToAtlas }: JournalBookProps) {
  const { t } = useTranslation();
  const { isLoading, isError, trips, today, sequence, book, chapter } = useBook();
  const mode: BookMode = useMediaQuery(SPREAD_MEDIA_QUERY, true) ? 'spread' : 'single';

  const [leafKey, setLeafKey] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);
  useEffect(() => setLeafKey(null), [initialTripId]);

  const blocker = useUnsavedGuard(
    hasUnsavedWork([book.status, ...trips.map((trip) => chapter(trip.tripId)?.status)])
  );

  const length = sequence.length;
  const startIndex = initialTripId ? Math.max(0, chapterOpenerIndex(sequence, initialTripId)) : 0;
  const keyedIndex = leafKey ? sequence.findIndex((leaf) => leaf.key === leafKey) : -1;
  const index = normalizeIndex(keyedIndex >= 0 ? keyedIndex : startIndex, mode, length);

  const goTo = useCallback(
    (target: number) => {
      if (target >= 0 && target < length) setLeafKey(sequence[target].key);
    },
    [sequence, length]
  );
  const step = useCallback((direction: 1 | -1) => goTo(stepIndex(index, direction, mode, length)), [goTo, index, mode, length]);

  const lightboxOpen = lightbox !== null;
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (lightboxOpen || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.target instanceof Element && event.target.closest(EDITABLE_TARGET)) return;
      if (NEXT_KEYS.includes(event.key)) step(1);
      else if (PREV_KEYS.includes(event.key)) step(-1);
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxOpen, step]);

  const actions = useMemo<BookActions>(
    () => ({
      openLightbox: (images, imageIndex, origin) => setLightbox({ images, index: imageIndex, origin }),
      openCountry: (code) => onNavigateToAtlas(code),
    }),
    [onNavigateToAtlas]
  );

  if (isLoading) {
    return (
      <div data-testid="book-loading" role="status" className="flex flex-1 items-center justify-center text-[var(--book-desk-muted)]" style={{ background: 'var(--book-weave), var(--book-desk)' }}>
        {t('book.loading')}
      </div>
    );
  }
  if (isError) {
    return (
      <div role="alert" className="flex flex-1 items-center justify-center text-[var(--book-danger-ink)]" style={{ background: 'var(--book-desk)' }}>
        {t('book.error')}
      </div>
    );
  }

  const view = spreadAt(sequence, index, mode);
  const tripById = new Map(trips.map((trip) => [trip.tripId, trip]));

  const renderLeaf = (leaf: BookLeaf | undefined) => {
    if (!leaf) return null;
    if (leaf.kind === 'cover') return <CoverBoard />;
    const trip = leaf.tripId ? tripById.get(leaf.tripId) : undefined;
    if (!trip || leaf.kind === 'padding') return <BlankPage leaf={leaf} />;
    const doc = chapter(trip.tripId);
    const pageIndex = leaf.pageIndex;
    const canEdit = trip.activeChapter?.canEdit === true && pageIndex !== undefined;
    return (
      <PageStage
        page={pageIndex !== undefined ? (doc?.doc.pages[pageIndex] ?? null) : null}
        leaf={leaf}
        trip={trip}
        today={today}
        mode="read"
        onPatchElement={
          canEdit && doc
            ? (elementId, fn) => doc.update((current) => patchPageElement(current, pageIndex, elementId, fn))
            : undefined
        }
      />
    );
  };

  const shown = [view.left, view.right].filter((leaf): leaf is BookLeaf => leaf !== undefined);
  const activeTripId = view.right?.tripId ?? view.left?.tripId;
  const contentsActive = shown.some((leaf) => leaf.kind === 'contents');
  const activeTrip = activeTripId ? tripById.get(activeTripId) : undefined;
  const tabs = buildTabItems(trips, book.doc, t('book.tabs.contents'), activeTripId, contentsActive);
  const { shown: tabItems, hidden } = visibleTabs(tabs);

  const selectTab = (item: TabItem) => goTo(item.kind === 'contents' ? contentsIndex(sequence) : chapterOpenerIndex(sequence, item.tripId!));
  const todayIndex = todayLeafIndex(
    sequence,
    trips,
    (leaf) => (leaf.tripId && leaf.pageIndex !== undefined ? chapter(leaf.tripId)?.doc.pages[leaf.pageIndex]?.dayId ?? undefined : undefined),
    today
  );
  const ribbonPlacement: RibbonPlacement = mode === 'single' ? 'single' : shown.length === 1 && index === 0 ? 'cover' : 'spread';

  const label = pageLabel(sequence, index, mode);
  const total = Math.max(0, ...sequence.map((leaf) => leaf.number ?? 0));
  const pageText =
    label.kind === 'cover'
      ? t('book.nav.cover')
      : label.kind === 'insideCover'
        ? t('book.nav.insideCover')
        : label.kind === 'page'
          ? t('book.nav.pageOf', { page: label.numbers[0], total })
          : t('book.nav.pagesOf', { from: label.numbers[0], to: label.numbers[1], total });

  const links: PagerLink[] = [];
  if (todayIndex >= 0) {
    links.push({ key: 'today', label: t('book.nav.today'), icon: <Bookmark aria-hidden="true" width={15} height={15} />, onClick: () => goTo(todayIndex) });
  }
  if (mode === 'single') {
    links.push({ key: 'contents', label: t('book.tabs.contents'), icon: <List aria-hidden="true" width={15} height={15} />, onClick: () => goTo(contentsIndex(sequence)) });
  }

  const before = Math.max(0, index);
  const stack = stackSteps(before, Math.max(0, length - before - shown.length));
  const title = activeTrip ? chapterTitle(activeTrip, book.doc) : contentsActive ? t('book.tabs.contents') : t('book.crumb.root');
  const chapterNumber = activeTrip ? trips.indexOf(activeTrip) + 1 : 0;

  return (
    <BookActionsContext.Provider value={actions}>
      <BookShell
        mode={mode}
        left={renderLeaf(view.left)}
        right={renderLeaf(view.right)}
        stack={stack}
        title={title}
        subtitle={chapterNumber > 0 ? t('book.crumb.chapterOf', { current: chapterNumber, total: trips.length }) : undefined}
        pageLabel={pageText}
        canPrev={canStep(index, -1, mode, length)}
        canNext={canStep(index, 1, mode, length)}
        onPrev={() => step(-1)}
        onNext={() => step(1)}
        closed={view.right?.kind === 'cover'}
        links={links}
        fixtures={
          <>
            {mode === 'spread' && <ChapterTabs items={tabItems} hidden={hidden} onSelect={selectTab} onMore={() => goTo(contentsIndex(sequence))} />}
            {todayIndex >= 0 && <TodayRibbon placement={ribbonPlacement} onOpen={() => goTo(todayIndex)} />}
          </>
        }
      />
      <Lightbox
        state={lightbox}
        onIndexChange={(next) => setLightbox((cur) => (cur ? { ...cur, index: next } : cur))}
        onClose={() => setLightbox(null)}
      />
      <UnsavedDialog blocker={blocker} />
    </BookActionsContext.Provider>
  );
}
