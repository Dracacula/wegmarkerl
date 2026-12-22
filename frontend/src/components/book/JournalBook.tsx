import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useOptionalAuth } from '@/app/AuthContext';
import { api } from '@/lib/api';
import { LANDSCAPE_PHONE } from './config/shell';
import { footSpace } from './domain/bookLayout';
import {
  buildTabItems,
  chapterOpenerIndex,
  chapterTitle,
  contentsIndex,
  daysUntilStart,
  normalizeIndex,
  visibleTabs,
  type TabItem,
} from './domain/bookNavigation';
import { BOOK_SCOPE_ID } from './domain/bookScope';
import { contentsRows, leafIndexOf, type BookLeaf } from './domain/bookSequence';
import { patchPageElement } from './domain/patchElement';
import { resolveChapterTabs } from './domain/chapterTabs';
import type { JournalDocumentV2, JournalElement } from './domain/chapterDocument';
import { visiblePages } from './domain/visiblePages';
import { ModeSwitch } from './controls/DesignControls';
import { usePageManagement } from './edit/usePageManagement';
import { usePhotoPicker } from './edit/usePhotoPicker';
import { ContentsFlag } from './edit/ContentsFlag';
import { useBookEdits } from './edit/useBookEdits';
import { useBookPageTabs } from './edit/useBookPageTabs';
import { useTodayRibbon } from './edit/useTodayRibbon';
import { useCoverToolbox } from './edit/useCoverToolbox';
import { useDesignSession } from './edit/useDesignSession';
import { useHistoryShortcuts } from './edit/useHistoryShortcuts';
import { useBook } from './state/useBook';
import { hasPendingWork, hasUnsavedWork, useUnsavedGuard } from './state/useUnsavedGuard';
import { FailedImagesProvider } from './render/FailedImages';
import { BookActionsContext, type BookActions } from './render/BookActionsContext';
import { BookShell } from './render/BookShell';
import { MarkerLayer } from './render/MarkerLayer';
import { placeMarkers, type PlacedMarker } from './domain/markerLooks';
import { markerLabel } from './render/markerLabel';
import { useRibbonDrag } from './render/useRibbonDrag';
import { ChapterEdgeBand } from './render/ChapterEdgeBand';
import { PhoneChapterFlags } from './render/PhoneChapterFlags';
import { ChapterTabs } from './render/ChapterTabs';
import { FrontMatterLeaf, type FrontMatter } from './render/FrontMatterLeaf';
import { UpcomingSlip } from './render/UpcomingSlip';
import { upcomingSlips, type SlipSpec } from './domain/upcomingSlips';
import { LinenScope } from './render/LinenScope';
import { useLightbox } from './render/useLightbox';
import { PageStage } from './render/PageStage';
import { DeskActions } from './render/DeskActions';
import { deskActionItems } from './render/deskActionItems';
import { saveState, syncEntries } from './render/saveState';
import type { BookAppChrome } from './render/BookAppChrome';
import { phoneChrome } from './render/phoneChrome';
import { pagerState } from './render/pagerState';
import { useBookLayout } from './render/useBookLayout';
import { useBookFoil } from './render/useBookFoil';
import { useBookTurning } from './render/useBookTurning';
import { UnsavedDialog } from './render/UnsavedDialog';
import { useChapterSharingChrome } from './render/useChapterSharingChrome';

const LANDSCAPE_HEADER_VARS = { '--header-height': `${LANDSCAPE_PHONE.headerH}px`, '--mobile-header-height': `${LANDSCAPE_PHONE.headerH}px` } as CSSProperties;

export interface BookHeaderChrome {
  center?: ReactNode;
  actions?: ReactNode;
  design?: boolean;
}

export interface JournalBookProps {
  initialTripId?: string;
  onNavigateToAtlas(code?: string): void;
  /** The header it draws must be `relative`: the switch is centred on it. */
  renderHeader?(chrome: BookHeaderChrome): ReactNode;
  app?: BookAppChrome;
}

export function JournalBook({ initialTripId, onNavigateToAtlas, renderHeader, app }: JournalBookProps) {
  const { t, i18n } = useTranslation();
  const switchAnchor = useRef<HTMLDivElement>(null);
  const bookState = useBook();
  const { isLoading, isError, trips, today, sequence, book, chapter, history } = bookState;
  const displayName = useOptionalAuth()?.user?.displayName ?? '';
  const { mode, trayDock, landscapePhone } = useBookLayout();

  const [leafKey, setLeafKey] = useState<string | null>(null);
  const lightbox = useLightbox();
  const [chapterListRequest, setChapterListRequest] = useState(0);
  const lastChapterId = useRef<string | undefined>(undefined);
  useEffect(() => setLeafKey(null), [initialTripId]);

  const documents = [book, ...trips.map((trip) => chapter(trip.tripId))];
  const blocker = useUnsavedGuard(hasUnsavedWork(documents.map((doc) => doc?.status)), hasPendingWork(documents));

  const length = sequence.length;
  const startIndex = initialTripId ? Math.max(0, chapterOpenerIndex(sequence, initialTripId)) : 0;
  const keyedIndex = leafIndexOf(sequence, leafKey);
  const index = normalizeIndex(keyedIndex >= 0 ? keyedIndex : startIndex, mode, length);

  const designKey = useRef<(event: KeyboardEvent) => boolean>(() => false);
  const gestureContext = useRef({ hasSelection: false });
  const { turning, markerTurn, restIndex, shownIndex, goTo, step, shellProps, pool } = useBookTurning({
    sequence,
    mode,
    index,
    setLeafKey,
    paused: lightbox.isOpen,
    onKey: (event) => designKey.current(event),
    gestureContext,
  });
  const { view, shown, pageText, stack } = pagerState(t, sequence, shownIndex, mode);
  const photos = usePhotoPicker({ trips, uploadPhoto: bookState.uploadPhoto });
  const visible = visiblePages(view, chapter);
  const edits = useBookEdits({ ...bookState, pickPhoto: photos.open, fitPhoto: photos.fit, displayName });
  useHistoryShortcuts({ history: bookState.history, paused: lightbox.isOpen });
  const trayVariant = trayDock === 'side' ? 'side' : mode === 'spread' ? 'desk' : 'sheet';
  useBookFoil(book.doc.cover);
  const chapterLooks = resolveChapterTabs(book.doc, trips.map((trip) => trip.tripId));
  const pageTabs = useBookPageTabs({ view, doc: book.doc, looks: chapterLooks, sequence, edits });
  const pageIdOf = (leaf: BookLeaf) => (leaf.tripId && leaf.pageIndex !== undefined ? chapter(leaf.tripId)?.doc.pages[leaf.pageIndex]?.id : undefined);
  const dayIdOf = (leaf: BookLeaf) => (leaf.tripId && leaf.pageIndex !== undefined ? chapter(leaf.tripId)?.doc.pages[leaf.pageIndex]?.dayId ?? undefined : undefined);
  const todayRibbon = useTodayRibbon({ sequence, trips, today, view, mode, pageIdOf, dayIdOf });
  const design = useDesignSession({
    book: bookState,
    markers: { list: book.doc.markers, edits, view: { left: view.left, right: view.right }, pageIdOf, settle: todayRibbon.settle },
    onHoldEdge: (dir) => step(dir === 'next' ? 1 : -1),
    visible,
    trayVariant,
    ribbon: { colour: book.doc.ribbon?.colour, foil: book.doc.cover.foil, shown: todayRibbon.open, edits, stepped: todayRibbon.stepped },
    pickPhoto: photos.open,
    openFit: photos.fit,
    pageTabs,
  });
  const ribbonDrag = useRibbonDrag({ design: design.design, selected: design.ribbon.selected, x: book.doc.ribbon?.x, side: todayRibbon.side, onSelect: design.ribbon.select, onMove: design.ribbon.move });
  const onCover = design.design && view.right?.kind === 'cover';
  const coverToolbox = useCoverToolbox({ active: onCover, cover: book.doc.cover, displayName, edits, variant: trayVariant });
  const reveal = useCallback((key: string) => goTo(sequence.findIndex((leaf) => leaf.key === key)), [goTo, sequence]);
  const pages = usePageManagement({
    book: bookState,
    design: design.design,
    onPageRemoved: (deletedKey, nextKey) => setLeafKey((current) => (current === deletedKey ? (nextKey ?? null) : current)),
    reveal,
    showLayouts: design.showLayouts,
  });
  const sharingChrome = useChapterSharingChrome({
    book: bookState,
    leaves: [view.right, view.left],
    mode,
    design: design.design,
    openFillMode: pages.openFillMode,
  });
  const visibleChapters = syncEntries(
    visible.map((v) => v.tripId),
    trips,
    t('book.crumb.root')
  );

  designKey.current = design.handleKey;
  gestureContext.current = { hasSelection: design.selectedId !== undefined || design.markerId !== null };

  const commitHistory = history.commit;
  const fitPhoto = useRef(design.fitPhoto);
  fitPhoto.current = design.fitPhoto;
  const actions = useMemo<BookActions>(
    () => ({
      openLightbox: lightbox.open,
      openCountry: (code) => onNavigateToAtlas(code),
      commitEdit: commitHistory,
      fitPhoto: (attachmentId) => fitPhoto.current(attachmentId),
    }),
    [onNavigateToAtlas, commitHistory, lightbox.open]
  );

  if (isLoading) {
    return (
      <>
        {renderHeader?.({})}
        <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div data-testid="book-loading" role="status" className="flex flex-1 items-center justify-center text-[var(--book-desk-muted)]" style={{ background: 'var(--book-weave), var(--book-desk)' }}>
            {t('book.loading')}
          </div>
        </main>
      </>
    );
  }
  if (isError) {
    return (
      <>
        {renderHeader?.({})}
        <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div role="alert" className="flex flex-1 items-center justify-center text-[var(--book-danger-ink)]" style={{ background: 'var(--book-desk)' }}>
            {t('book.error')}
          </div>
        </main>
      </>
    );
  }

  const tripById = new Map(trips.map((trip) => [trip.tripId, trip]));

  const patchElementIn = (target: ReturnType<typeof chapter>, indexIn: (doc: JournalDocumentV2) => number) =>
    (elementId: string, fn: (element: JournalElement) => JournalElement) =>
      target?.update((current) => patchPageElement(current, indexIn(current), elementId, fn));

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
        onPatchElement={canEdit && doc ? patchElementIn(doc, () => pageIndex) : undefined}
      />
    );
  };

  const activeTripId = view.right?.tripId ?? view.left?.tripId;
  const contentsActive = shown.some((leaf) => leaf.kind === 'contents');
  const activeTrip = activeTripId ? tripById.get(activeTripId) : undefined;
  const tabs = buildTabItems(trips, book.doc, t('book.tabs.contents'), activeTripId, contentsActive);
  const { shown: tabItems, hidden } = visibleTabs(tabs);

  const selectTab = (item: TabItem) => goTo(item.kind === 'contents' ? contentsIndex(sequence) : chapterOpenerIndex(sequence, item.tripId!));
  if (activeTripId) lastChapterId.current = activeTripId;
  const openTripId = todayRibbon.leaf?.tripId ?? lastChapterId.current;
  const coverPhotoId = book.doc.cover.photoAttachmentId;
  const front: FrontMatter = {
    book: book.doc,
    displayName,
    coverPhotoUrl: coverPhotoId ? api.attachments.url(coverPhotoId, undefined, 'page') : undefined,
    trips,
    today,
    rows: contentsRows(sequence, book.doc, openTripId, { includeHidden: true }),
    onJump: (leafKey) => goTo(sequence.findIndex((leaf) => leaf.key === leafKey)),
    edits: design.design ? edits : undefined,
    onCoverTab: design.design ? coverToolbox.requestTab : undefined,
    decor: {
      selectedId: design.selectedId,
      overlayFor: (pageId) => design.overlayFor(chapter(BOOK_SCOPE_ID)?.doc.pages.find((p) => p.id === pageId) ?? null, BOOK_SCOPE_ID),
      onPatchElement: (pageId, elementId, fn) =>
        patchElementIn(chapter(BOOK_SCOPE_ID), (current) => current.pages.findIndex((p) => p.id === pageId))(elementId, fn),
    },
  };

  const title = activeTrip ? chapterTitle(activeTrip, book.doc) : contentsActive ? t('book.tabs.contents') : t('book.crumb.root');
  const chapterNumber = activeTrip ? trips.indexOf(activeTrip) + 1 : 0;

  const phone = phoneChrome({
    enabled: mode === 'single',
    book: bookState,
    leaf: view.right,
    fallback: { title, subtitle: chapterNumber > 0 ? t('book.crumb.chapterOf', { current: chapterNumber, total: trips.length }) : undefined },
    design,
    tabs,
    goTo,
    selectTab,
    chapters: visibleChapters,
    pageTools: pages.pageTools(view.right),
    chapter: sharingChrome.phoneChapter,
    app,
    chapterListRequest,
  });

  const slipInteractive = design.design || mode === 'single';
  const slipChapter = (leaf: BookLeaf | undefined) => {
    const trip = leaf?.tripId && leaf.kind !== 'padding' ? tripById.get(leaf.tripId) : undefined;
    const days = trip ? daysUntilStart(trip, today) : null;
    return trip && days !== null ? { tripId: trip.tripId, title: trip.title, days } : undefined;
  };
  const slips = upcomingSlips({ left: slipChapter(view.left), right: slipChapter(view.right) });
  const slipNodes = (specs: SlipSpec[] | undefined) =>
    specs ? specs.map((spec) => <UpcomingSlip key={spec.kind} {...spec} interactive={slipInteractive} />) : undefined;
  const spreadHeader: BookHeaderChrome = {
    design: design.design,
    ...(mode === 'spread'
      ? {
          center: (
            <div ref={switchAnchor} data-testid="desk-switch" className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
              <ModeSwitch design={design.design} onChange={design.setMode} />
            </div>
          ),
          actions: (
            <DeskActions
              anchor={switchAnchor}
              watch={`${i18n.language}|${saveState(bookState, visibleChapters.map((chapterEntry) => chapterEntry.tripId))}`}
              items={deskActionItems({ book: bookState, chapters: visibleChapters, design: design.design, history, chapterActions: sharingChrome.deskItems })}
            />
          ),
        }
      : {}),
  };

  const withEdgeBand = (leaf: BookLeaf | undefined) => {
    const side = leaf && leafIndexOf(sequence, leaf.key) % 2 === 1 ? 'left' : 'right';
    const look = mode === 'spread' && leaf?.kind === 'opener' && leaf.tripId ? chapterLooks.get(leaf.tripId) : undefined;
    const page = renderLeaf(leaf);
    if (!look || !page) return page;
    return (
      <>
        {page}
        <ChapterEdgeBand colour={look.colour} divider={look.divider} side={side} />
      </>
    );
  };
  const placed = placeMarkers(book.doc.markers, sequence, pageIdOf, todayRibbon.leaf && { leafKey: todayRibbon.leaf.key, x: ribbonDrag.x, colour: book.doc.ribbon?.colour }, mode);
  todayRibbon.track(placed);
  const shell = shellProps(view, placed);
  const flagOf = (leaf: BookLeaf | undefined) => pages.flag(leaf) ?? (design.design && leaf?.kind === 'contents' ? <ContentsFlag /> : undefined);
  const labelOf = (entry: PlacedMarker) => markerLabel(t, entry, sequence[entry.leafIndex], todayRibbon.label);
  return (
    <>
      {mode === 'single' ? null : landscapePhone ? (
        <div className="contents" style={LANDSCAPE_HEADER_VARS}>
          {renderHeader?.(spreadHeader)}
        </div>
      ) : (
        renderHeader?.(spreadHeader)
      )}
      <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
    <FailedImagesProvider>
    <BookActionsContext.Provider value={actions}>
      <LinenScope linen={book.doc.cover.linen}>
        <BookShell
          mode={mode}
          {...shell}
          stack={stack}
          header={phone.header}
          banner={sharingChrome.banner}
          leftFlag={mode === 'spread' ? flagOf(view.left) : undefined}
          rightFlag={mode === 'spread' ? flagOf(view.right) : undefined}
          pageLabel={pageText}
          leftSlip={slipNodes(slips.left)}
          rightSlip={slipNodes(slips.right)}
          gesture={design.pointerHandlers(shell.gesture)}
          hasSelection={design.selectedId !== undefined || design.markerId !== null}
          tray={onCover ? coverToolbox.node : design.tray}
          landscapePhone={landscapePhone}
          footSpace={footSpace({ mode, landscapePhone, markers: placed.length })}
          designing={design.design}
          markers={
            <MarkerLayer
              placed={placed}
              openIndex={restIndex}
              mode={mode}
              leaves={view}
              leftVoid={shell.leftVoid}
              turn={markerTurn}
              interactive={design.design}
              selectedId={design.markerId}
              editing={design.editing}
              labelOf={labelOf}
              onOpen={reveal}
            />
          }
          fixtures={
            <>
              {mode === 'single' && tabItems.length > 1 && <PhoneChapterFlags items={tabItems} inert={design.selectedId !== undefined || design.markerId !== null || design.ribbon.selected} behindRibbon={design.design && todayRibbon.open} underCover={restIndex === 0} onOpen={() => setChapterListRequest((n) => n + 1)} />}
              {mode === 'spread' && <ChapterTabs items={tabItems} hidden={hidden} underCover={restIndex === 0} onSelect={selectTab} onMore={() => goTo(contentsIndex(sequence))} />}
              {design.design && !turning && mode === 'spread' && (
                <>
                  {pages.addButton(view.left, 'spine')}
                  {pages.addButton(view.right, 'foreEdge')}
                </>
              )}
              {todayRibbon.control({ design: design.design, turning, placed, restIndex, selected: design.ribbon.selected, onSelect: design.ribbon.select, handlers: ribbonDrag.handlers })}
              {pool(withEdgeBand, !design.design)}
            </>
          }
        />
      </LinenScope>
      {lightbox.node}
      {design.moveDialog(tripById)}
      {pages.dialogs}
      {sharingChrome.sheets}
      {photos.dialog}
      <UnsavedDialog blocker={blocker} />
    </BookActionsContext.Provider>
    </FailedImagesProvider>
      </main>
    </>
  );
}
