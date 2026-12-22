import { useCallback, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import i18n from '@/i18n';
import { api } from '@/lib/api';
import { JOURNAL_QUERY_KEY } from '@/lib/atlasCache';
import type { AttachmentDto, JournalBookDto, JournalTripDto } from '@/lib/types';
import {
  parseBookDocument,
  serializeBookDocument,
  type JournalBookDocument,
} from '../domain/bookDocument';
import { BOOK_SCOPE_ID } from '../domain/bookScope';
import { buildBookSequence, type BookLeaf } from '../domain/bookSequence';
import type { JournalDocumentV2 } from '../domain/chapterDocument';
import { BOOK_HISTORY_KEY, BookHistory } from './bookHistory';
import { bookDecorView } from './decorView';
import { applyQuickAdd, findQuickAddTarget, planQuickAdd, type QuickAddRequest, type QuickAddTarget } from './quickAdd';
import type { RevisionedDocView } from './revisionedDocumentController';
import { useChapterControllers } from './useChapterControllers';
import { useRevisionedDocument, type RevisionedDoc } from './useRevisionedDocument';

export type { RevisionedDoc };

export const BOOK_QUERY_KEY = ['atlas', 'book'] as const;

const EMPTY_TRIPS: readonly JournalTripDto[] = [];

export interface QuickAddPayloads {
  note: { text: string; title?: string };
  photo: { attachmentId: string; caption?: string };
}

export interface QuickAddResult {
  tripId: string;
  pageId: string;
  elementId: string;
}

export interface BookHistoryApi {
  undo(): void;
  redo(): void;
  canUndo: boolean;
  canRedo: boolean;
  commit(label: string): void;
  /** Number of undo steps right now. */
  readonly depth: number;
  /** Puts the book document back as it was at `depth` without leaving an undo step. */
  rewind(depth: number, doc: JournalBookDocument): void;
}

export interface UseBookResult {
  isLoading: boolean;
  isError: boolean;
  trips: readonly JournalTripDto[];
  today: string;
  sequence: BookLeaf[];
  book: RevisionedDoc<JournalBookDocument>;
  /** A trip's chapter, or the decor pages of the book for `BOOK_SCOPE_ID`. */
  chapter(tripId: string): RevisionedDoc<JournalDocumentV2> | undefined;
  history: BookHistoryApi;
  uploadPhoto(tripId: string, file: File): Promise<AttachmentDto>;
  /** Where `quickAdd` would put something right now; null when no chapter can take it. */
  quickAddTarget: QuickAddTarget | null;
  quickAdd<K extends keyof QuickAddPayloads>(
    kind: K,
    payload: QuickAddPayloads[K] & { tripId?: string }
  ): QuickAddResult | null;
}

// The sequence only needs page structure, so elements stay out of the per-edit JSON.
const structureCache = new WeakMap<JournalDocumentV2, string>();
function structureJson(doc: JournalDocumentV2): string {
  let json = structureCache.get(doc);
  if (json === undefined) {
    json = JSON.stringify({ ...doc, pages: doc.pages.map((page) => ({ ...page, elements: [] })) });
    structureCache.set(doc, json);
  }
  return json;
}

function stripExtension(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

export function useBook(): UseBookResult {
  const queryClient = useQueryClient();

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

  const saveBook = useCallback(
    async (json: string, expectedRevision: number) => {
      const saved = await api.atlas.saveBook({ expectedRevision, documentJson: json });
      queryClient.setQueryData<JournalBookDto>(BOOK_QUERY_KEY, saved);
      return { revision: saved.revision, json: saved.documentJson };
    },
    [queryClient]
  );

  const book = useRevisionedDocument<JournalBookDocument>({
    key: BOOK_HISTORY_KEY,
    revision: bookQuery.data?.revision ?? 0,
    json: bookQuery.data?.documentJson ?? '',
    parse: parseBookDocument,
    serialize: serializeBookDocument,
    save: saveBook,
    onReplaced: (doc) => history.rebase(BOOK_HISTORY_KEY, doc, true),
  });
  bookRef.current = book;
  const bookSeeded = useRef(false);
  if (!bookSeeded.current) {
    bookSeeded.current = true;
    history.rebase(BOOK_HISTORY_KEY, book.getDoc());
  }

  const controllers = useChapterControllers({ trips, tripsRef, todayRef, history, onChange: bump });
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

  const uploadPhoto = useCallback(
    async (tripId: string, file: File): Promise<AttachmentDto> => {
      if (!file.type.startsWith('image/')) throw new Error(i18n.t('book.sync.notImage'));
      const uploaded = await api.attachments.upload(tripId, {
        ownerType: 'Trip',
        ownerId: tripId,
        kind: 'Image',
        label: stripExtension(file.name) || i18n.t('book.sync.photoLabel'),
        file,
      });
      await queryClient.invalidateQueries({ queryKey: JOURNAL_QUERY_KEY });
      return uploaded;
    },
    [queryClient]
  );

  const quickAddTarget = useMemo(
    () => findQuickAddTarget({ trips, docs: controllers.docs(), today }),
    [trips, today, controllers.docs, storeVersion]
  );

  const quickAdd = useCallback(
    <K extends keyof QuickAddPayloads>(
      kind: K,
      payload: QuickAddPayloads[K] & { tripId?: string }
    ): QuickAddResult | null => {
      const { tripId, ...fields } = payload;
      const docs = controllers.docs();
      const plan = planQuickAdd({
        trips: tripsRef.current,
        docs,
        today: todayRef.current,
        tripId,
        payload: { kind, ...fields } as unknown as QuickAddRequest,
      });
      if (!plan) return null;
      history.commit('pending');
      chapters.get(plan.tripId)!.update((doc) => applyQuickAdd(doc, plan));
      history.commit('quickAdd');
      return { tripId: plan.tripId, pageId: plan.pageId, elementId: plan.element.id };
    },
    [chapters, controllers.docs, history]
  );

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
    uploadPhoto,
    quickAddTarget,
    quickAdd,
  };
}
