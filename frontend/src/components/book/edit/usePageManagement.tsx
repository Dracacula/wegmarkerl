import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { JournalTripDto } from '@/lib/types';
import type { BookLeaf } from '../domain/bookSequence';
import { createClientId, type JournalDocumentV2, type JournalPageDocV2 } from '../domain/chapterDocument';
import { addPage, canAddPage, deletePage, removedDays, restoreDayPage, setFillMode } from '../domain/pageOps';
import type { FillMode } from '../domain/chapterTypes';
import type { UseBookResult } from '../state/useBook';
import { FillModeCard } from './FillModeCard';
import { PageAddButton, type AddPlacement, type RestorableDay } from './PageAddButtons';
import { DeletePageDialog, PageFlagMenu, PageMenu, type PageFlagData } from './PageFlagMenu';
import { pageFlagTitle, pageHeading } from './pageLabels';

interface Options {
  book: Pick<UseBookResult, 'chapter' | 'history' | 'sequence' | 'trips'>;
  design: boolean;
  /** The page on screen was deleted: show `nextKey` instead. */
  onPageRemoved(deletedKey: string, nextKey: string | undefined): void;
  /** Turn to a page that has just come into the book. */
  reveal(leafKey: string): void;
}

interface PageTarget extends PageFlagData {
  leaf: BookLeaf;
  doc: JournalDocumentV2;
}

const EDITABLE_KINDS: ReadonlySet<string> = new Set(['opener', 'day', 'custom']);

/** Page management in design mode: flags, the brass "+" buttons, delete and the fill mode card, all undoable. */
export function usePageManagement({ book, design, onPageRemoved, reveal }: Options) {
  const { t } = useTranslation();
  const { chapter, history, sequence, trips } = book;
  const [pendingDelete, setPendingDelete] = useState<{ tripId: string; pageId: string } | null>(null);
  const [fillTripId, setFillTripId] = useState<string | null>(null);
  const [arrived, setArrived] = useState<string | null>(null);
  const revealRef = useRef(reveal);
  revealRef.current = reveal;

  useEffect(() => {
    if (!arrived || !sequence.some((leaf) => leaf.key === arrived)) return;
    revealRef.current(arrived);
    setArrived(null);
  }, [arrived, sequence]);

  const tripOf = (tripId: string): JournalTripDto | undefined => trips.find((trip) => trip.tripId === tripId);
  const edit = (tripId: string, label: string, fn: (doc: JournalDocumentV2) => JournalDocumentV2) => {
    history.commit('pending');
    chapter(tripId)?.update(fn);
    history.commit(label);
  };

  const targetOf = (leaf: BookLeaf | undefined): PageTarget | null => {
    if (!design || !leaf?.tripId || leaf.pageIndex === undefined || !EDITABLE_KINDS.has(leaf.kind)) return null;
    const trip = tripOf(leaf.tripId);
    const live = chapter(leaf.tripId);
    const page = live?.doc.pages[leaf.pageIndex];
    if (!trip || !live || !page || trip.activeChapter?.canEdit !== true) return null;
    return { page, number: leaf.number, trip, fillMode: live.doc.fillMode, leaf, doc: live.doc };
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
    if (restoredId) setArrived(`${tripId}:${restoredId}`);
  };

  const remove = (tripId: string, pageId: string) => {
    setPendingDelete(null);
    const key = `${tripId}:${pageId}`;
    const at = sequence.findIndex((leaf) => leaf.key === key);
    const next = sequence[at + 1]?.tripId === tripId ? sequence[at + 1] : sequence[at - 1];
    edit(tripId, 'deletePage', (current) => deletePage(current, pageId));
    onPageRemoved(key, next?.key);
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
    return (
      <PageFlagMenu
        flag={target}
        onDelete={(pageId) => setPendingDelete({ tripId: target.trip.tripId, pageId })}
        onFillMode={() => setFillTripId(target.trip.tripId)}
      />
    );
  };

  /** The brass "+" that adds a page behind `leaf`; none at the page limit. */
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

  const pageMenu = (leaf: BookLeaf | undefined): ReactNode => {
    const target = targetOf(leaf);
    if (!target) return null;
    return (
      <PageMenu
        size="header"
        page={target.page}
        onDelete={(pageId) => setPendingDelete({ tripId: target.trip.tripId, pageId })}
        onFillMode={() => setFillTripId(target.trip.tripId)}
      />
    );
  };

  /** The one quiet note the book carries: this was the last page the chapter can hold. */
  const limitNote = (leaf: BookLeaf | undefined): ReactNode => {
    const target = targetOf(leaf);
    if (!target || canAddPage(target.doc) || target.doc.pages[target.doc.pages.length - 1]?.id !== target.page.id) return null;
    return (
      <p
        data-testid="page-limit-note"
        className="pointer-events-none absolute inset-x-6 m-0 text-center text-xs italic text-[var(--book-ink-3)]"
        style={{ bottom: 44 }}
      >
        {t('book.pages.limitReached')}
      </p>
    );
  };

  const doomed = pendingDelete ? targetFor(pendingDelete.tripId, pendingDelete.pageId) : null;
  function targetFor(tripId: string, pageId: string): PageFlagData | null {
    const trip = tripOf(tripId);
    const live = chapter(tripId);
    const page = live?.doc.pages.find((candidate) => candidate.id === pageId);
    const leaf = sequence.find((candidate) => candidate.key === `${tripId}:${pageId}`);
    return trip && live && page ? { page, number: leaf?.number ?? null, trip, fillMode: live.doc.fillMode } : null;
  }

  const fillTrip = fillTripId ? tripOf(fillTripId) : undefined;
  const fillDoc = fillTripId ? chapter(fillTripId)?.doc : undefined;
  const dialogs = (
    <>
      <DeletePageDialog flag={doomed} onConfirm={(pageId) => pendingDelete && remove(pendingDelete.tripId, pageId)} onClose={() => setPendingDelete(null)} />
      <FillModeCard
        open={design && fillTrip !== undefined && fillDoc !== undefined}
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

  return { flag, addButton, pageMenu, limitNote, dialogs, closeFill: () => setFillTripId(null) };
}
