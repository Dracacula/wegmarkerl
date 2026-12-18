import { useMemo, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '@/lib/api';
import { useMediaQuery } from '@/lib/useMediaQuery';
import type { JournalTripDto, SharedJournalDto } from '@/lib/types';
import { coverLinenColor } from './config/frontMatter';
import { SPREAD_MEDIA_QUERY } from './config/shell';
import { canStep, chapterStrip, normalizeIndex, pageLabel, stackSteps } from './domain/bookNavigation';
import { buildShareSequence, leafIndexOf, spreadAt, type BookLeaf } from './domain/bookSequence';
import { parseChapterDocument } from './domain/chapterDocument';
import { findDay } from './domain/dayScope';
import { shareBookDocument } from './domain/shareCover';
import type { BookMode } from './domain/stageScale';
import { BeginsOnNote } from './render/BeginsOnNote';
import { BookActionsContext, type BookActions } from './render/BookActionsContext';
import { BookShell } from './render/BookShell';
import { CoverBoard } from './render/CoverBoard';
import { CoverFace } from './render/CoverFace';
import { Lightbox, type LightboxState } from './render/Lightbox';
import { PageStage } from './render/PageStage';
import { PageStrip } from './render/PageStrip';
import { useBookTurning } from './render/useBookTurning';

export interface SharedJournalBookProps {
  journal: SharedJournalDto;
  shareToken: string;
}

/** The read-only book behind a share link: the closed cover, then the one chapter the link allows. */
export function SharedJournalBook({ journal, shareToken }: SharedJournalBookProps) {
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
  const coverPhotoId = book.cover.photoAttachmentId;

  const length = sequence.length;
  const keyedIndex = leafIndexOf(sequence, leafKey);
  const index = normalizeIndex(keyedIndex >= 0 ? keyedIndex : 0, mode, length);
  const { turning, shownIndex, goTo, step, gesture, overlays } = useBookTurning({ sequence, mode, index, setLeafKey, paused: lightbox !== null });

  const actions = useMemo<BookActions>(
    () => ({ openLightbox: (images, imageIndex, origin) => setLightbox({ images, index: imageIndex, origin }) }),
    []
  );

  const renderLeaf = (leaf: BookLeaf | undefined) => {
    if (!leaf) return null;
    if (leaf.kind === 'cover') {
      return (
        <CoverBoard>
          <CoverFace book={book} displayName="" photoUrl={coverPhotoId ? api.attachments.url(coverPhotoId, shareToken) : undefined} />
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

  const view = spreadAt(sequence, shownIndex, mode);
  const shown = [view.left, view.right].filter((leaf): leaf is BookLeaf => leaf !== undefined);
  const label = pageLabel(sequence, shownIndex, mode);
  const total = Math.max(0, ...sequence.map((leaf) => leaf.number ?? 0));
  const pageText =
    label.kind === 'cover'
      ? t('book.nav.cover')
      : label.kind === 'page'
        ? t('book.nav.pageOf', { page: label.numbers[0], total })
        : t('book.nav.pagesOf', { from: label.numbers[0], to: label.numbers[1], total });
  const before = Math.max(0, shownIndex);
  const stack = stackSteps(before, Math.max(0, length - before - shown.length));
  const { leftVoid, leftOverlay, rightOverlay } = overlays(renderLeaf);

  const stripItems = chapterStrip(sequence, journal.tripId, (leaf) => {
    const page = leaf.pageIndex !== undefined ? pages[leaf.pageIndex] : undefined;
    return page?.dayNumber ?? findDay(trip, page?.dayId)?.dayNumber ?? null;
  });

  return (
    <BookActionsContext.Provider value={actions}>
      <div className="contents" style={{ '--book-linen': coverLinenColor(book.cover.linen) } as CSSProperties}>
        <BookShell
          mode={mode}
          left={leftVoid ? null : renderLeaf(view.left)}
          leftVoid={leftVoid}
          right={renderLeaf(view.right)}
          stack={stack}
          title={journal.title}
          strip={mode === 'single' && stripItems.length > 0 ? <PageStrip items={stripItems} currentKey={view.right?.key} onJump={goTo} /> : undefined}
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
          fixtures={null}
        />
      </div>
      <Lightbox
        state={lightbox}
        onIndexChange={(next) => setLightbox((current) => (current ? { ...current, index: next } : current))}
        onClose={() => setLightbox(null)}
      />
    </BookActionsContext.Provider>
  );
}
