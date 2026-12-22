import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '@/lib/api';
import { useMediaQuery } from '@/lib/useMediaQuery';
import type { JournalTripDto, SharedJournalDto } from '@/lib/types';
import { coverLinenColor } from './config/frontMatter';
import { DESK_BAR_H, SPREAD_MEDIA_QUERY } from './config/shell';
import { footSpace } from './domain/bookLayout';
import { canStep, chapterStrip, normalizeIndex } from './domain/bookNavigation';
import { buildShareSequence, leafIndexOf, type BookLeaf } from './domain/bookSequence';
import { parseChapterDocument } from './domain/chapterDocument';
import { findDay } from './domain/dayScope';
import { shareBookDocument } from './domain/shareCover';
import type { BookMode } from './domain/stageScale';
import { BeginsOnNote } from './render/BeginsOnNote';
import { FailedImagesProvider } from './render/FailedImages';
import { BookActionsContext, type BookActions } from './render/BookActionsContext';
import { BookShell } from './render/BookShell';
import { MarkerLayer, PageMarkers } from './render/MarkerLayer';
import { placeMarkers } from './domain/markerLooks';
import { markerLabel } from './render/markerLabel';
import { sharedMarkers } from './domain/bookMarkers';
import { CoverBoard } from './render/CoverBoard';
import { CoverFace } from './render/CoverFace';
import { Lightbox, type LightboxState } from './render/Lightbox';
import { PageStage } from './render/PageStage';
import type { BookAppChrome } from './render/BookAppChrome';
import { PageNav } from './render/PageNav';
import { PhoneViewerHeader } from './render/PhoneHeader';
import { SettingsTrigger } from './render/SettingsTrigger';
import { pagerState } from './render/pagerState';
import { useBookFoil } from './render/useBookFoil';
import { useBookTurning } from './render/useBookTurning';

export interface SharedJournalBookProps {
  journal: SharedJournalDto;
  shareToken: string;
  /** The page's app header; on the phone the viewer bar replaces it when `app` is given. */
  appHeader?: ReactNode;
  /** The app's mark and settings for the phone viewer bar. */
  app?: BookAppChrome;
}

/** The read-only book behind a share link: the closed cover, then the one chapter the link allows. */
export function SharedJournalBook({ journal, shareToken, appHeader, app }: SharedJournalBookProps) {
  const { t } = useTranslation();
  const mode: BookMode = useMediaQuery(SPREAD_MEDIA_QUERY, true) ? 'spread' : 'single';
  const [leafKey, setLeafKey] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);

  const trip = useMemo<JournalTripDto>(
    () => ({
      tripId: journal.tripId,
      title: journal.title,
      startDate: journal.startDate,
      endDate: journal.endDate,
      isActive: journal.isActive,
      currentDayNumber: journal.currentDayNumber,
      days: journal.days,
      countries: journal.countries,
      stops: journal.stops,
      note: '',
      imageAttachmentIds: journal.images.map((image) => image.id),
      images: journal.images,
      canUploadPhotos: false,
    }),
    [journal]
  );
  const pages = useMemo(() => parseChapterDocument(journal.documentJson).pages, [journal.documentJson]);
  const sequence = useMemo(() => buildShareSequence(journal.tripId, pages, journal.days, journal.today), [journal.tripId, journal.days, journal.today, pages]);
  const book = useMemo(() => shareBookDocument(journal.cover, journal.title), [journal.cover, journal.title]);
  useBookFoil(book.cover);
  const coverPhotoId = book.cover.photoAttachmentId;
  const markers = useMemo(() => sharedMarkers(journal.markers, journal.tripId), [journal.markers, journal.tripId]);

  const length = sequence.length;
  const keyedIndex = leafIndexOf(sequence, leafKey);
  const index = normalizeIndex(keyedIndex >= 0 ? keyedIndex : 0, mode, length);
  const { turning, markerTurn, restIndex, shownIndex, goTo, step, gesture, overlays, paper: pooledPaper, pool } = useBookTurning({ sequence, mode, index, setLeafKey, paused: lightbox !== null });

  const actions = useMemo<BookActions>(
    () => ({ openLightbox: (images, imageIndex, origin) => setLightbox({ images, index: imageIndex, origin }) }),
    []
  );

  const renderLeaf = (leaf: BookLeaf | undefined) => {
    if (!leaf) return null;
    if (leaf.kind === 'cover') {
      return (
        <CoverBoard>
          <CoverFace book={book} displayName="" photoUrl={coverPhotoId ? api.attachments.url(coverPhotoId, shareToken, 'page') : undefined} />
        </CoverBoard>
      );
    }
    return (
      <PageStage
        page={leaf.pageIndex !== undefined ? (pages[leaf.pageIndex] ?? null) : null}
        leaf={leaf}
        trip={trip}
        today={journal.today}
        mode="share"
        shareToken={shareToken}
        overlay={leaf.kind === 'opener' && journal.beginsOn ? <BeginsOnNote date={journal.beginsOn} /> : undefined}
      />
    );
  };

  const { view, pageText, stack } = pagerState(t, sequence, shownIndex, mode);
  const pageIdOf = (leaf: BookLeaf) => (leaf.tripId === journal.tripId && leaf.pageIndex !== undefined ? pages[leaf.pageIndex]?.id : undefined);
  const placed = placeMarkers(markers, sequence, pageIdOf, undefined, mode);
  const paper = (leaf: BookLeaf | undefined, lifted?: boolean) =>
    leaf ? (
      <>
        {pooledPaper(leaf, lifted)}
        {turning && <PageMarkers placed={placed} leafKey={leaf.key} />}
      </>
    ) : null;
  const { leftVoid, leftOverlay, rightOverlay } = overlays(paper);

  const stripItems = chapterStrip(sequence, journal.tripId, (leaf) => {
    const page = leaf.pageIndex !== undefined ? pages[leaf.pageIndex] : undefined;
    return page?.dayNumber ?? findDay(trip, page?.dayId)?.dayNumber ?? null;
  });

  const phoneBar = mode === 'single' && app !== undefined;
  const counter = stripItems.length > 0 ? <PageNav items={stripItems} currentKey={view.right?.key} onJump={goTo} title={journal.title} /> : null;

  return (
    <FailedImagesProvider>
    <BookActionsContext.Provider value={actions}>
      {!phoneBar && appHeader}
      <div className="contents" style={{ '--book-linen': coverLinenColor(book.cover.linen) } as CSSProperties}>
        <BookShell
          mode={mode}
          left={leftVoid ? null : paper(view.left)}
          leftVoid={leftVoid}
          right={paper(view.right)}
          stack={stack}
          header={
            phoneBar ? (
              <PhoneViewerHeader logo={app.logo} counter={counter} settings={app.settings(<SettingsTrigger />)} />
            ) : (
            <div className="flex shrink-0 items-center px-6 text-[var(--book-desk-muted)]" style={{ height: DESK_BAR_H }}>
              <b className="min-w-0 flex-1 truncate text-lg font-semibold text-[var(--book-desk-ink)]" style={{ fontFamily: 'var(--font-serif)' }}>
                {journal.title}
              </b>
              {mode === 'single' && counter}
            </div>
            )
          }
          pageLabel={pageText}
          canPrev={canStep(index, -1, mode, length)}
          canNext={canStep(index, 1, mode, length)}
          onPrev={() => step(-1)}
          onNext={() => step(1)}
          closed={view.right?.kind === 'cover'}
          gesture={gesture}
          turning={turning}
          leftOverlay={leftOverlay}
          rightOverlay={rightOverlay}
          fixtures={pool(renderLeaf, true)}
          footSpace={footSpace({ mode, landscapePhone: false, markers: placed.length })}
          markers={
            <MarkerLayer
              placed={placed}
              openIndex={restIndex}
              mode={mode}
              leaves={view}
              leftVoid={leftVoid}
              turn={markerTurn}
              interactive={false}
              labelOf={(entry) => markerLabel(t, entry, sequence[entry.leafIndex])}
              onOpen={(key) => goTo(leafIndexOf(sequence, key))}
            />
          }
        />
      </div>
      <Lightbox
        state={lightbox}
        onIndexChange={(next) => setLightbox((current) => (current ? { ...current, index: next } : current))}
        onClose={() => setLightbox(null)}
      />
    </BookActionsContext.Provider>
    </FailedImagesProvider>
  );
}
