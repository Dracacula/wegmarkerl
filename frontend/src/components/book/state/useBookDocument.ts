import { useCallback, useRef, type RefObject } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { JournalBookDto } from '@/lib/types';
import { parseBookDocument, serializeBookDocument, type JournalBookDocument } from '../domain/bookDocument';
import { BOOK_HISTORY_KEY, type BookHistory } from './bookHistory';
import type { RevisionedDocView } from './revisionedDocumentController';
import { useRevisionedDocument } from './useRevisionedDocument';

export const BOOK_QUERY_KEY = ['atlas', 'book'] as const;

interface BookDocumentOptions {
  saved: JournalBookDto | undefined;
  history: BookHistory;
  bookRef: RefObject<RevisionedDocView<JournalBookDocument> | null>;
}

export function useBookDocument({ saved, history, bookRef }: BookDocumentOptions) {
  const queryClient = useQueryClient();
  const saveBook = useCallback(
    async (json: string, expectedRevision: number) => {
      const next = await api.atlas.saveBook({ expectedRevision, documentJson: json });
      queryClient.setQueryData<JournalBookDto>(BOOK_QUERY_KEY, next);
      return { revision: next.revision, json: next.documentJson };
    },
    [queryClient]
  );

  const book = useRevisionedDocument<JournalBookDocument>({
    key: BOOK_HISTORY_KEY,
    revision: saved?.revision ?? 0,
    json: saved?.documentJson ?? '',
    parse: parseBookDocument,
    serialize: serializeBookDocument,
    save: saveBook,
    onReplaced: (doc) => history.rebase(BOOK_HISTORY_KEY, doc, true),
  });
  bookRef.current = book;
  const seeded = useRef(false);
  if (!seeded.current) {
    seeded.current = true;
    history.rebase(BOOK_HISTORY_KEY, book.getDoc());
  }
  return book;
}
