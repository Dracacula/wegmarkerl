import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '@/lib/api';
import type { JournalTripDto } from '@/lib/types';
import { footSpace } from '../domain/bookLayout';
import type { JournalBookDocument } from '../domain/bookDocument';
import { chapterStrip, normalizeIndex } from '../domain/bookNavigation';
import { buildShareSequence, leafIndexOf, type BookLeaf } from '../domain/bookSequence';
import { parseChapterDocument } from '../domain/chapterDocument';
import { placeMarkers } from '../domain/markerLooks';
import type { BookMode } from '../domain/stageScale';
import { BeginsOnNote } from './BeginsOnNote';
import { FailedImagesProvider } from './FailedImages';
import { BookActionsContext, type BookActions } from './BookActionsContext';
import { BookShell } from './BookShell';
import { MarkerLayer } from './MarkerLayer';
import { markerLabel } from './markerLabel';
import { CoverBoard } from './CoverBoard';
import { CoverFace } from './CoverFace';
import { LinenScope } from './LinenScope';
import { PageStage } from './PageStage';
import { PageNav } from './PageNav';
import { pagerState } from './pagerState';
import { useBookTurning } from './useBookTurning';
import { useLightbox } from './useLightbox';
import { pageDayNumber } from './pageDayNumber';

export interface SingleChapterBookProps {
  trip: JournalTripDto;
  documentJson: string;
  /** The server's date; never the browser clock. */
  today: string;
  book: JournalBookDocument;
  displayName?: string;
  markers?: Parameters<typeof placeMarkers>[0];
  mode: BookMode;
  landscapePhone?: boolean;
  /** Without it the book belongs to the signed-in member. */
  shareToken?: string;
  beginsOn?: string | null;
  /** Opens on the chapter's first page instead of the cover. */
  skipCover?: boolean;
  title: string;
  header?(pageCounter: ReactNode): ReactNode;
  openCountry?: BookActions['openCountry'];
}

const NO_MARKERS: Parameters<typeof placeMarkers>[0] = [];

/** One chapter as a book to read: share links and archived chapters. */
export function SingleChapterBook({ trip, documentJson, today, book, displayName = '', markers = NO_MARKERS, mode, landscapePhone = false, shareToken, beginsOn, skipCover, title, header, openCountry }: SingleChapterBookProps) {
  const { t } = useTranslation();
  const lightbox = useLightbox();
  const pages = useMemo(() => parseChapterDocument(documentJson).pages, [documentJson]);
  const sequence = useMemo(() => buildShareSequence(trip.tripId, pages, trip.days ?? [], today), [trip.tripId, trip.days, today, pages]);
  const [leafKey, setLeafKey] = useState<string | null>(() => (skipCover ? (sequence[1]?.key ?? null) : null));
  const coverPhotoId = book.cover.photoAttachmentId;

  const keyedIndex = leafIndexOf(sequence, leafKey);
  const index = normalizeIndex(keyedIndex >= 0 ? keyedIndex : 0, mode, sequence.length);
  const { markerTurn, restIndex, shownIndex, goTo, shellProps, pool } = useBookTurning({ sequence, mode, index, setLeafKey, paused: lightbox.isOpen });

  const actions = useMemo<BookActions>(() => ({ openLightbox: lightbox.open, openNote: lightbox.openNote, openElement: lightbox.openElement, openCountry }), [lightbox.open, lightbox.openNote, lightbox.openElement, openCountry]);

  const renderLeaf = (leaf: BookLeaf | undefined) => {
    if (!leaf) return null;
    if (leaf.kind === 'cover') {
      return (
        <CoverBoard>
          <CoverFace book={book} displayName={displayName} photoUrl={coverPhotoId ? api.attachments.url(coverPhotoId, shareToken, 'page') : undefined} />
        </CoverBoard>
      );
    }
    return (
      <PageStage
        page={leaf.pageIndex !== undefined ? (pages[leaf.pageIndex] ?? null) : null}
        leaf={leaf}
        trip={trip}
        today={today}
        mode={shareToken === undefined ? 'read' : 'share'}
        shareToken={shareToken}
        overlay={leaf.kind === 'opener' && beginsOn ? <BeginsOnNote date={beginsOn} /> : undefined}
      />
    );
  };

  const { view, pageText, stack } = pagerState(t, sequence, shownIndex, mode);
  const pageIdOf = (leaf: BookLeaf) => (leaf.tripId === trip.tripId && leaf.pageIndex !== undefined ? pages[leaf.pageIndex]?.id : undefined);
  const placed = placeMarkers(markers, sequence, pageIdOf, undefined, mode);
  const shell = shellProps(view, placed);

  const stripItems = chapterStrip(sequence, trip.tripId, (leaf) => pageDayNumber(trip, leaf.pageIndex !== undefined ? pages[leaf.pageIndex] : undefined));
  const counter = stripItems.length > 0 ? <PageNav items={stripItems} currentKey={view.right?.key} onJump={goTo} title={title} /> : null;

  return (
    <FailedImagesProvider>
      <BookActionsContext.Provider value={actions}>
        <LinenScope linen={book.cover.linen}>
          <BookShell
            mode={mode}
            {...shell}
            stack={stack}
            header={header?.(counter)}
            pageLabel={pageText}
            fixtures={pool(renderLeaf, true)}
            landscapePhone={landscapePhone}
            footSpace={footSpace({ mode, landscapePhone, markers: placed.length })}
            markers={
              <MarkerLayer
                placed={placed}
                openIndex={restIndex}
                mode={mode}
                leaves={view}
                leftVoid={shell.leftVoid}
                turn={markerTurn}
                interactive={false}
                labelOf={(entry) => markerLabel(t, entry, sequence[entry.leafIndex])}
                onOpen={(key) => goTo(leafIndexOf(sequence, key))}
              />
            }
          />
        </LinenScope>
        {lightbox.node}
      </BookActionsContext.Provider>
    </FailedImagesProvider>
  );
}
