import type { JournalTripDto } from '@/lib/types';
import { BOOK_LIMITS } from '../config/stage';
import type { JournalBookDocument } from './bookDocument';
import type { JournalElement, JournalDocumentV2, JournalPageDocV2 } from './chapterTypes';

/** The book document takes the place of a trip in the design engine: contents and bookplate decor are edited like two pages of a chapter. */
export const BOOK_SCOPE_ID = 'book';
export const CONTENTS_PAGE_ID = 'contents';
export const BOOKPLATE_PAGE_ID = 'bookplate';

/** What the book document's decor holds, and what may travel between it and a chapter (never a trip's own photo, map or stamp). */
export const BOOK_DECOR_TYPES: readonly string[] = ['photo', 'sticker'];
export const CROSS_DOCUMENT_TYPES: readonly string[] = ['sticker'];

export const isBookScope = (id: string | null | undefined): boolean => id === BOOK_SCOPE_ID;

const views = new WeakMap<JournalElement[], JournalDocumentV2>();

const decorPage = (id: string, elements: JournalElement[]): JournalPageDocV2 => ({ id, kind: 'custom', arrangedBy: 'user', elements });

/** The book's decor as a two-page chapter document (contents, bookplate), stable while neither decor list changes. */
export function bookDecorDocument(book: JournalBookDocument): JournalDocumentV2 {
  const contents = book.contents.decor;
  const bookplate = book.bookplate.decor;
  let view = views.get(contents);
  if (!view || view.pages[1].elements !== bookplate) {
    view = { version: 2, fillMode: 'manual', generatedDayKeys: [], removedDayKeys: [], pages: [decorPage(CONTENTS_PAGE_ID, contents), decorPage(BOOKPLATE_PAGE_ID, bookplate)] };
    views.set(contents, view);
  }
  return view;
}

const allowedDecor = (raw: JournalElement[]): JournalElement[] => raw.filter((el) => BOOK_DECOR_TYPES.includes(el.type)).slice(0, BOOK_LIMITS.decorElements);

export function withBookDecorDocument(book: JournalBookDocument, doc: JournalDocumentV2): JournalBookDocument {
  const contents = doc.pages.find((p) => p.id === CONTENTS_PAGE_ID)?.elements ?? [];
  const bookplate = doc.pages.find((p) => p.id === BOOKPLATE_PAGE_ID)?.elements ?? [];
  if (contents === book.contents.decor && bookplate === book.bookplate.decor) return book;
  return {
    ...book,
    contents: contents === book.contents.decor ? book.contents : { ...book.contents, decor: allowedDecor(contents) },
    bookplate: bookplate === book.bookplate.decor ? book.bookplate : { ...book.bookplate, decor: allowedDecor(bookplate) },
  };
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
