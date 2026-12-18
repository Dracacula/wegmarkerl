import type { JournalTripDto } from '@/lib/types';
import type { JournalBookDocument } from '../domain/bookDocument';
import type { BookLeaf, ContentsRow } from '../domain/bookSequence';
import { BlankPage } from './BlankPage';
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
}

/** Cover, inside cover, contents and padding: the faces that belong to the book, not to a chapter. */
export function FrontMatterLeaf({ leaf, front }: { leaf: BookLeaf; front: FrontMatter }) {
  if (leaf.kind === 'cover') {
    return (
      <CoverBoard>
        <CoverFace book={front.book} displayName={front.displayName} photoUrl={front.coverPhotoUrl} />
      </CoverBoard>
    );
  }
  return (
    <BlankPage leaf={leaf}>
      {leaf.kind === 'inside-cover' && <InsideCover book={front.book} displayName={front.displayName} />}
      {leaf.kind === 'contents' && (
        <ContentsPage
          rows={front.rows}
          trips={front.trips}
          book={front.book}
          today={front.today}
          pageIndex={leaf.pageIndex ?? 0}
          mode="read"
          onJump={front.onJump}
        />
      )}
    </BlankPage>
  );
}
