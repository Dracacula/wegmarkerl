import type { ReactNode } from 'react';
import type { JournalTripDto } from '@/lib/types';
import type { CoverTab } from '../config/frontMatter';
import type { JournalBookDocument } from '../domain/bookDocument';
import { BOOK_LEVEL_TRIP, BOOK_SCOPE_ID, BOOKPLATE_PAGE_ID, CONTENTS_PAGE_ID } from '../domain/bookScope';
import type { BookLeaf, ContentsRow } from '../domain/bookSequence';
import type { JournalElement } from '../domain/chapterDocument';
import type { BookEdits } from '../edit/useBookEdits';
import { BlankPage } from './BlankPage';
import { ElementLayer } from './ElementLayer';
import { ContentsPage } from './ContentsPage';
import { CoverBoard } from './CoverBoard';
import { CoverFace } from './CoverFace';
import { InsideCover } from './InsideCover';

export interface FrontMatter {
  book: JournalBookDocument;
  displayName: string;
  coverPhotoUrl?: string;
  trips: readonly JournalTripDto[];
  today: string;
  rows: readonly ContentsRow[];
  onJump(leafKey: string): void;
  /** Design mode of the book's own faces: set while designing, with the edits it makes. */
  edits?: BookEdits;
  /** Pressing the cover's label or photo window: opens that tab of the cover toolbox. */
  onCoverTab?(tab: CoverTab): void;
  /** The decor of the contents page and the bookplate in design mode: what is selected, the tools over a page and an element's own edits. */
  decor?: {
    selectedId?: string;
    overlayFor(pageId: string): ReactNode;
    onPatchElement(pageId: string, elementId: string, fn: (cur: JournalElement) => JournalElement): void;
  };
}

/** Cover, inside cover, contents and padding: the faces that belong to the book, not to a chapter. */
export function FrontMatterLeaf({ leaf, front }: { leaf: BookLeaf; front: FrontMatter }) {
  if (leaf.kind === 'cover') {
    return (
      <CoverBoard>
        <CoverFace book={front.book} displayName={front.displayName} photoUrl={front.coverPhotoUrl} edits={front.edits} onTab={front.onCoverTab} />
      </CoverBoard>
    );
  }
  const contents = leaf.kind === 'contents';
  const designing = front.edits !== undefined;
  const decorPageId = contents && (leaf.pageIndex ?? 0) === 0 ? CONTENTS_PAGE_ID : leaf.kind === 'inside-cover' ? BOOKPLATE_PAGE_ID : null;
  const decorList = decorPageId === CONTENTS_PAGE_ID ? front.book.contents.decor : front.book.bookplate.decor;
  const decor = decorPageId ? [...decorList].sort((a, b) => a.zIndex - b.zIndex) : [];
  return (
    <BlankPage
      leaf={leaf}
      mode={(contents || decorPageId) && designing ? 'design' : 'read'}
      scope={decorPageId && designing ? { tripId: BOOK_SCOPE_ID, pageId: decorPageId } : undefined}
      overlay={decorPageId && designing ? front.decor?.overlayFor(decorPageId) : undefined}
    >
      {leaf.kind === 'inside-cover' && <InsideCover book={front.book} displayName={front.displayName} edits={front.edits} />}
      {contents && (
        <ContentsPage
          rows={front.rows}
          trips={front.trips}
          book={front.book}
          today={front.today}
          pageIndex={leaf.pageIndex ?? 0}
          mode={designing ? 'design' : 'read'}
          edits={front.edits}
          onJump={front.onJump}
        />
      )}
      {decorPageId && (
        /* Its own stacking context: item z-indexes never reach the ribbon or the tabs. */
        <div className="pointer-events-none absolute inset-0 isolate [&>*]:pointer-events-auto">
          <ElementLayer
            elements={decor}
            trip={BOOK_LEVEL_TRIP}
            today={front.today}
            mode={designing ? 'design' : 'read'}
            selectedId={front.decor?.selectedId}
            onPatchElement={designing && front.decor ? (elementId, fn) => front.decor!.onPatchElement(decorPageId, elementId, fn) : undefined}
          />
        </div>
      )}
    </BlankPage>
  );
}
