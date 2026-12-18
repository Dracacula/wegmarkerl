import type { JournalBookCover } from '../domain/bookDocument';
import { MaterialSamples, type SamplesPlacement } from './MaterialSamples';
import type { BookEdits } from './useBookEdits';

interface Props {
  cover: JournalBookCover;
  edits: BookEdits;
  placement: SamplesPlacement;
}

/** The cover's materials, as samples beside the book: every pick is a book edit and one undo step. A photo front asks which photo, from any of the user's trips. */
export function CoverEditor({ cover, edits, placement }: Props) {
  return (
    <MaterialSamples
      cover={cover}
      placement={placement}
      onPick={edits.cover.set}
      onPickPhoto={edits.cover.pickPhoto}
    />
  );
}
