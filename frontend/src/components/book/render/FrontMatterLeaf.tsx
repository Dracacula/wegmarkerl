import type { ReactNode } from 'react';
import type { JournalTripDto } from '@/lib/types';
import type { CoverTab } from '../config/frontMatter';
import type { JournalBookDocument } from '../domain/bookDocument';
import { BOOK_LEVEL_TRIP, BOOK_SCOPE_ID } from '../domain/bookScope';
import type { BookLeaf, ContentsRow } from '../domain/bookSequence';
import type { JournalElement } from '../domain/chapterDocument';
import type { BookEdits } from '../state/editingApi';
import { BlankPage } from './BlankPage';
import { ElementLayer } from './ElementLayer';
import { ContentsPage } from './ContentsPage';
import { ArchivePageView, type ArchiveInBook } from './archive/ArchivePageView';
import { CoverBoard } from './CoverBoard';
import { CoverFace } from './CoverFace';
import { InsideCover } from './InsideCover';
import { leafDecor } from './leafDecor';

export interface FrontMatter {
  book: JournalBookDocument;
  displayName: string;
  coverPhotoUrl?: string;
  trips: readonly JournalTripDto[];
  today: string;
  rows: readonly ContentsRow[];
  onJump(leafKey: string): void;
  edits?: BookEdits;
  onCoverTab?(tab: CoverTab): void;
  archive?: ArchiveInBook;
  decor?: {
    selectedId?: string;
    overlayFor(pageId: string): ReactNode;
    onPatchElement(pageId: string, elementId: string, fn: (cur: JournalElement) => JournalElement): void;
  };
}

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
  const decor = leafDecor(leaf, front.book);
  return (
    <BlankPage
      leaf={leaf}
      mode={(contents || decor) && designing ? 'design' : 'read'}
      scope={decor && designing ? { tripId: BOOK_SCOPE_ID, pageId: decor.pageId } : undefined}
      overlay={decor && designing ? front.decor?.overlayFor(decor.pageId) : undefined}
    >
      {leaf.kind === 'inside-cover' && <InsideCover book={front.book} displayName={front.displayName} edits={front.edits} />}
      {leaf.kind === 'archive' && front.archive && <ArchivePageView leaf={leaf} archive={front.archive} />}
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
          archive={front.archive}
        />
      )}
      {decor && (
        /* Own stacking context: item z-indexes never reach the ribbon or the tabs. */
        <div className="pointer-events-none absolute inset-0 isolate [&>*]:pointer-events-auto">
          <ElementLayer
            elements={decor.elements}
            trip={BOOK_LEVEL_TRIP}
            today={front.today}
            mode={designing ? 'design' : 'read'}
            selectedId={front.decor?.selectedId}
            onPatchElement={designing && front.decor ? (elementId, fn) => front.decor!.onPatchElement(decor.pageId, elementId, fn) : undefined}
          />
        </div>
      )}
    </BlankPage>
  );
}
