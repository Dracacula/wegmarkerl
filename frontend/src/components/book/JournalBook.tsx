import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { useOptionalAuth } from '@/app/AuthContext';
import { api } from '@/lib/api';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { REDUCED_FADE_MS, REDUCED_MOTION_QUERY } from './config/motion';
import { coverLinenColor } from './config/frontMatter';
import { SPREAD_MEDIA_QUERY } from './config/shell';
import { TRAY } from './config/tray';
import {
  buildTabItems,
  canStep,
  chapterOpenerIndex,
  chapterTitle,
  contentsIndex,
  daysUntilStart,
  goToTodayIndex,
  normalizeIndex,
  pageLabel,
  stackSteps,
  stepIndex,
  todayLeafIndex,
  visibleTabs,
  type TabItem,
} from './domain/bookNavigation';
import { BOOK_SCOPE_ID, CONTENTS_PAGE_ID } from './domain/bookScope';
import { contentsRows, leafIndexOf, spreadAt, type BookLeaf } from './domain/bookSequence';
import { patchPageElement } from './domain/patchElement';
import { CoverEditor } from './edit/CoverEditor';
import { DesignBarEnd, ModeSwitch } from './edit/DesignControls';
import { usePageManagement } from './edit/usePageManagement';
import { usePhotoPicker } from './edit/usePhotoPicker';
import { ContentsFlag } from './edit/ContentsFlag';
import { useBookEdits } from './edit/useBookEdits';
import { useDesignSession } from './edit/useDesignSession';
import type { BookMode } from './domain/stageScale';
import { useBook } from './state/useBook';
import { hasUnsavedWork, useUnsavedGuard } from './state/useUnsavedGuard';
import { BookActionsContext, type BookActions } from './render/BookActionsContext';
import { BookShell } from './render/BookShell';
import { ChapterTabs, TodayRibbon, type RibbonPlacement } from './render/ChapterTabs';
import { CoverBoardTurn } from './render/CoverBoard';
import { FadeLayer } from './render/FadeLayer';
import { FrontMatterLeaf, type FrontMatter } from './render/FrontMatterLeaf';
import { GoToToday } from './render/GoToToday';
import { UpcomingBanner } from './render/UpcomingBanner';
import { Lightbox, type LightboxState } from './render/Lightbox';
import { PageStage } from './render/PageStage';
import { QuickAdd } from './render/QuickAdd';
import { SyncBar } from './render/SyncBar';
import { phoneChrome } from './render/phoneChrome';
import { TurnLayer, type SpreadView, type TurnDirection, type TurnDriver } from './render/TurnLayer';
import { newTurnDrive, type TurnDrive } from './render/turnDrive';
import { useTurnGesture } from './render/useTurnGesture';
import { UnsavedDialog } from './render/UnsavedDialog';

export interface JournalBookProps {
  initialTripId?: string;
  onNavigateToAtlas(code?: string): void;
}

const EDITABLE_TARGET = 'input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="dialog"]';
interface ActiveTurn {
  to: number;
  dir: TurnDirection;
  driver: TurnDriver;
  grab: 'top' | 'bottom';
  /** The cover swings as a stiff board; every other turn peels. */
  board: boolean;
}

const NEXT_KEYS = ['ArrowRight', 'PageDown'];
const PREV_KEYS = ['ArrowLeft', 'PageUp'];

export function JournalBook({ initialTripId, onNavigateToAtlas }: JournalBookProps) {
  const { t } = useTranslation();
  const bookState = useBook();
  const { isLoading, isError, trips, today, sequence, book, chapter, history } = bookState;
  const displayName = useOptionalAuth()?.user?.displayName ?? '';
  const mode: BookMode = useMediaQuery(SPREAD_MEDIA_QUERY, true) ? 'spread' : 'single';

  const [leafKey, setLeafKey] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);
  const lastChapterId = useRef<string | undefined>(undefined);
  useEffect(() => setLeafKey(null), [initialTripId]);

  const blocker = useUnsavedGuard(
    hasUnsavedWork([book.status, ...trips.map((trip) => chapter(trip.tripId)?.status)])
  );

  const length = sequence.length;
  const startIndex = initialTripId ? Math.max(0, chapterOpenerIndex(sequence, initialTripId)) : 0;
  const keyedIndex = leafIndexOf(sequence, leafKey);
  const index = normalizeIndex(keyedIndex >= 0 ? keyedIndex : startIndex, mode, length);

  const reducedMotion = useMediaQuery(REDUCED_MOTION_QUERY, false);
  const drive = useRef<TurnDrive>(newTurnDrive());
  const [turning, setTurning] = useState<ActiveTurn | null>(null);
  const [fadeFrom, setFadeFrom] = useState<SpreadView | null>(null);
  useEffect(() => {
    if (!fadeFrom) return;
    const timer = setTimeout(() => setFadeFrom(null), REDUCED_FADE_MS);
    return () => clearTimeout(timer);
  }, [fadeFrom]);

  const requestTurn = useCallback(
    (target: number, driver: TurnDriver, grab: 'top' | 'bottom' = 'bottom') => {
      const to = normalizeIndex(target, mode, length);
      if (turning || to === index || to < 0 || to >= length) return;
      const jump = () => setLeafKey(sequence[to].key);
      const from = spreadAt(sequence, index, mode);
      if (reducedMotion) {
        setFadeFrom(from);
        jump();
        return;
      }
      const board = index === 0 || to === 0;
      const dir: TurnDirection = to > index ? 'next' : 'prev';
      const carrier = board ? spreadAt(sequence, normalizeIndex(1, mode, length), mode).right : dir === 'next' || mode === 'single' ? from.right : from.left;
      if (!carrier) {
        jump();
        return;
      }
      if (driver === 'auto') drive.current = newTurnDrive();
      setTurning({ to, dir, driver, grab, board });
    },
    [turning, index, length, mode, reducedMotion, sequence]
  );
  const finishTurn = useCallback(
    (completed: boolean) => {
      if (completed && turning) setLeafKey(sequence[turning.to]?.key ?? null);
      setTurning(null);
    },
    [turning, sequence]
  );

  const goTo = useCallback((target: number) => requestTurn(target, 'auto'), [requestTurn]);
  const step = useCallback((direction: 1 | -1) => goTo(stepIndex(index, direction, mode, length)), [goTo, index, mode, length]);

  const lightboxOpen = lightbox !== null;
  const { adopt, ...turnHandlers } = useTurnGesture({
    enabled: !turning && !fadeFrom && !lightboxOpen,
    canStep: (dir) => canStep(index, dir === 'next' ? 1 : -1, mode, length),
    onStart: (dir, grab) => requestTurn(stepIndex(index, dir === 'next' ? 1 : -1, mode, length), 'pointer', grab),
    drive,
  });
  const shownIndex = turning?.board ? normalizeIndex(1, mode, length) : index;
  const view = spreadAt(sequence, shownIndex, mode);
  const photos = usePhotoPicker({ trips, uploadPhoto: bookState.uploadPhoto });
  const visible = [view.left, view.right].flatMap((leaf) =>
    leaf?.kind === 'contents' && (leaf.pageIndex ?? 0) === 0
      ? [{ tripId: BOOK_SCOPE_ID, pageId: CONTENTS_PAGE_ID }]
      : leaf?.tripId && leaf.pageIndex !== undefined && chapter(leaf.tripId)?.doc.pages[leaf.pageIndex]
      ? [{ tripId: leaf.tripId, pageId: chapter(leaf.tripId)!.doc.pages[leaf.pageIndex].id }]
      : []
  );
  const edits = useBookEdits({ ...bookState, pickPhoto: photos.open });
  const design = useDesignSession({
    book: bookState,
    onHoldEdge: (dir) => step(dir === 'next' ? 1 : -1),
    onTurn: adopt,
    visible,
    trayVariant: mode === 'spread' ? 'desk' : 'sheet',
    pickPhoto: photos.open,
  });
  const reveal = useCallback((key: string) => goTo(sequence.findIndex((leaf) => leaf.key === key)), [goTo, sequence]);
  const pages = usePageManagement({
    book: bookState,
    design: design.design,
    onPageRemoved: (deletedKey, nextKey) => setLeafKey((current) => (current === deletedKey ? (nextKey ?? null) : current)),
    reveal,
    showLayouts: design.showLayouts,
  });
  const quickPad = useMediaQuery(TRAY.padMediaQuery, false);
  const visibleChapters = [...new Set(visible.map((v) => v.tripId))].flatMap((tripId) => {
    const trip = trips.find((candidate) => candidate.tripId === tripId);
    return trip ? [{ tripId, title: trip.title }] : [];
  });

  const handleDesignKey = useRef(design.handleKey);
  handleDesignKey.current = design.handleKey;
  const stepRef = useRef(step);
  stepRef.current = step;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (lightboxOpen || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.target instanceof Element && event.target.closest(EDITABLE_TARGET)) return;
      if (handleDesignKey.current(event)) {
        event.preventDefault();
        return;
      }
      if (NEXT_KEYS.includes(event.key)) stepRef.current(1);
      else if (PREV_KEYS.includes(event.key)) stepRef.current(-1);
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxOpen]);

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

  const tripById = new Map(trips.map((trip) => [trip.tripId, trip]));

  const renderLeaf = (leaf: BookLeaf | undefined) => {
    if (!leaf) return null;
    const trip = leaf.tripId ? tripById.get(leaf.tripId) : undefined;
    if (!trip || leaf.kind === 'padding') return <FrontMatterLeaf leaf={leaf} front={front} />;
    const doc = chapter(trip.tripId);
    const pageIndex = leaf.pageIndex;
    const canEdit = trip.activeChapter?.canEdit === true && pageIndex !== undefined;
    return (
      <PageStage
        page={pageIndex !== undefined ? (doc?.doc.pages[pageIndex] ?? null) : null}
        leaf={leaf}
        trip={trip}
        today={today}
        mode={design.design && canEdit ? 'design' : 'read'}
        selectedId={design.selectedId}
        overlay={
          design.design && canEdit ? (
            <>
              {design.overlayFor(doc?.doc.pages[pageIndex] ?? null, trip.tripId)}
              {pages.limitNote(leaf)}
            </>
          ) : undefined
        }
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
  const goToIndex = goToTodayIndex(sequence, trips, (leaf) => (leaf.tripId && leaf.pageIndex !== undefined ? chapter(leaf.tripId)?.doc.pages[leaf.pageIndex]?.dayId ?? undefined : undefined), today);
  const daysToStart = activeTrip ? daysUntilStart(activeTrip, today) : null;
  if (activeTripId) lastChapterId.current = activeTripId;
  const openTripId = (todayIndex >= 0 ? sequence[todayIndex].tripId : undefined) ?? lastChapterId.current;
  const coverPhotoId = book.doc.cover.photoAttachmentId;
  const front: FrontMatter = {
    book: book.doc,
    displayName,
    coverPhotoUrl: coverPhotoId ? api.attachments.url(coverPhotoId) : undefined,
    trips,
    today,
    rows: contentsRows(sequence, book.doc, openTripId, { includeHidden: true }),
    onJump: (leafKey) => goTo(sequence.findIndex((leaf) => leaf.key === leafKey)),
    edits: design.design ? edits : undefined,
    decor: {
      selectedId: design.selectedId,
      overlay: design.overlayFor(chapter(BOOK_SCOPE_ID)?.doc.pages[0] ?? null, BOOK_SCOPE_ID),
      onPatchElement: (elementId, fn) => chapter(BOOK_SCOPE_ID)?.update((current) => patchPageElement(current, 0, elementId, fn)),
    },
  };
  const ribbonPlacement: RibbonPlacement = mode === 'single' ? 'single' : shown.length === 1 && shownIndex === 0 ? 'cover' : 'spread';

  const label = pageLabel(sequence, shownIndex, mode);
  const total = Math.max(0, ...sequence.map((leaf) => leaf.number ?? 0));
  const pageText =
    label.kind === 'cover'
      ? t('book.nav.cover')
      : label.kind === 'insideCover'
        ? t('book.nav.insideCover')
        : label.kind === 'page'
          ? t('book.nav.pageOf', { page: label.numbers[0], total })
          : t('book.nav.pagesOf', { from: label.numbers[0], to: label.numbers[1], total });

  const before = Math.max(0, shownIndex);
  const stack = stackSteps(before, Math.max(0, length - before - shown.length));
  const title = activeTrip ? chapterTitle(activeTrip, book.doc) : contentsActive ? t('book.tabs.contents') : t('book.crumb.root');
  const chapterNumber = activeTrip ? trips.indexOf(activeTrip) + 1 : 0;

  const phone = phoneChrome({
    t,
    enabled: mode === 'single',
    book: bookState,
    leaf: view.right,
    fallback: { title, subtitle: chapterNumber > 0 ? t('book.crumb.chapterOf', { current: chapterNumber, total: trips.length }) : undefined },
    design,
    tabs,
    goTo,
    selectTab,
    onBack: () => onNavigateToAtlas(),
    sync: <SyncBar book={bookState} chapters={visibleChapters} />,
    pageMenu: pages.pageMenu(view.right),
    addButton: pages.addButton(view.right, 'strip'),
  });

  const turnSide = turning && !turning.board && mode === 'spread' && turning.dir === 'prev' ? 'left' : 'right';
  const turnNode = turning ? (
    turning.board ? (
      <CoverBoardTurn
        dir={turning.to === 0 ? 'close' : 'open'}
        mode={mode}
        driver={turning.driver}
        drive={drive}
        front={renderLeaf(sequence[0])}
        back={mode === 'spread' ? renderLeaf(sequence[1]) : null}
        onDone={finishTurn}
      />
    ) : (
      <TurnLayer
        from={spreadAt(sequence, index, mode)}
        to={spreadAt(sequence, turning.to, mode)}
        dir={turning.dir}
        driver={turning.driver}
        mode={mode}
        grab={turning.grab}
        drive={drive}
        renderLeaf={renderLeaf}
        onDone={finishTurn}
      />
    )
  ) : null;
  const fadeNode = (leaf: BookLeaf | undefined) => (fadeFrom && leaf ? <FadeLayer>{renderLeaf(leaf)}</FadeLayer> : null);

  const leftVoid = turning?.board === true && mode === 'spread';
  const onCover = design.design && view.right?.kind === 'cover';
  const flagOf = (leaf: BookLeaf | undefined) => pages.flag(leaf) ?? (design.design && leaf?.kind === 'contents' ? <ContentsFlag number={leaf.number} /> : undefined);
  return (
    <BookActionsContext.Provider value={actions}>
      <div className="contents" style={{ '--book-linen': coverLinenColor(book.doc.cover.linen) } as CSSProperties}>
        <BookShell
          mode={mode}
          left={leftVoid ? null : renderLeaf(view.left)}
          leftVoid={leftVoid}
          right={renderLeaf(view.right)}
          stack={stack}
          title={title}
          subtitle={chapterNumber > 0 ? t('book.crumb.chapterOf', { current: chapterNumber, total: trips.length }) : undefined}
          header={phone.header}
          strip={phone.strip}
          bottomBar={phone.bottomBar}
          leftFlag={mode === 'spread' ? flagOf(view.left) : undefined}
          rightFlag={mode === 'spread' ? flagOf(view.right) : undefined}
          pageLabel={pageText}
          canPrev={canStep(index, -1, mode, length)}
          canNext={canStep(index, 1, mode, length)}
          onPrev={() => step(-1)}
          onNext={() => step(1)}
          closed={view.right?.kind === 'cover'}
          pagerEnd={mode === 'spread' && goToIndex >= 0 ? <GoToToday onGo={() => goTo(goToIndex)} /> : undefined}
          banner={activeTrip && daysToStart !== null ? <UpcomingBanner title={activeTrip.title} days={daysToStart} /> : undefined}
          gesture={design.pointerHandlers(turnHandlers)}
          barCenter={<ModeSwitch design={design.design} onChange={design.setMode} />}
          barEnd={
            <>
              <SyncBar book={bookState} chapters={visibleChapters} />
              {mode === 'spread' && !design.design && !quickPad && <QuickAdd book={bookState} variant="button" />}
              <DesignBarEnd design={design.design} onDone={() => design.setMode(false)} history={history} />
            </>
          }
          tray={onCover ? undefined : design.tray}
          samples={
            onCover
              ? (placement) => <CoverEditor cover={book.doc.cover} edits={edits} placement={placement} />
              : undefined
          }
          deskLeft={quickPad && !design.design ? <QuickAdd book={bookState} variant="pad" /> : undefined}
          turning={turning !== null}
          leftOverlay={turnSide === 'left' ? turnNode : fadeNode(fadeFrom?.left)}
          rightOverlay={turnSide === 'right' ? turnNode : fadeNode(fadeFrom?.right)}
          fixtures={
            <>
              {mode === 'spread' && <ChapterTabs items={tabItems} hidden={hidden} onSelect={selectTab} onMore={() => goTo(contentsIndex(sequence))} />}
              {design.design && !turning && mode === 'spread' && (
                <>
                  {pages.addButton(view.left, 'spine')}
                  {pages.addButton(view.right, 'foreEdge')}
                </>
              )}
              {todayIndex >= 0 && <TodayRibbon placement={ribbonPlacement} onOpen={() => goTo(todayIndex)} />}
            </>
          }
        />
      </div>
      <Lightbox
        state={lightbox}
        onIndexChange={(next) => setLightbox((cur) => (cur ? { ...cur, index: next } : cur))}
        onClose={() => setLightbox(null)}
      />
      {design.moveDialog(tripById)}
      {pages.dialogs}
      {photos.dialog}
      <UnsavedDialog blocker={blocker} />
    </BookActionsContext.Provider>
  );
}
