import type { JournalBookDocument } from '../domain/bookDocument';
import { bookDecorDocument, withBookDecorDocument } from '../domain/bookScope';
import type { JournalDocumentV2 } from '../domain/chapterDocument';
import type { RevisionedDoc } from './useRevisionedDocument';

const views = new WeakMap<object, RevisionedDoc<JournalDocumentV2>>();

export function bookDecorView(book: RevisionedDoc<JournalBookDocument>): RevisionedDoc<JournalDocumentV2> {
  let view = views.get(book);
  if (!view) {
    view = {
      ...book,
      doc: bookDecorDocument(book.doc),
      getDoc: () => bookDecorDocument(book.getDoc()),
      update: (fn, options) => book.update((current) => withBookDecorDocument(current, fn(bookDecorDocument(current))), options),
    };
    views.set(book, view);
  }
  return view;
}
