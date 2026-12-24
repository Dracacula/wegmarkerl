import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { JournalTripDto } from '@/lib/types';
import { DESIGN } from '../config/design';
import { withChoice } from '../config/itemOptions';
import { isBookScope } from '../domain/bookScope';
import { type JournalDocumentV2, type JournalElement, type JournalPageDocV2 } from '../domain/chapterDocument';
import { keyAction } from '../domain/gestures';
import { bringForward, sendBackward } from '../domain/geometry';
import { isSingleUseElement } from '../domain/pageOps';
import { withPlacedPhoto } from '../domain/placedPhoto';
import { commitElement, commitPageElements, reparent } from '../domain/reparent';
import type { UseBookResult } from '../state/useBook';
import { DesignLayer } from './DesignLayer';
import type { GuideStore } from './guideStore';
import type { ItemActions } from './ItemTag';
import { MoveToPageDialog } from './MoveToPageDialog';
import type { PhotoPickRequest } from './PhotoPickerDialog';
import type { DropResult, ElementRef } from './useDragController';
import type { PhotoFitRequest } from './usePhotoPicker';
import type { PageRef } from './useTraySession';
import { ARROW_DELTA } from '../domain/arrows';
import { useCoalescedCommit } from './useCoalescedCommit';
import { applyDrop, duplicateOf, fitRequest, moveTargets, nudged } from './elementEdits';
import { findElement } from './dragSession';

interface Options {
  book: Pick<UseBookResult, 'chapter' | 'history' | 'sequence' | 'trips'>;
  design: boolean;
  visible: readonly PageRef[];
  guides: GuideStore;
  pickPhoto(request: PhotoPickRequest): void;
  openFit(request: PhotoFitRequest): void;
}

export function useElementSession({ book, design, visible, guides, pickPhoto, openFit }: Options) {
  const { chapter, history, sequence } = book;
  const [selected, select] = useState<ElementRef | null>(null);
  const [moveOpen, setMoveOpen] = useState(false);
  const nudge = useCoalescedCommit(history, 'nudge', DESIGN.nudgeCommitMs);
  const getDoc = useCallback((tripId: string) => chapter(tripId)?.doc, [chapter]);
  const update = useCallback(
    (tripId: string, fn: (doc: JournalDocumentV2) => JournalDocumentV2) => chapter(tripId)?.update(fn),
    [chapter]
  );

  const element: JournalElement | undefined = selected
    ? findElement(getDoc(selected.tripId), selected)
    : undefined;
  const onScreen = selected !== null && visible.some((ref) => ref.tripId === selected.tripId && ref.pageId === selected.pageId);
  const lost = selected !== null && (!element || !onScreen);
  useEffect(() => {
    if (lost) select(null);
  }, [lost]);

  const edit = (label: string, fn: (doc: JournalDocumentV2, ref: ElementRef) => JournalDocumentV2, ref = selected) => {
    if (!ref) return;
    history.commit('pending');
    update(ref.tripId, (doc) => fn(doc, ref));
    history.commit(label);
  };
  const pageOf = (doc: JournalDocumentV2, ref: ElementRef) => doc.pages.find((p) => p.id === ref.pageId);
  const writeElement = (ref: ElementRef, label: string, change: (current: JournalElement) => JournalElement | undefined) =>
    edit(
      label,
      (doc) => {
        const current = findElement(doc, ref);
        const next = current && change(current);
        return next ? commitElement(doc, ref.pageId, next) : doc;
      },
      ref
    );

  const actions: ItemActions = {
    forward: () => edit('forward', (doc, ref) => commitPageElements(doc, ref.pageId, bringForward(pageOf(doc, ref)?.elements ?? [], ref.elementId))),
    backward: () => edit('backward', (doc, ref) => commitPageElements(doc, ref.pageId, sendBackward(pageOf(doc, ref)?.elements ?? [], ref.elementId))),
    duplicate: element && isSingleUseElement(element.type) ? undefined : () => {
      if (!selected || !element) return;
      const page = getDoc(selected.tripId) && pageOf(getDoc(selected.tripId)!, selected);
      const copy = page && duplicateOf(element, page);
      if (!copy) return;
      edit('duplicate', (doc, ref) => commitPageElements(doc, ref.pageId, [...(pageOf(doc, ref)?.elements ?? []), copy]));
      select({ ...selected, elementId: copy.id });
    },
    moveToPage: isBookScope(selected?.tripId) ? undefined : () => setMoveOpen(true),
    replacePhoto: () => {
      if (!selected || element?.type !== 'photo') return;
      const ref = selected;
      const page = getDoc(ref.tripId) && pageOf(getDoc(ref.tripId)!, ref);
      pickPhoto({
        tripId: ref.tripId,
        dayId: page?.dayId,
        dayNumber: page?.dayNumber,
        into: { element, presets: false },
        onPick: (attachmentId, placed) =>
          writeElement(ref, 'replace', (current) => (current.type === 'photo' ? withPlacedPhoto(current, attachmentId, placed ?? {}) : undefined)),
      });
    },
    setOption: (field, id) => {
      if (selected) writeElement(selected, 'style', (current) => withChoice(current, field, id));
    },
    remove: () => {
      if (!selected) return;
      edit('delete', (doc, ref) => commitPageElements(doc, ref.pageId, (pageOf(doc, ref)?.elements ?? []).filter((e) => e.id !== ref.elementId)));
      select(null);
    },
  };

  const fitPhoto = (photoId?: string) => {
    if (!selected || !element) return;
    const ref = selected;
    const trip = () => book.trips.find((candidate) => candidate.tripId === ref.tripId);
    const request = fitRequest(element, trip, photoId, (change) => writeElement(ref, 'fit', change));
    if (request) openFit(request);
  };

  const moveTo = (toPageId: string) => {
    setMoveOpen(false);
    if (!selected || !element) return;
    const box = { x: element.x, y: element.y, w: element.w, h: element.h };
    edit('move', (doc, ref) => reparent(doc, ref.elementId, ref.pageId, toPageId, box));
    select({ ...selected, pageId: toPageId });
  };

  const drop = (result: DropResult) => {
    history.commit('pending');
    applyDrop(result, getDoc, update);
    history.commit('move');
  };

  const reset = useCallback(() => {
    select(null);
    setMoveOpen(false);
  }, []);

  const handleKey = (event: KeyboardEvent): boolean => {
    if (!selected) return false;
    if (event.key === 'Escape') {
      select(null);
      return true;
    }
    if (!element || !onScreen) return false;
    if (event.key === 'Delete' || event.key === 'Backspace') {
      actions.remove();
      return true;
    }
    const delta = ARROW_DELTA[event.key];
    if (keyAction(event.key, true) !== 'nudge' || !delta) return false;
    nudge.touch();
    update(selected.tripId, (doc) => nudged(doc, selected, delta));
    return true;
  };

  const overlayFor = (page: JournalPageDocV2 | null, tripId: string): ReactNode =>
    design && page ? (
      <DesignLayer
        pageId={page.id}
        selected={selected && selected.tripId === tripId && selected.pageId === page.id ? element : undefined}
        actions={actions}
        guides={guides}
      />
    ) : null;

  const moveDialog = (tripById: ReadonlyMap<string, JournalTripDto>): ReactNode => {
    const trip = selected ? tripById.get(selected.tripId) : undefined;
    const pages = selected ? (getDoc(selected.tripId)?.pages ?? []) : [];
    const targets = moveTargets(pages, sequence, selected?.tripId);
    return (
      <MoveToPageDialog
        open={moveOpen && !!element}
        trip={trip}
        targets={targets}
        currentPageId={selected?.pageId ?? null}
        onChoose={moveTo}
        onClose={() => setMoveOpen(false)}
      />
    );
  };

  return { selected, select, element, getDoc, update, actions, fitPhoto, drop, handleKey, reset, overlayFor, moveDialog };
}
