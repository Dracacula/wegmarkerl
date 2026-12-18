import type { JournalBookDocument } from '../domain/bookDocument';
import { contentsDocument, withContentsDocument } from '../domain/bookScope';
import type { JournalDocumentV2 } from '../domain/chapterDocument';
import type { RevisionedDoc } from './useRevisionedDocument';

const views = new WeakMap<object, RevisionedDoc<JournalDocumentV2>>();

/** The book document seen as the one-page chapter the design engine works on; its edits are book edits, saved and undone with the book. */
export function contentsView(book: RevisionedDoc<JournalBookDocument>): RevisionedDoc<JournalDocumentV2> {
  let view = views.get(book);
  if (!view) {
    view = {
      ...book,
      doc: contentsDocument(book.doc),
      getDoc: () => contentsDocument(book.getDoc()),
      update: (fn, options) => book.update((current) => withContentsDocument(current, fn(contentsDocument(current))), options),
    };
    views.set(book, view);
  }
  return view;
}
