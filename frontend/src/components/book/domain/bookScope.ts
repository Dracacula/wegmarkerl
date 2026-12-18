import type { JournalTripDto } from '@/lib/types';
import { BOOK_LIMITS } from '../config/stage';
import type { JournalBookDocument } from './bookDocument';
import type { JournalElement, JournalDocumentV2, JournalPageDocV2 } from './chapterTypes';

/** The book document takes the place of a trip in the design engine: contents decor is edited like one page of a chapter. */
export const BOOK_SCOPE_ID = 'book';
export const CONTENTS_PAGE_ID = 'contents';

/** What the book document's decor holds, and what may travel between it and a chapter (never a trip's own photo, map or stamp). */
export const BOOK_DECOR_TYPES: readonly string[] = ['photo', 'sticker'];
export const CROSS_DOCUMENT_TYPES: readonly string[] = ['sticker'];

export const isBookScope = (id: string | null | undefined): boolean => id === BOOK_SCOPE_ID;

const views = new WeakMap<JournalElement[], JournalDocumentV2>();

/** The contents decor as a one-page chapter document, stable per decor list so unchanged decor keeps its identity. */
export function contentsDocument(book: JournalBookDocument): JournalDocumentV2 {
  const decor = book.contents.decor;
  let view = views.get(decor);
  if (!view) {
    const page: JournalPageDocV2 = { id: CONTENTS_PAGE_ID, kind: 'custom', arrangedBy: 'user', elements: decor };
    view = { version: 2, fillMode: 'manual', generatedDayKeys: [], removedDayKeys: [], pages: [page] };
    views.set(decor, view);
  }
  return view;
}

export function withContentsDocument(book: JournalBookDocument, doc: JournalDocumentV2): JournalBookDocument {
  const raw = doc.pages.find((p) => p.id === CONTENTS_PAGE_ID)?.elements ?? [];
  if (raw === book.contents.decor) return book;
  const decor = raw.filter((el) => BOOK_DECOR_TYPES.includes(el.type)).slice(0, BOOK_LIMITS.decorElements);
  return { ...book, contents: { ...book.contents, decor } };
}

/** The trip handed to element views that sit on a book page: decor never reads it. */
export const BOOK_LEVEL_TRIP: JournalTripDto = {
  tripId: BOOK_SCOPE_ID,
  title: '',
  startDate: null,
  endDate: null,
  countries: [],
  stops: [],
  note: '',
  imageAttachmentIds: [],
  images: [],
  canUploadPhotos: false,
};
