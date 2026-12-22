import { useRef } from 'react';
import type { JournalTripDto } from '@/lib/types';
import { BOOK_LEVEL_TRIP, isBookScope } from '../domain/bookScope';
import { applyLayout } from '../domain/catalog';
import type { JournalDocumentV2, JournalElement, JournalElementType, JournalPageDocV2, PhotoElement } from '../domain/chapterDocument';
import { addElementToPage, buildTrayElement, placeElementAt, trayItemStatus, trayOptionsFrom, type TrayAddOptions } from '../domain/trayItems';
import { place } from '../state/quickAdd';
import type { UseBookResult } from '../state/useBook';
import { withPlacedPhoto } from '../domain/placedPhoto';
import type { PhotoPickRequest } from './PhotoPickerDialog';
import { Tray, type TrayPageTab } from './Tray';
import type { TrayVariant } from './TrayFrame';
import type { ElementRef, TrayDragSource } from './useDragController';

export interface PageRef {
  tripId: string;
  pageId: string;
}

interface Options {
  book: Pick<UseBookResult, 'trips' | 'chapter' | 'history'>;
  design: boolean;
  variant: TrayVariant;
  selected: ElementRef | null;
  /** The page last pressed in design mode. */
  focus: PageRef | null;
  /** Pages on screen, left to right. */
  visible: readonly PageRef[];
  select(ref: ElementRef | null): void;
  pickPhoto(request: PhotoPickRequest): void;
  /** Counts up whenever the Layouts tab is asked for. */
  layoutsRequest: number;
  /** The selected element and its style writer, for the tray's element tab. */
  element?: JournalElement;
  elementRequest: number;
  setOption(field: string, id: string): void;
  fitPhoto(): void;
  /** The tabs the pages on screen add to the toolbox. */
  pageTabs?: readonly TrayPageTab[];
}

const PROBE_PAGE: JournalPageDocV2 = { id: '', kind: 'custom', arrangedBy: 'auto', elements: [] };

/** The page the tray works on: the selection's, else the one pressed last, else the day page on screen (the right one first). */
export function resolveTrayTarget(
  book: Pick<UseBookResult, 'trips' | 'chapter'>,
  selected: ElementRef | null,
  focus: PageRef | null,
  visible: readonly PageRef[]
): PageRef | null {
  const usable = (ref: PageRef | null): ref is PageRef => {
    if (!ref) return false;
    const editable = isBookScope(ref.tripId) || !!book.trips.find((t) => t.tripId === ref.tripId)?.activeChapter?.canEdit;
    return editable && !!book.chapter(ref.tripId)?.doc.pages.some((p) => p.id === ref.pageId);
  };
  if (usable(selected)) return selected;
  const onScreen = visible.filter(usable);
  if (focus && onScreen.some((v) => v.pageId === focus.pageId)) return focus;
  const isDay = (ref: PageRef) => book.chapter(ref.tripId)?.doc.pages.find((p) => p.id === ref.pageId)?.kind === 'day';
  return [...onScreen].reverse().find(isDay) ?? onScreen[onScreen.length - 1] ?? null;
}

/** Adding to the book from the tray: by tap, by drag (through the drag controller) and by layout. Every add is one history step. */
export function useTraySession({ book, design, variant, selected, focus, visible, select, pickPhoto, layoutsRequest, element, elementRequest, setOption, fitPhoto, pageTabs }: Options) {
  const { chapter, history, trips } = book;
  const target = design ? resolveTrayTarget(book, selected, focus, visible) : null;

  const tripFor = (tripId: string): JournalTripDto | undefined => (isBookScope(tripId) ? BOOK_LEVEL_TRIP : trips.find((t) => t.tripId === tripId));

  const contextOf = (tripId: string, pageId: string | null) => {
    const doc = chapter(tripId)?.getDoc();
    const trip: JournalTripDto | undefined = tripFor(tripId);
    const page = doc?.pages.find((p) => p.id === pageId);
    return doc && trip && page ? { doc, trip, page } : null;
  };

  const commitAdd = (ref: PageRef, element: JournalElement) => {
    history.commit('pending');
    chapter(ref.tripId)?.update((doc: JournalDocumentV2) => addElementToPage(doc, ref.pageId, element));
    history.commit('add');
    select({ ...ref, elementId: element.id });
  };

  const photoRequest = (ref: PageRef, page: JournalPageDocV2, element: PhotoElement, onPick: PhotoPickRequest['onPick']): PhotoPickRequest => ({
    tripId: ref.tripId,
    dayId: page.dayId,
    dayNumber: page.dayNumber,
    into: { element, presets: element.slotId === undefined },
    onPick,
  });

  const choosePhoto = (ref: PageRef, page: JournalPageDocV2, element: JournalElement) => {
    const frame = element as PhotoElement;
    pickPhoto(photoRequest(ref, page, frame, (attachmentId, placed) => commitAdd(ref, withPlacedPhoto(frame, attachmentId, placed ?? { box: frame }))));
  };

  const addByTap = (type: JournalElementType, opts?: TrayAddOptions) => {
    if (!target) return;
    const ctx = contextOf(target.tripId, target.pageId);
    if (!ctx || trayItemStatus(type, opts, ctx).disabled) return;
    if (type === 'photo') {
      choosePhoto(target, ctx.page, place(ctx.page, buildTrayElement('photo', { attachmentId: '' }, ctx), 'photo'));
      return;
    }
    commitAdd(target, place(ctx.page, buildTrayElement(type, opts, ctx), type));
  };

  const applyLayoutToPage = (layoutId: string) => {
    if (!target) return;
    history.commit('pending');
    chapter(target.tripId)?.update((doc: JournalDocumentV2) => ({
      ...doc,
      pages: doc.pages.map((p) => (p.id === target.pageId ? applyLayout(p, layoutId) : p)),
    }));
    history.commit('layout');
  };

  const dragSource: TrayDragSource = {
    probe: (type, value, tripId) => {
      const doc = chapter(tripId)?.getDoc();
      const trip = tripFor(tripId);
      if (!doc || !trip) return null;
      return buildTrayElement(type as JournalElementType, trayOptionsFrom(type, value), { doc, trip, page: PROBE_PAGE });
    },
    onDrop: ({ tripId, type, value, toPageId, box }) => {
      const ctx = contextOf(tripId, toPageId);
      const opts = trayOptionsFrom(type, value);
      if (!ctx || trayItemStatus(type as JournalElementType, opts, ctx).disabled) return;
      const ref = { tripId, pageId: toPageId };
      if (type === 'photo') {
        choosePhoto(ref, ctx.page, placeElementAt(buildTrayElement('photo', { attachmentId: '' }, ctx), box));
        return;
      }
      commitAdd(ref, placeElementAt(buildTrayElement(type as JournalElementType, opts, ctx), box));
    },
  };

  const ctx = target ? contextOf(target.tripId, target.pageId) : null;
  // A leaf without a page (cover, contents, padding) keeps the tray in place, so a carried card and the book's size survive a turn onto it.
  const lastCtx = useRef<typeof ctx>(null);
  if (!design) lastCtx.current = null;
  else if (ctx) lastCtx.current = ctx;
  const shown = ctx ?? lastCtx.current;
  return {
    dragSource,
    node: design && shown ? <Tray page={shown.page} chapter={shown.doc} trip={shown.trip} variant={variant} idle={!ctx} layoutsRequest={layoutsRequest} element={element} elementRequest={elementRequest} onOption={setOption} onFit={fitPhoto} pageTabs={pageTabs} onAdd={addByTap} onApplyLayout={applyLayoutToPage} /> : null,
  };
}
