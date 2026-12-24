import { useCallback, useEffect, useMemo, useRef, type RefObject } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import { JOURNAL_QUERY_KEY } from '@/lib/atlasCache';
import type { JournalResponseDto, JournalTripDto } from '@/lib/types';
import {
  isUpcoming,
  parseChapterDocument,
  serializeChapterDocument,
  type JournalDocumentV2,
} from '../domain/chapterDocument';
import { combineChapters, fitsLimits, reuseUnchanged } from '../domain/combineChapters';
import { clearHeaderBands } from '../domain/headerBand';
import type { BookHistory } from './bookHistory';
import { NewsHold } from './newsHold';
import { rescueEdits } from './rescueEdits';
import { RevisionedDocumentController } from './revisionedDocumentController';

interface ChapterControllerOptions {
  trips: readonly JournalTripDto[];
  tripsRef: RefObject<readonly JournalTripDto[]>;
  todayRef: RefObject<string>;
  history: BookHistory;
  onChange: () => void;
  /** Unsaved edits of a chapter the person no longer has open could be saved nowhere. */
  onLost: (tripId: string) => void;
}

interface SwappedOut {
  tripId: string;
  controller: RevisionedDocumentController<JournalDocumentV2>;
  wasShared: boolean;
}

const combineMine = (base: JournalDocumentV2, mine: JournalDocumentV2, theirs: JournalDocumentV2) => combineChapters(base, mine, theirs, 'mine');

export function useChapterControllers({ trips, tripsRef, todayRef, history, onChange, onLost }: ChapterControllerOptions) {
  const queryClient = useQueryClient();
  const chapters = useRef(new Map<string, RevisionedDocumentController<JournalDocumentV2>>()).current;
  const openChapters = useRef(new Map<string, { id: string; isShared: boolean }>()).current;
  const swappedOut = useRef<SwappedOut[]>([]).current;

  const hold = useMemo(
    () =>
      new NewsHold(() => {
        for (const controller of chapters.values()) controller.settle();
      }),
    [chapters]
  );
  useEffect(() => hold.watchTyping(), [hold]);

  const saveChapter = useCallback(
    async (tripId: string, chapterId: string, json: string, expectedRevision: number) => {
      await queryClient.cancelQueries({ queryKey: JOURNAL_QUERY_KEY });
      const saved = await api.atlas.saveJournalChapter(tripId, { chapterId, expectedRevision, documentJson: json }).catch((err: unknown) => {
        // The chapter is no longer this person's: they left it elsewhere, were removed, or sharing changed.
        if (err instanceof ApiError && (err.status === 403 || err.status === 404)) void queryClient.invalidateQueries({ queryKey: JOURNAL_QUERY_KEY });
        throw err;
      });
      // A swapped-out chapter must not replace the trip's new chapter in the cache.
      queryClient.setQueryData<JournalResponseDto>(JOURNAL_QUERY_KEY, (current) =>
        current
          ? { ...current, trips: current.trips.map((t) => (t.tripId === tripId && t.activeChapter?.id === chapterId ? { ...t, activeChapter: saved } : t)) }
          : current
      );
      return { revision: saved.revision, json: saved.documentJson };
    },
    [queryClient]
  );

  const normalizeBands = (tripId: string, doc: JournalDocumentV2): JournalDocumentV2 => {
    const dates = new Map(tripsRef.current.find((t) => t.tripId === tripId)?.days?.map((d) => [d.dayId, d.date] as const));
    return clearHeaderBands(doc, (page) => isUpcoming(dates.get(page.dayId ?? '') ?? null, todayRef.current));
  };

  // Creating during render is safe only while this stays idempotent.
  const ensureChapter = (trip: JournalTripDto): RevisionedDocumentController<JournalDocumentV2> | undefined => {
    const chapter = trip.activeChapter;
    const previous = openChapters.get(trip.tripId);
    const swapped = previous !== undefined && previous.id !== chapter?.id;
    let controller = chapters.get(trip.tripId);
    // A swapped chapter's revision is unrelated to the previous one.
    if (controller && swapped) {
      swappedOut.push({ tripId: trip.tripId, controller, wasShared: previous.isShared });
      chapters.delete(trip.tripId);
      controller = undefined;
    }
    if (!chapter) return undefined;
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
        combining: {
          combine: (base, mine, theirs) => reuseUnchanged(combineMine(base, mine, theirs), mine),
          fits: fitsLimits,
          held: () => hold.active,
          onNews: (news) => history.takeNews(trip.tripId, news),
        },
      });
      controller.subscribe(onChange);
      history.rebase(trip.tripId, controller.getDoc(), swapped);
      chapters.set(trip.tripId, controller);
    }
    // An older step could put text that was private, or deleted, in front of everyone who joins.
    const becameShared = previous?.id === chapter.id && !previous.isShared && chapter.isShared;
    openChapters.set(trip.tripId, { id: chapter.id, isShared: chapter.isShared });
    if (becameShared) history.forget(trip.tripId);
    return controller;
  };
  for (const trip of trips) ensureChapter(trip);

  const rescue = useCallback(
    async (tripId: string, controller: RevisionedDocumentController<JournalDocumentV2>) => {
      const work = controller.abandon();
      if (!work) return;
      const saved = await rescueEdits<JournalDocumentV2>({
        work,
        copy: async () => {
          const trip = tripsRef.current.find((t) => t.tripId === tripId);
          if (trip?.sharing?.waitingCopy) return api.atlas.waitingJournalCopy(tripId);
          const { trips: latest } = await api.atlas.journal();
          const own = latest.find((t) => t.tripId === tripId)?.activeChapter;
          if (!own || own.isShared) throw new ApiError(404, 'No own chapter');
          return own;
        },
        combine: combineMine,
        parse: parseChapterDocument,
        serialize: serializeChapterDocument,
        save: (chapterId, json, revision) => saveChapter(tripId, chapterId, json, revision),
      });
      if (!saved) onLost(tripId);
    },
    [onLost, saveChapter, tripsRef]
  );

  // Detaching saves an unsaved edit, so it runs after the commit and not while rendering.
  useEffect(() => {
    for (const { tripId, controller, wasShared } of swappedOut.splice(0)) {
      const sharing = trips.find((t) => t.tripId === tripId)?.sharing;
      // Only an own copy of the same chapter may take the edits; they never go into a shared one.
      if (wasShared && sharing && !sharing.inSharedChapter) void rescue(tripId, controller);
      else void controller.detach().then((saved) => saved || onLost(tripId));
    }
  }, [trips, swappedOut, rescue, onLost]);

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
      for (const controller of chapters.values()) void controller.detach();
    },
    [chapters]
  );

  const docs = useCallback(() => new Map([...chapters].map(([id, c]) => [id, c.getDoc()])), [chapters]);

  return { chapters, docs, holdNews: hold.begin };
}
