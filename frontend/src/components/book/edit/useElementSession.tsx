import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { JournalTripDto } from '@/lib/types';
import { DESIGN } from '../config/design';
import { withChoice } from '../config/itemOptions';
import { FIT_TILE_ATTR } from '../config/photoFit';
import { CHAPTER_LIMITS } from '../config/stage';
import { isBookScope } from '../domain/bookScope';
import type { BookLeaf } from '../domain/bookSequence';
import {
  createClientId,
  getMaxZIndex,
  type JournalDocumentV2,
  type JournalElement,
  type JournalPageDocV2,
} from '../domain/chapterDocument';
import { moveElementAcross } from '../domain/crossDocument';
import { galleryPhotos } from '../domain/galleryPhotos';
import { keyAction } from '../domain/gestures';
import { applyDrag, bringForward, clampMove, sendBackward } from '../domain/geometry';
import { isSingleUseElement } from '../domain/pageOps';
import { photoImage } from '../domain/photoImage';
import { withGalleryFits, withPlacedPhoto } from '../domain/placedPhoto';
import { commitElement, commitPageElements, reparent, resolveDrop } from '../domain/reparent';
import type { UseBookResult } from '../state/useBook';
import { DesignLayer } from './DesignLayer';
import type { GuideStore } from './guideStore';
import type { ItemActions } from './ItemTag';
import { MoveToPageDialog, type MoveTarget } from './MoveToPageDialog';
import type { PhotoPickRequest } from './PhotoPickerDialog';
import type { DropResult, ElementRef } from './useDragController';
import type { PhotoFitRequest } from './usePhotoPicker';
import type { PageRef } from './useTraySession';

interface Options {
  book: Pick<UseBookResult, 'chapter' | 'history' | 'sequence' | 'trips'>;
  design: boolean;
  visible: readonly PageRef[];
  guides: GuideStore;
  pickPhoto(request: PhotoPickRequest): void;
  openFit(request: PhotoFitRequest): void;
}

const ARROW_DELTA: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

function tileRatioOf(elementId: string, photoId: string): number | undefined {
  const tile = document.querySelector<HTMLElement>(`[data-element-id="${CSS.escape(elementId)}"] [${FIT_TILE_ATTR}="${CSS.escape(photoId)}"]`);
  return tile?.offsetWidth && tile.offsetHeight ? tile.offsetWidth / tile.offsetHeight : undefined;
}

export function useElementSession({ book, design, visible, guides, pickPhoto, openFit }: Options) {
  const { chapter, history, sequence } = book;
  const [selected, select] = useState<ElementRef | null>(null);
  const [moveOpen, setMoveOpen] = useState(false);
  const nudgeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const getDoc = useCallback((tripId: string) => chapter(tripId)?.doc, [chapter]);
  const update = useCallback(
    (tripId: string, fn: (doc: JournalDocumentV2) => JournalDocumentV2) => chapter(tripId)?.update(fn),
    [chapter]
  );

  const element: JournalElement | undefined = selected
    ? getDoc(selected.tripId)?.pages.find((p) => p.id === selected.pageId)?.elements.find((e) => e.id === selected.elementId)
    : undefined;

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
        const current = pageOf(doc, ref)?.elements.find((e) => e.id === ref.elementId);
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
      if (!page || page.elements.length >= CHAPTER_LIMITS.elementsPerPage) return;
      const { slotId: _slot, ...free } = element;
      const copy = {
        ...free,
        id: createClientId(),
        ...clampMove({ x: element.x + DESIGN.duplicateOffsetPct, y: element.y + DESIGN.duplicateOffsetPct, w: element.w, h: element.h }),
        zIndex: getMaxZIndex(page) + 1,
      } as JournalElement;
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
    const write = (change: (current: JournalElement) => JournalElement) => writeElement(ref, 'fit', change);
    if (element.type === 'photo') {
      openFit({
        subject: { items: [{ id: element.attachmentId, src: photoImage(element.attachmentId, '', 'page').preview, label: element.caption ?? '', fit: element.fit }], index: 0, element },
        onDone: ({ fits, box }) => write((current) => (current.type === 'photo' && box ? withPlacedPhoto(current, current.attachmentId, { box, fit: fits[current.attachmentId] }) : current)),
      });
      return;
    }
    const trip = book.trips.find((candidate) => candidate.tripId === ref.tripId);
    if (element.type !== 'gallery' || !trip) return;
    const photos = galleryPhotos(trip, element);
    if (photos.length === 0) return;
    openFit({
      subject: {
        items: photos.map(({ id, label }) => ({ id, src: photoImage(id, '', 'page').preview, label, fit: element.fits?.[id], tileRatio: tileRatioOf(element.id, id) })),
        index: Math.max(0, photos.findIndex((photo) => photo.id === photoId)),
      },
      onDone: ({ fits }) => write((current) => (current.type === 'gallery' ? withGalleryFits(current, fits) : current)),
    });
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
    const carry = { elementId: result.elementId, fromPageId: result.fromPageId, originBox: result.originBox };
    const target = result.toPageId ? { pageId: result.toPageId, box: result.box } : null;
    const toTripId = result.toTripId ?? result.tripId;
    const from = getDoc(result.tripId);
    const to = getDoc(toTripId);
    const crossed = target && toTripId !== result.tripId && from && to ? moveElementAcross(from, carry.fromPageId, carry.elementId, to, target.pageId, target.box) : null;
    if (crossed) {
      update(result.tripId, () => crossed.from);
      update(toTripId, () => crossed.to);
    } else {
      update(result.tripId, (doc) => resolveDrop(doc, carry, toTripId === result.tripId ? target : null));
    }
    history.commit('move');
  };

  useEffect(
    () => () => {
      if (nudgeTimer.current) clearTimeout(nudgeTimer.current);
    },
    []
  );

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
    if (!element || !visible.some((ref) => ref.tripId === selected.tripId && ref.pageId === selected.pageId)) return false;
    if (event.key === 'Delete' || event.key === 'Backspace') {
      actions.remove();
      return true;
    }
    const delta = ARROW_DELTA[event.key];
    if (keyAction(event.key, true) !== 'nudge' || !delta) return false;
    if (!nudgeTimer.current) history.commit('pending');
    else clearTimeout(nudgeTimer.current);
    update(selected.tripId, (doc) =>
      commitPageElements(
        doc,
        selected.pageId,
        (pageOf(doc, selected)?.elements ?? []).map((e) => (e.id === selected.elementId ? applyDrag(e, delta[0] * DESIGN.nudgePct, delta[1] * DESIGN.nudgePct) : e))
      )
    );
    nudgeTimer.current = setTimeout(() => {
      nudgeTimer.current = null;
      history.commit('nudge');
    }, DESIGN.nudgeCommitMs);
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
    const numbers = new Map<string, number | null>(
      sequence.filter((l: BookLeaf) => l.tripId === selected?.tripId && l.pageIndex !== undefined).map((l) => [pages[l.pageIndex!]?.id ?? '', l.number])
    );
    const targets: MoveTarget[] = pages.map((page) => ({ page, number: numbers.get(page.id) ?? null }));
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
