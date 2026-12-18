import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import i18n from '@/i18n';
import { api } from '@/lib/api';
import type { AttachmentDto, JournalBookDto, JournalResponseDto, JournalTripDto } from '@/lib/types';
import {
  parseBookDocument,
  serializeBookDocument,
  type JournalBookDocument,
} from '../domain/bookDocument';
import { BOOK_SCOPE_ID } from '../domain/bookScope';
import { buildBookSequence, type BookLeaf } from '../domain/bookSequence';
import { clearHeaderBands } from '../domain/headerBand';
import {
  isUpcoming,
  parseChapterDocument,
  serializeChapterDocument,
  type JournalDocumentV2,
} from '../domain/chapterDocument';
import { BOOK_HISTORY_KEY, BookHistory } from './bookHistory';
import { contentsView } from './contentsView';
import { applyQuickAdd, findQuickAddTarget, planQuickAdd, type QuickAddRequest, type QuickAddTarget } from './quickAdd';
import {
  RevisionedDocumentController,
  type RevisionedDocView,
} from './revisionedDocumentController';
import { useRevisionedDocument, type RevisionedDoc } from './useRevisionedDocument';

export type { RevisionedDoc };

export const JOURNAL_QUERY_KEY = ['atlas', 'journal'] as const;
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
  /** A trip's chapter, or the contents decor of the book for `BOOK_SCOPE_ID`. */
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

  const chapters = useRef(new Map<string, RevisionedDocumentController<JournalDocumentV2>>()).current;
  const chapterIds = useRef(new Map<string, string>()).current;
  const swappedOut = useRef<RevisionedDocumentController<JournalDocumentV2>[]>([]).current;
  const bookRef = useRef<RevisionedDocView<JournalBookDocument> | null>(null);
  const historyRef = useRef<BookHistory | null>(null);

  const [storeVersion, setStoreVersion] = useState(0);
  const bump = useCallback(() => setStoreVersion((v) => v + 1), []);

  if (!historyRef.current) {
    historyRef.current = new BookHistory(
      {
        chapterDocs: () => new Map([...chapters].map(([id, c]) => [id, c.getDoc()])),
        bookDoc: () => bookRef.current!.getDoc(),
        restore: (entry) => {
          for (const [id, doc] of Object.entries(entry.chapters)) chapters.get(id)?.update(() => doc);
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

  const saveChapter = useCallback(
    async (tripId: string, chapterId: string, json: string, expectedRevision: number) => {
      await queryClient.cancelQueries({ queryKey: JOURNAL_QUERY_KEY });
      const saved = await api.atlas.saveJournalChapter(tripId, { chapterId, expectedRevision, documentJson: json });
      // A chapter that was swapped out meanwhile keeps its save but must not replace the trip's new chapter in the cache.
      queryClient.setQueryData<JournalResponseDto>(JOURNAL_QUERY_KEY, (current) =>
        current
          ? { ...current, trips: current.trips.map((t) => (t.tripId === tripId && t.activeChapter?.id === chapterId ? { ...t, activeChapter: saved } : t)) }
          : current
      );
      return { revision: saved.revision, json: saved.documentJson };
    },
    [queryClient]
  );

  /** The header band rule with each day page's current upcoming state (a day without a date or unknown is upcoming, as in the sequence). */
  const normalizeBands = (tripId: string, doc: JournalDocumentV2): JournalDocumentV2 => {
    const dates = new Map(tripsRef.current.find((t) => t.tripId === tripId)?.days?.map((d) => [d.dayId, d.date] as const));
    return clearHeaderBands(doc, (page) => isUpcoming(dates.get(page.dayId ?? '') ?? null, todayRef.current));
  };

  // The registry is an idempotent cache keyed by trip: creating an entry during render has no side effects beyond it.
  const ensureChapter = (trip: JournalTripDto): RevisionedDocumentController<JournalDocumentV2> | undefined => {
    const chapter = trip.activeChapter;
    if (!chapter) return undefined;
    let controller = chapters.get(trip.tripId);
    // Sharing on or off, or joining, swaps the trip's chapter for another one whose revision is unrelated.
    if (controller && chapterIds.get(trip.tripId) !== chapter.id) {
      swappedOut.push(controller);
      chapters.delete(trip.tripId);
      controller = undefined;
    }
    if (!controller) {
      controller = new RevisionedDocumentController<JournalDocumentV2>({
        key: trip.tripId,
        revision: chapter.revision,
        json: chapter.documentJson,
        readOnly: !chapter.canEdit,
        parse: (json) => normalizeBands(trip.tripId, parseChapterDocument(json)),
        normalize: (doc) => normalizeBands(trip.tripId, doc),
        serialize: serializeChapterDocument,
        save: (json, expectedRevision) => saveChapter(trip.tripId, chapter.id, json, expectedRevision),
        onReplaced: (doc) => history.rebase(trip.tripId, doc, true),
      });
      controller.subscribe(bump);
      history.rebase(trip.tripId, controller.getDoc());
      chapters.set(trip.tripId, controller);
      chapterIds.set(trip.tripId, chapter.id);
    }
    return controller;
  };
  for (const trip of trips) ensureChapter(trip);

  // Detaching saves an unsaved edit, so it runs after the commit and not while rendering.
  useEffect(() => {
    for (const controller of swappedOut.splice(0)) controller.detach();
  }, [trips, swappedOut]);

  useEffect(() => {
    for (const trip of trips) {
      const chapter = trip.activeChapter;
      const controller = chapters.get(trip.tripId);
      if (!chapter || !controller) continue;
      controller.configure({ readOnly: !chapter.canEdit });
      controller.syncServer(chapter.documentJson, chapter.revision);
    }
  }, [trips, chapters]);

  useEffect(
    () => () => {
      for (const controller of chapters.values()) controller.detach();
    },
    [chapters]
  );

  const chapter = useCallback(
    (tripId: string): RevisionedDoc<JournalDocumentV2> | undefined =>
      tripId === BOOK_SCOPE_ID ? contentsView(book) : chapters.get(tripId)?.getSnapshot(),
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
    () => findQuickAddTarget({ trips, docs: new Map([...chapters].map(([id, c]) => [id, c.getDoc()])), today }),
    [trips, today, chapters, storeVersion]
  );

  const quickAdd = useCallback(
    <K extends keyof QuickAddPayloads>(
      kind: K,
      payload: QuickAddPayloads[K] & { tripId?: string }
    ): QuickAddResult | null => {
      const { tripId, ...fields } = payload;
      const docs = new Map([...chapters].map(([id, c]) => [id, c.getDoc()]));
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
    [chapters, history]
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
