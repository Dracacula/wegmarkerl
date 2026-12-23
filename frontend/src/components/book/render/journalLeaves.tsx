import type { ReactNode } from 'react';
import type { JournalTripDto } from '@/lib/types';
import { chapterTitle } from '../domain/bookNavigation';
import { BOOK_SCOPE_ID } from '../domain/bookScope';
import type { BookLeaf } from '../domain/bookSequence';
import type { JournalDocumentV2, JournalElement, JournalPageDocV2 } from '../domain/chapterDocument';
import { copyWaits } from '../domain/chapterSharing';
import { patchPageElement } from '../domain/patchElement';
import type { UseBookResult } from '../state/useBook';
import { FrontMatterLeaf, type FrontMatter } from './FrontMatterLeaf';
import { WaitingPage } from './note/WaitingPage';
import { PageStage } from './PageStage';

interface Design {
  design: boolean;
  selectedId?: string;
  overlayFor(page: JournalPageDocV2 | null, tripId: string): ReactNode;
}

type ChapterOf = UseBookResult['chapter'];

function patchElementIn(target: ReturnType<ChapterOf>, indexIn: (doc: JournalDocumentV2) => number) {
  return (elementId: string, fn: (element: JournalElement) => JournalElement) => target?.update((current) => patchPageElement(current, indexIn(current), elementId, fn));
}

/** Decor on the bookplate and the contents page is edited in the book's own document. */
export function frontDecor(chapter: ChapterOf, design: Design): NonNullable<FrontMatter['decor']> {
  return {
    selectedId: design.selectedId,
    overlayFor: (pageId) => design.overlayFor(chapter(BOOK_SCOPE_ID)?.doc.pages.find((p) => p.id === pageId) ?? null, BOOK_SCOPE_ID),
    onPatchElement: (pageId, elementId, fn) => patchElementIn(chapter(BOOK_SCOPE_ID), (current) => current.pages.findIndex((p) => p.id === pageId))(elementId, fn),
  };
}

interface Inputs {
  front: FrontMatter;
  tripById: ReadonlyMap<string, JournalTripDto>;
  chapter: ChapterOf;
  today: string;
  design: Design;
  limitNote(leaf: BookLeaf): ReactNode;
  lostEditsIn: string | null;
}

export function journalLeafRenderer({ front, tripById, chapter, today, design, limitNote, lostEditsIn }: Inputs) {
  return (leaf: BookLeaf | undefined) => {
    if (!leaf) return null;
    const trip = leaf.tripId ? tripById.get(leaf.tripId) : undefined;
    if (!trip || leaf.kind === 'padding') return <FrontMatterLeaf leaf={leaf} front={front} />;
    if (leaf.pageIndex === undefined && copyWaits(trip)) {
      return (
        <PageStage
          page={null}
          leaf={leaf}
          trip={trip}
          today={today}
          mode="read"
          overlay={<WaitingPage trip={trip} leafKind={leaf.kind} title={chapterTitle(trip, front.book)} chapterOf={chapter} lost={lostEditsIn === trip.tripId} />}
        />
      );
    }
    const doc = chapter(trip.tripId);
    const pageIndex = leaf.pageIndex;
    const canEdit = trip.activeChapter?.canEdit === true && pageIndex !== undefined;
    const pageId = pageIndex !== undefined ? doc?.doc.pages[pageIndex]?.id : undefined;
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
              {limitNote(leaf)}
            </>
          ) : undefined
        }
        onPatchElement={canEdit && doc ? patchElementIn(doc, (current) => current.pages.findIndex((page) => page.id === pageId)) : undefined}
      />
    );
  };
}
