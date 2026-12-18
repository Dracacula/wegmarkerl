import type { PhotoPickRequest } from './PhotoPickerDialog';
import { BOOK_SCOPE_ID } from '../domain/bookScope';
import type { JournalBookCover } from '../domain/bookDocument';
import { MaterialSamples, type SamplesPlacement } from './MaterialSamples';
import type { BookEdits } from './useBookEdits';

interface Props {
  cover: JournalBookCover;
  edits: BookEdits;
  placement: SamplesPlacement;
  pickPhoto(request: PhotoPickRequest): void;
}

/** The cover's materials, as samples beside the book: every pick is a book edit and one undo step. A photo front asks which photo, from any of the user's trips. */
export function CoverEditor({ cover, edits, placement, pickPhoto }: Props) {
  return (
    <MaterialSamples
      cover={cover}
      placement={placement}
      onPick={edits.cover.set}
      onPickPhoto={() => pickPhoto({ tripId: BOOK_SCOPE_ID, onPick: (photoAttachmentId) => edits.cover.set({ front: 'photo', photoAttachmentId }) })}
    />
  );
}
