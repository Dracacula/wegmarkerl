import { useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { LIMIT_NOTE_BOTTOM } from '../config/shell';
import type { BookLeaf } from '../domain/bookSequence';
import type { JournalDocumentV2, JournalPageDocV2 } from '../domain/chapterDocument';
import { canAddPage, canArrangeAgain, movePage } from '../domain/pageOps';
import type { UseBookResult } from '../state/useBook';
import { FillModeCard } from './FillModeCard';
import { PageAddButton, type AddPlacement } from './PageAddButtons';
import type { PageActions, PageFlagData, PageTools } from '../state/editingApi';
import { DeletePageDialog, PageFlagMenu } from './PageFlagMenu';
import { restorableDays } from './pageLabels';
import { usePageOps } from './usePageOps';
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

function PageLimitNote() {
  const { t } = useTranslation();
  return (
    <p
      data-testid="page-limit-note"
      className="pointer-events-none absolute inset-x-6 m-0 text-center text-xs italic text-[var(--book-ink-3)]"
      style={{ bottom: LIMIT_NOTE_BOTTOM }}
    >
      {t('book.pages.limitReached')}
    </p>
  );
}

export function usePageManagement({ book, design, onPageRemoved, reveal, showLayouts }: Options) {
  const { t } = useTranslation();
  const { chapter, sequence } = book;
  const [pendingDelete, setPendingDelete] = useState<{ tripId: string; pageId: string } | null>(null);
  const [fillTripId, setFillTripId] = useState<string | null>(null);
  const fillReturnFocus = useRef<HTMLElement | null>(null);
  const ops = usePageOps({ book, onPageRemoved, reveal });

  const remove = (tripId: string, pageId: string) => {
    setPendingDelete(null);
    ops.remove(tripId, pageId);
  };

  const canOf = (doc: JournalDocumentV2, page: JournalPageDocV2) => ({
    arrangeAgain: canArrangeAgain(doc, page),
    duplicate: page.kind !== 'opener' && canAddPage(doc),
    moveEarlier: movePage(doc, page.id, -1) !== doc,
    moveLater: movePage(doc, page.id, 1) !== doc,
  });

  const targetOf = (leaf: BookLeaf | undefined): PageTarget | null => {
    if (!design || !leaf?.tripId || leaf.pageIndex === undefined || !EDITABLE_KINDS.has(leaf.kind)) return null;
    const trip = ops.tripOf(leaf.tripId);
    const live = chapter(leaf.tripId);
    const page = live?.doc.pages[leaf.pageIndex];
    if (!trip || !live || !page || trip.activeChapter?.canEdit !== true) return null;
    return { page, number: leaf.number, trip, fillMode: live.doc.fillMode, can: canOf(live.doc, page), leaf, doc: live.doc };
  };

  const actionsFor = (tripId: string): PageActions => ({
    changeLayout: (pageId) => showLayouts({ tripId, pageId }),
    arrangeAgain: (pageId) => ops.arrangeAgain(tripId, pageId),
    duplicate: (pageId) => ops.duplicate(tripId, pageId),
    move: (pageId, direction) => ops.move(tripId, pageId, direction),
    remove: (pageId) => setPendingDelete({ tripId, pageId }),
    fillMode: () => openFillMode(tripId),
  });

  const openFillMode = (tripId: string, returnFocusTo: HTMLElement | null = null) => {
    fillReturnFocus.current = returnFocusTo;
    setFillTripId(tripId);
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
        restorable={restorableDays(target.doc, target.trip, t)}
        onAdd={(afterPageId, layoutId) => ops.add(target.trip.tripId, afterPageId, layoutId)}
        onRestore={(dayKey) => ops.restore(target.trip.tripId, dayKey)}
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
    return <PageLimitNote />;
  };

  const doomed = pendingDelete ? targetFor(pendingDelete.tripId, pendingDelete.pageId) : null;
  function targetFor(tripId: string, pageId: string): Pick<PageFlagData, 'page' | 'number' | 'trip'> | null {
    const trip = ops.tripOf(tripId);
    const page = chapter(tripId)?.doc.pages.find((candidate) => candidate.id === pageId);
    const leaf = sequence.find((candidate) => candidate.key === `${tripId}:${pageId}`);
    return trip && page ? { page, number: leaf?.number ?? null, trip } : null;
  }

  const fillTrip = fillTripId ? ops.tripOf(fillTripId) : undefined;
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
        onSelect={(mode) => fillTripId && ops.setMode(fillTripId, mode)}
        onClose={() => setFillTripId(null)}
      />
    </>
  );

  return { flag, addButton, pageTools, limitNote, dialogs, openFillMode };
}
