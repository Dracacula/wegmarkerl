import { useCallback, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { JOURNAL_QUERY_KEY } from '@/lib/atlasCache';
import type { AttachmentDto, JournalTripDto } from '@/lib/types';
import type { JournalBookDocument } from '../domain/bookDocument';
import { BOOK_SCOPE_ID } from '../domain/bookScope';
import { buildBookSequence, type BookLeaf } from '../domain/bookSequence';
import type { JournalDocumentV2 } from '../domain/chapterDocument';
import { BookHistory } from './bookHistory';
import { bookDecorView } from './decorView';
import type { QuickAddTarget } from './quickAdd';
import type { RevisionedDocView } from './revisionedDocumentController';
import { BOOK_QUERY_KEY, useBookDocument } from './useBookDocument';
import { useChapterControllers } from './useChapterControllers';
import { usePhotoUpload } from './usePhotoUpload';
import { useQuickAdd, type QuickAddPayloads, type QuickAddResult } from './useQuickAdd';
import type { RevisionedDoc } from './useRevisionedDocument';

export type { RevisionedDoc };

export { BOOK_QUERY_KEY };
export type { QuickAddPayloads, QuickAddResult };

const EMPTY_TRIPS: readonly JournalTripDto[] = [];

export interface BookHistoryApi {
  undo(): void;
  redo(): void;
  canUndo: boolean;
  canRedo: boolean;
  commit(label: string): void;
  readonly depth: number;
  rewind(depth: number, doc: JournalBookDocument): void;
}

export interface UseBookResult {
  isLoading: boolean;
  isError: boolean;
  trips: readonly JournalTripDto[];
  today: string;
  sequence: readonly BookLeaf[];
  book: RevisionedDoc<JournalBookDocument>;
  chapter(tripId: string): RevisionedDoc<JournalDocumentV2> | undefined;
  history: BookHistoryApi;
  /** Others' changes wait until the returned function is called. */
  holdNews(): () => void;
  uploadPhoto(tripId: string, file: File): Promise<AttachmentDto>;
  quickAddTarget: QuickAddTarget | null;
  quickAdd<K extends keyof QuickAddPayloads>(
    kind: K,
    payload: QuickAddPayloads[K] & { tripId?: string }
  ): QuickAddResult | null;
  /** The trip whose last edits could neither be saved nor put into the person's copy. */
  lostEditsIn: string | null;
}

const structureCache = new WeakMap<JournalDocumentV2, string>();
function structureJson(doc: JournalDocumentV2): string {
  let json = structureCache.get(doc);
  if (json === undefined) {
    json = JSON.stringify({ ...doc, pages: doc.pages.map((page) => ({ ...page, elements: [] })) });
    structureCache.set(doc, json);
  }
  return json;
}

export function useBook(): UseBookResult {
  const journalQuery = useQuery({
    queryKey: JOURNAL_QUERY_KEY,
    queryFn: () => api.atlas.journal(),
    staleTime: 0,
  });
  const bookQuery = useQuery({
    queryKey: BOOK_QUERY_KEY,
    queryFn: () => api.atlas.book(),
    staleTime: 0,
  });

  const trips = journalQuery.data?.trips ?? EMPTY_TRIPS;
  const today = journalQuery.data?.today ?? '';
  const tripsRef = useRef(trips);
  tripsRef.current = trips;
  const todayRef = useRef(today);
  todayRef.current = today;

  const bookRef = useRef<RevisionedDocView<JournalBookDocument> | null>(null);
  const historyRef = useRef<BookHistory | null>(null);

  const [storeVersion, setStoreVersion] = useState(0);
  const bump = useCallback(() => setStoreVersion((v) => v + 1), []);

  if (!historyRef.current) {
    historyRef.current = new BookHistory(
      {
        chapterDocs: () => controllers.docs(),
        bookDoc: () => bookRef.current!.getDoc(),
        restore: (entry) => {
          for (const [id, doc] of Object.entries(entry.chapters)) controllers.chapters.get(id)?.update(() => doc);
          if (entry.book) {
            const restored = entry.book;
            bookRef.current!.update(() => restored);
          }
        },
      },
      bump
    );
  }
  const history = historyRef.current;

  const book = useBookDocument({ saved: bookQuery.data, history, bookRef });

  const [lostEditsIn, setLostEditsIn] = useState<string | null>(null);
  const controllers = useChapterControllers({ trips, tripsRef, todayRef, history, onChange: bump, onLost: setLostEditsIn });
  const { chapters } = controllers;

  const chapter = useCallback(
    (tripId: string): RevisionedDoc<JournalDocumentV2> | undefined =>
      tripId === BOOK_SCOPE_ID ? bookDecorView(book) : chapters.get(tripId)?.getSnapshot(),
    [chapters, storeVersion, book]
  );

  const sequence = useMemo(() => {
    const local = trips.map((trip) => {
      const controller = chapters.get(trip.tripId);
      return controller && trip.activeChapter
        ? { ...trip, activeChapter: { ...trip.activeChapter, documentJson: structureJson(controller.getDoc()) } }
        : trip;
    });
    return buildBookSequence(local, book.doc, today);
  }, [trips, book.doc, today, chapters, storeVersion]);

  const uploadPhoto = usePhotoUpload();
  const { quickAddTarget, quickAdd } = useQuickAdd({ trips, today, tripsRef, todayRef, controllers, history, storeVersion });

  const historyApi = useMemo<BookHistoryApi>(
    () => ({
      undo: history.undo,
      redo: history.redo,
      commit: history.commit,
      canUndo: history.canUndo,
      canRedo: history.canRedo,
      get depth() {
        return history.depth;
      },
      rewind: history.rewind,
    }),
    [history, storeVersion]
  );

  return {
    isLoading: journalQuery.isLoading || bookQuery.isLoading,
    isError: journalQuery.isError || bookQuery.isError,
    trips,
    today,
    sequence,
    book,
    chapter,
    history: historyApi,
    holdNews: controllers.holdNews,
    uploadPhoto,
    quickAddTarget,
    quickAdd,
    lostEditsIn,
  };
}
