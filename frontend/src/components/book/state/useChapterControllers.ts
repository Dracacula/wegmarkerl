import { useCallback, useEffect, useRef, type RefObject } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { JOURNAL_QUERY_KEY } from '@/lib/atlasCache';
import type { JournalResponseDto, JournalTripDto } from '@/lib/types';
import {
  isUpcoming,
  parseChapterDocument,
  serializeChapterDocument,
  type JournalDocumentV2,
} from '../domain/chapterDocument';
import { clearHeaderBands } from '../domain/headerBand';
import type { BookHistory } from './bookHistory';
import { RevisionedDocumentController } from './revisionedDocumentController';

interface ChapterControllerOptions {
  trips: readonly JournalTripDto[];
  tripsRef: RefObject<readonly JournalTripDto[]>;
  todayRef: RefObject<string>;
  history: BookHistory;
  onChange: () => void;
}

/** One document controller per trip chapter, kept in step with the journal query. */
export function useChapterControllers({ trips, tripsRef, todayRef, history, onChange }: ChapterControllerOptions) {
  const queryClient = useQueryClient();
  const chapters = useRef(new Map<string, RevisionedDocumentController<JournalDocumentV2>>()).current;
  const chapterIds = useRef(new Map<string, string>()).current;
  const swappedOut = useRef<RevisionedDocumentController<JournalDocumentV2>[]>([]).current;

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
      controller.subscribe(onChange);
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

  const docs = useCallback(() => new Map([...chapters].map(([id, c]) => [id, c.getDoc()])), [chapters]);

  return { chapters, docs };
}
