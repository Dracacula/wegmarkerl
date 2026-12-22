import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { JournalTripDto } from '@/lib/types';
import { LIMIT_NOTE_BOTTOM } from '../config/shell';
import type { BookLeaf } from '../domain/bookSequence';
import { createClientId, type JournalDocumentV2, type JournalPageDocV2 } from '../domain/chapterDocument';
import type { FillMode } from '../domain/chapterTypes';
import { addPage, arrangePageAgain, canAddPage, canArrangeAgain, deletePage, duplicatePage, movePage, removedDays, restoreDayPage, setFillMode } from '../domain/pageOps';
import { suggestedLayoutIds } from '../domain/trayItems';
import { JOURNAL_QUERY_KEY } from '@/lib/atlasCache';
import type { UseBookResult } from '../state/useBook';
import { FillModeCard } from './FillModeCard';
import { PageAddButton, type AddPlacement, type RestorableDay } from './PageAddButtons';
import type { PageActions, PageFlagData, PageTools } from '../state/editingApi';
import { DeletePageDialog, PageFlagMenu } from './PageFlagMenu';
import { pageFlagTitle, pageHeading } from './pageLabels';
import type { PageRef } from './useTraySession';

interface Options {
  book: Pick<UseBookResult, 'chapter' | 'history' | 'sequence' | 'trips'>;
  design: boolean;
  onPageRemoved(deletedKey: string, nextKey: string | undefined): void;
  reveal(leafKey: string): void;
  showLayouts(page: PageRef): void;
}

interface PageTarget extends PageFlagData {
  leaf: BookLeaf;
  doc: JournalDocumentV2;
}

const EDITABLE_KINDS: ReadonlySet<string> = new Set(['opener', 'day', 'custom']);

export function usePageManagement({ book, design, onPageRemoved, reveal, showLayouts }: Options) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { chapter, history, sequence, trips } = book;
  const [pendingDelete, setPendingDelete] = useState<{ tripId: string; pageId: string } | null>(null);
  const [fillTripId, setFillTripId] = useState<string | null>(null);
  const fillReturnFocus = useRef<HTMLElement | null>(null);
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

  const canOf = (doc: JournalDocumentV2, page: JournalPageDocV2) => ({
    arrangeAgain: canArrangeAgain(doc, page),
    duplicate: page.kind !== 'opener' && canAddPage(doc),
    moveEarlier: movePage(doc, page.id, -1) !== doc,
    moveLater: movePage(doc, page.id, 1) !== doc,
  });

  const targetOf = (leaf: BookLeaf | undefined): PageTarget | null => {
    if (!design || !leaf?.tripId || leaf.pageIndex === undefined || !EDITABLE_KINDS.has(leaf.kind)) return null;
    const trip = tripOf(leaf.tripId);
    const live = chapter(leaf.tripId);
    const page = live?.doc.pages[leaf.pageIndex];
    if (!trip || !live || !page || trip.activeChapter?.canEdit !== true) return null;
    return { page, number: leaf.number, trip, fillMode: live.doc.fillMode, can: canOf(live.doc, page), leaf, doc: live.doc };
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
    setPendingDelete(null);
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

  const actionsFor = (tripId: string): PageActions => ({
    changeLayout: (pageId) => showLayouts({ tripId, pageId }),
    arrangeAgain: (pageId) => arrangeAgain(tripId, pageId),
    duplicate: (pageId) => duplicate(tripId, pageId),
    move: (pageId, direction) => move(tripId, pageId, direction),
    remove: (pageId) => setPendingDelete({ tripId, pageId }),
    fillMode: () => openFillMode(tripId),
  });

  const openFillMode = (tripId: string, returnFocusTo: HTMLElement | null = null) => {
    fillReturnFocus.current = returnFocusTo;
    setFillTripId(tripId);
  };

  const setMode = (tripId: string, mode: FillMode) => edit(tripId, 'fillMode', (current) => setFillMode(current, mode));

  const restorableFor = (target: PageTarget): RestorableDay[] => {
    const days = target.trip.days ?? [];
    return removedDays(target.doc, days).map((day) => {
      const placed = restoreDayPage(target.doc, day.dayId, days);
      const at = placed.pages.findIndex((page) => page.kind === 'day' && page.dayId === day.dayId);
      const before: JournalPageDocV2 | undefined = at > 0 ? placed.pages[at - 1] : undefined;
      return {
        dayId: day.dayId,
        label: pageHeading({ id: '', kind: 'day', dayId: day.dayId, dayNumber: day.dayNumber, arrangedBy: 'auto', elements: [] }, target.trip, t),
        after: before ? pageFlagTitle(before, t) : null,
      };
    });
  };

  const flag = (leaf: BookLeaf | undefined): ReactNode => {
    const target = targetOf(leaf);
    if (!target) return null;
    return <PageFlagMenu flag={target} actions={actionsFor(target.trip.tripId)} />;
  };

  const addButton = (leaf: BookLeaf | undefined, placement: AddPlacement): ReactNode => {
    const target = targetOf(leaf);
    if (!target || !canAddPage(target.doc)) return null;
    return (
      <PageAddButton
        placement={placement}
        after={{ id: target.page.id, number: target.number }}
        restorable={restorableFor(target)}
        onAdd={(afterPageId, layoutId) => add(target.trip.tripId, afterPageId, layoutId)}
        onRestore={(dayKey) => restore(target.trip.tripId, dayKey)}
      />
    );
  };

  const pageTools = (leaf: BookLeaf | undefined): PageTools | null => {
    const target = targetOf(leaf);
    if (!target) return null;
    return { flag: target, actions: actionsFor(target.trip.tripId), add: addButton(leaf, 'sheet') };
  };

  const limitNote = (leaf: BookLeaf | undefined): ReactNode => {
    const target = targetOf(leaf);
    if (!target || canAddPage(target.doc) || target.doc.pages[target.doc.pages.length - 1]?.id !== target.page.id) return null;
    return (
      <p
        data-testid="page-limit-note"
        className="pointer-events-none absolute inset-x-6 m-0 text-center text-xs italic text-[var(--book-ink-3)]"
        style={{ bottom: LIMIT_NOTE_BOTTOM }}
      >
        {t('book.pages.limitReached')}
      </p>
    );
  };

  const doomed = pendingDelete ? targetFor(pendingDelete.tripId, pendingDelete.pageId) : null;
  function targetFor(tripId: string, pageId: string): Pick<PageFlagData, 'page' | 'number' | 'trip'> | null {
    const trip = tripOf(tripId);
    const page = chapter(tripId)?.doc.pages.find((candidate) => candidate.id === pageId);
    const leaf = sequence.find((candidate) => candidate.key === `${tripId}:${pageId}`);
    return trip && page ? { page, number: leaf?.number ?? null, trip } : null;
  }

  const fillTrip = fillTripId ? tripOf(fillTripId) : undefined;
  const fillDoc = fillTripId ? chapter(fillTripId)?.doc : undefined;
  const dialogs = (
    <>
      <DeletePageDialog target={doomed} onConfirm={(pageId) => pendingDelete && remove(pendingDelete.tripId, pageId)} onClose={() => setPendingDelete(null)} />
      <FillModeCard
        open={fillTrip !== undefined && fillDoc !== undefined}
        returnFocusTo={fillReturnFocus}
        chapterTitle={fillTrip?.title ?? ''}
        mode={fillDoc?.fillMode ?? 'autopilot'}
        counts={{
          auto: fillDoc?.pages.filter((page) => page.arrangedBy === 'auto').length ?? 0,
          user: fillDoc?.pages.filter((page) => page.arrangedBy === 'user').length ?? 0,
        }}
        onSelect={(mode) => fillTripId && setMode(fillTripId, mode)}
        onClose={() => setFillTripId(null)}
      />
    </>
  );

  return { flag, addButton, pageTools, limitNote, dialogs, openFillMode };
}
