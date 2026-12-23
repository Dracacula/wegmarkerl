import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { JournalTripDto } from '@/lib/types';
import { JOURNAL_QUERY_KEY } from '@/lib/atlasCache';
import { createClientId, type JournalDocumentV2 } from '../domain/chapterDocument';
import type { FillMode } from '../domain/chapterTypes';
import { addPage, arrangePageAgain, canAddPage, deletePage, duplicatePage, movePage, restoreDayPage, setFillMode } from '../domain/pageOps';
import { suggestedLayoutIds } from '../domain/trayItems';
import type { UseBookResult } from '../state/useBook';

interface Options {
  book: Pick<UseBookResult, 'chapter' | 'history' | 'sequence' | 'trips'>;
  onPageRemoved(deletedKey: string, nextKey: string | undefined): void;
  reveal(leafKey: string): void;
}

/** The writes to a chapter's pages; the shown page follows to whatever was added or moved. */
export function usePageOps({ book, onPageRemoved, reveal }: Options) {
  const queryClient = useQueryClient();
  const { chapter, history, sequence, trips } = book;
  const [arrived, setArrived] = useState<string | null>(null);
  const [restoredIn, setRestoredIn] = useState<string[]>([]);
  const revealRef = useRef(reveal);
  revealRef.current = reveal;

  useEffect(() => {
    if (!arrived || !sequence.some((leaf) => leaf.key === arrived)) return;
    revealRef.current(arrived);
    setArrived(null);
  }, [arrived, sequence]);

  useEffect(() => {
    const saved = restoredIn.filter((tripId) => chapter(tripId)?.status === 'saved');
    if (saved.length === 0) return;
    setRestoredIn((pending) => pending.filter((tripId) => !saved.includes(tripId)));
    void queryClient.invalidateQueries({ queryKey: JOURNAL_QUERY_KEY });
  }, [restoredIn, chapter, queryClient]);

  const tripOf = (tripId: string): JournalTripDto | undefined => trips.find((trip) => trip.tripId === tripId);
  const edit = (tripId: string, label: string, fn: (doc: JournalDocumentV2) => JournalDocumentV2) => {
    history.commit('pending');
    chapter(tripId)?.update(fn);
    history.commit(label);
  };

  const add = (tripId: string, afterPageId: string, layoutId?: string) => {
    const doc = chapter(tripId)?.doc;
    if (!doc || !canAddPage(doc)) return;
    const id = createClientId();
    edit(tripId, 'addPage', (current) => addPage(current, afterPageId, 'custom', layoutId, id));
    setArrived(`${tripId}:${id}`);
  };

  const restore = (tripId: string, dayKey: string) => {
    const trip = tripOf(tripId);
    if (!trip) return;
    let restoredId: string | undefined;
    edit(tripId, 'restoreDay', (current) => {
      const next = restoreDayPage(current, dayKey, trip.days ?? []);
      restoredId = next.pages.find((page) => page.kind === 'day' && page.dayId === dayKey && !current.pages.includes(page))?.id;
      return next;
    });
    if (!restoredId) return;
    setArrived(`${tripId}:${restoredId}`);
    setRestoredIn((pending) => [...pending, tripId]);
  };

  const remove = (tripId: string, pageId: string) => {
    const key = `${tripId}:${pageId}`;
    const at = sequence.findIndex((leaf) => leaf.key === key);
    const next = sequence[at + 1]?.tripId === tripId ? sequence[at + 1] : sequence[at - 1];
    edit(tripId, 'deletePage', (current) => deletePage(current, pageId));
    onPageRemoved(key, next?.key);
  };

  const duplicate = (tripId: string, pageId: string) => {
    const doc = chapter(tripId)?.doc;
    if (!doc || duplicatePage(doc, pageId) === doc) return;
    const id = createClientId();
    edit(tripId, 'duplicatePage', (current) => duplicatePage(current, pageId, id));
    setArrived(`${tripId}:${id}`);
  };

  const move = (tripId: string, pageId: string, direction: -1 | 1) => {
    edit(tripId, 'movePage', (current) => movePage(current, pageId, direction));
    setArrived(`${tripId}:${pageId}`);
  };

  const arrangeAgain = (tripId: string, pageId: string) => {
    const trip = tripOf(tripId);
    const page = chapter(tripId)?.doc.pages.find((candidate) => candidate.id === pageId);
    const layoutId = trip && page ? suggestedLayoutIds({ page, trip })[0] : undefined;
    if (layoutId) edit(tripId, 'arrangeAgain', (current) => arrangePageAgain(current, pageId, layoutId));
  };

  const setMode = (tripId: string, mode: FillMode) => edit(tripId, 'fillMode', (current) => setFillMode(current, mode));

  return { tripOf, add, restore, remove, duplicate, move, arrangeAgain, setMode };
}
