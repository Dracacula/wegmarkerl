import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useOptionalAuth } from '@/app/AuthContext';
import { api } from '@/lib/api';
import type { JournalArchivedChapterDto } from '@/lib/types';
import { ArchivedChapterView } from './render/archive/ArchivedChapterView';
import { ARCHIVE_BACK, ARCHIVE_LINK } from './render/archive/focusTargets';
import { useArchivePages } from './render/archive/useArchivePages';
import { useFocusOnLanding } from './render/useFocusOnLanding';
import { LANDSCAPE_PHONE } from './config/shell';
import { footSpace } from './domain/bookLayout';
import {
  buildTabItems,
  chapterOpenerIndex,
  chapterTitle,
  contentsIndex,
  normalizeIndex,
  visibleTabs,
  type TabItem,
} from './domain/bookNavigation';
import { archiveLeafKey, neighbourOf, withArchivePages } from './domain/archivePages';
import { archivedCount, contentsRows, lastContentsIndex, leafIndexOf, type BookLeaf } from './domain/bookSequence';
import { sharingFactsOf } from './domain/chapterSharing';
import { resolveChapterTabs } from './domain/chapterTabs';
import { visiblePages } from './domain/visiblePages';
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
import { useChapterNews } from './state/useChapterNews';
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
import type { FrontMatter } from './render/FrontMatterLeaf';
import { frontDecor, journalLeafRenderer } from './render/journalLeaves';
import { upcomingSlipNodes } from './render/upcomingSlipNodes';
import { bookStatus } from './render/bookStatus';
import { deskHeader } from './render/deskHeader';
import { LinenScope } from './render/LinenScope';
import { useLightbox } from './render/useLightbox';
import { syncEntries } from './render/saveState';
import type { BookAppChrome } from './render/BookAppChrome';
import { phoneChrome } from './render/phoneChrome';
import { pagerState } from './render/pagerState';
import { useBookLayout } from './render/useBookLayout';
import { useBookFoil } from './render/useBookFoil';
import { useBookTurning } from './render/useBookTurning';
import { useOpenLeaf } from './render/useOpenLeaf';
import { UnsavedDialog } from './render/UnsavedDialog';
import { useChapterSharingChrome } from './render/useChapterSharingChrome';
import { ChapterNote } from './render/note/ChapterNote';
import { LostNotice } from './render/note/LostNotice';
import { useLostToast } from './render/note/useLostToast';
import { noteOf } from './render/note/noteModel';
import { useLeaveDesign } from './render/note/useLeaveDesign';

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
  const chaptersOnly = useBook();
  const { isLoading, isError, trips, today, book, chapter, history } = chaptersOnly;
  const displayName = useOptionalAuth()?.user?.displayName ?? '';
  const { mode, trayDock, landscapePhone } = useBookLayout();
  const [scale, setScale] = useState(1);
  const archiveCount = archivedCount(trips);
  const archivePages = useArchivePages({ count: archiveCount, scale, touch: mode === 'single' || landscapePhone });
  const sequence = useMemo(() => withArchivePages(chaptersOnly.sequence, archivePages.pageCount, mode), [chaptersOnly.sequence, archivePages.pageCount, mode]);
  const bookState = { ...chaptersOnly, sequence };

  const lightbox = useLightbox();
  const [reading, setReading] = useState<{ chapter: JournalArchivedChapterDto; from: 'pages' | 'together' } | null>(null);
  const [chapterListRequest, setChapterListRequest] = useState(0);
  const lastChapterId = useRef<string | undefined>(undefined);

  const documents = [book, ...trips.map((trip) => chapter(trip.tripId))];
  const blocker = useUnsavedGuard(hasUnsavedWork(documents.map((doc) => doc?.status)), hasPendingWork(documents));

  const length = sequence.length;
  const startIndex = initialTripId ? Math.max(0, chapterOpenerIndex(sequence, initialTripId)) : 0;
  const { index: openIndex, setLeafKey } = useOpenLeaf(sequence, startIndex);
  useEffect(() => setLeafKey(null), [initialTripId, setLeafKey]);
  const index = normalizeIndex(openIndex, mode, length);

  const designKey = useRef<(event: KeyboardEvent) => boolean>(() => false);
  const gestureContext = useRef({ hasSelection: false });
  const { turning, markerTurn, restIndex, shownIndex, goTo, step, shellProps, pool } = useBookTurning({
    sequence,
    mode,
    index,
    setLeafKey,
    paused: lightbox.isOpen || reading !== null,
    onKey: (event) => designKey.current(event),
    gestureContext,
  });
  const { view, shown, pageText, stack } = pagerState(t, sequence, shownIndex, mode);
  const photos = usePhotoPicker({ trips, uploadPhoto: bookState.uploadPhoto });
  const visible = visiblePages(view, chapter);
  const edits = useBookEdits({ ...bookState, pickPhoto: photos.open, fitPhoto: photos.fit, displayName });
  useHistoryShortcuts({ history: bookState.history, paused: lightbox.isOpen || reading !== null });
  const focusOnLanding = useFocusOnLanding(Boolean(turning) || reading !== null);
  const trayVariant = trayDock === 'side' ? 'side' : mode === 'spread' ? 'desk' : 'sheet';
  useBookFoil(book.doc.cover);
  const chapterLooks = resolveChapterTabs(book.doc, trips.map((trip) => trip.tripId));
  const pageTabs = useBookPageTabs({ view, doc: book.doc, looks: chapterLooks, sequence, edits });
  const pageOf = (leaf: BookLeaf) => (leaf.tripId && leaf.pageIndex !== undefined ? chapter(leaf.tripId)?.doc.pages[leaf.pageIndex] : undefined);
  const pageIdOf = (leaf: BookLeaf) => pageOf(leaf)?.id;
  const dayIdOf = (leaf: BookLeaf) => pageOf(leaf)?.dayId ?? undefined;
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
    onReadArchived: (archived) => setReading({ chapter: archived, from: 'together' }),
  });
  const visibleChapters = syncEntries(
    visible.map((v) => v.tripId),
    trips,
    t('book.crumb.root')
  );

  const hasSelection = design.selectedId !== undefined || design.markerId !== null;
  designKey.current = design.handleKey;
  gestureContext.current = { hasSelection };

  const chapterLeaf = [view.right, view.left].find((leaf) => leaf?.tripId && sharingFactsOf(trips.find((trip) => trip.tripId === leaf.tripId), leaf.kind).onChapterPage);
  const chapterTrip = trips.find((trip) => trip.tripId === chapterLeaf?.tripId);
  const note = noteOf(chapterTrip, chapterLeaf?.kind);
  useLostToast(bookState.lostEditsIn, trips);
  useLeaveDesign(chapterTrip, design.design, design.setMode);
  const openTogether = useRef(sharingChrome.openTogether);
  openTogether.current = sharingChrome.openTogether;

  const commitHistory = history.commit;
  const fitPhoto = useRef(design.fitPhoto);
  fitPhoto.current = design.fitPhoto;
  const actions = useMemo<BookActions>(
    () => ({
      openLightbox: lightbox.open,
      openNote: lightbox.openNote,
      openElement: lightbox.openElement,
      openCountry: (code) => onNavigateToAtlas(code),
      commitEdit: commitHistory,
      fitPhoto: (attachmentId) => fitPhoto.current(attachmentId),
      openTogether: () => openTogether.current(),
    }),
    [onNavigateToAtlas, commitHistory, lightbox.open, lightbox.openNote, lightbox.openElement]
  );

  const openTripIds = [view.right?.tripId, view.left?.tripId];
  useChapterNews(trips.find((trip) => openTripIds.includes(trip.tripId) && trip.activeChapter?.isShared), chapter);

  if (isLoading || isError) return bookStatus(t, renderHeader?.({}), isLoading);

  if (reading) {
    const neighbour = neighbourOf(archivePages.chapters, reading.chapter.chapterId);
    return (
      <>
        <ArchivedChapterView
          chapter={reading.chapter}
          trip={trips.find((trip) => trip.tripId === reading.chapter.tripId)}
          book={book.doc}
          displayName={displayName}
          today={today}
          mode={mode}
          landscapePhone={landscapePhone}
          renderHeader={renderHeader}
          app={app}
          openCountry={onNavigateToAtlas}
          onClose={() => {
            setReading(null);
            if (reading.from === 'together') openTogether.current('archive');
            else focusOnLanding(`[data-archive-line="${reading.chapter.chapterId}"]`);
          }}
          onDeleted={() => {
            setReading(null);
            if (reading.from === 'together') openTogether.current('archive');
            else if (neighbour) focusOnLanding(`[data-archive-line="${neighbour}"]`);
            else {
              focusOnLanding(ARCHIVE_LINK);
              setLeafKey(sequence[lastContentsIndex(sequence)]?.key ?? null);
            }
          }}
        />
        <UnsavedDialog blocker={blocker} />
      </>
    );
  }

  const tripById = new Map(trips.map((trip) => [trip.tripId, trip]));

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
    decor: frontDecor(chapter, design),
    archive: {
      count: archiveCount,
      pageNumber: sequence.find((leaf) => leaf.kind === 'archive')?.number ?? null,
      view: archivePages,
      onOpen: () => {
        focusOnLanding(ARCHIVE_BACK);
        goTo(leafIndexOf(sequence, archiveLeafKey(0)));
      },
      onContents: () => {
        focusOnLanding(ARCHIVE_LINK);
        goTo(lastContentsIndex(sequence));
      },
      onRead: (archived) => setReading({ chapter: archived, from: 'pages' }),
    },
  };
  const renderLeaf = journalLeafRenderer({ front, tripById, chapter, today, design, limitNote: pages.limitNote, lostEditsIn: bookState.lostEditsIn });

  const archiveActive = shown.some((leaf) => leaf.kind === 'archive');
  const title = activeTrip ? chapterTitle(activeTrip, book.doc) : contentsActive ? t('book.tabs.contents') : archiveActive ? t('book.archive.title') : t('book.crumb.root');
  const chapterNumber = activeTrip ? trips.indexOf(activeTrip) + 1 : 0;

  const todayLeaf = todayRibbon.leaf;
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
    today: todayLeaf && !todayRibbon.open ? { label: todayRibbon.label, onOpen: () => reveal(todayLeaf.key) } : undefined,
    app,
    chapterListRequest,
  });

  const slips = upcomingSlipNodes(view, tripById, today, design.design || mode === 'single');
  const spreadHeader = deskHeader({ mode, design: design.design, setMode: design.setMode, switchAnchor, language: i18n.language, book: bookState, chapters: visibleChapters, chapterActions: sharingChrome.deskItems });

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
          onScale={setScale}
          notice={note && bookState.lostEditsIn === chapterTrip?.tripId ? <LostNotice note={note} /> : undefined}
          card={
            chapterTrip &&
            note && (
              <ChapterNote
                trip={chapterTrip}
                note={note}
                chapterOf={chapter}
                mode={mode}
                side={chapterLeaf === view.left ? 'left' : 'right'}
                alone={!shell.leftVoid && !(view.left && view.right)}
                hidden={Boolean(turning)}
              />
            )
          }
          leftFlag={mode === 'spread' ? flagOf(view.left) : undefined}
          rightFlag={mode === 'spread' ? flagOf(view.right) : undefined}
          pageLabel={pageText}
          leftSlip={slips.left}
          rightSlip={slips.right}
          gesture={design.pointerHandlers(shell.gesture)}
          hasSelection={hasSelection}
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
              {mode === 'single' && tabItems.length > 1 && <PhoneChapterFlags items={tabItems} inert={hasSelection || design.ribbon.selected} behindRibbon={design.design && todayRibbon.open} underCover={restIndex === 0} onOpen={() => setChapterListRequest((n) => n + 1)} />}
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
