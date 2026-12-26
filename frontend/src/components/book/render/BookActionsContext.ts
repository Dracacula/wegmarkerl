import { createContext, useContext } from 'react';
import type { JournalMarker } from '../domain/bookMarkers';
import type { JournalStopDto } from '@/lib/types';
import type { ChecklistElement, NoteElement, QuoteElement, StopsElement } from '../domain/chapterDocument';
import type { StopsLook } from './elements/StopsView';
import type { LightboxImage } from '../domain/photoImage';

export type { LightboxImage };

/** A note on a page, or a sticky note stuck onto the book. */
export type ReadableNote = NoteElement | JournalMarker;

/** An element of a page, as it is read in full. */
export type ReadableElement = { name: string } & (
  | { type: 'stops'; element: StopsElement; stops: readonly JournalStopDto[]; look: StopsLook }
  | { type: 'checklist'; element: ChecklistElement }
  | { type: 'quote'; element: QuoteElement }
);

export interface BookActions {
  openLightbox(images: readonly LightboxImage[], index: number, origin?: HTMLElement): void;
  openNote?(note: ReadableNote, origin?: HTMLElement): void;
  openElement?(readable: ReadableElement, origin?: HTMLElement): void;
  openCountry?(code: string): void;
  commitEdit?(label: string): void;
  fitPhoto?(attachmentId: string): void;
  openTogether?(): void;
}

export const BookActionsContext = createContext<BookActions | null>(null);

export function useBookActions(): BookActions | null {
  return useContext(BookActionsContext);
}
