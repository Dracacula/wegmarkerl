import { useCallback, useEffect, useMemo, useRef, useState, type HTMLAttributes, type ReactNode } from 'react';
import { DESIGN } from '../config/design';
import { CHAPTER_LIMITS } from '../config/stage';
import type { BookLeaf } from '../domain/bookSequence';
import {
  createClientId,
  getMaxZIndex,
  type JournalDocumentV2,
  type JournalElement,
  type JournalPageDocV2,
} from '../domain/chapterDocument';
import { applyDrag, bringForward, clampMove, sendBackward } from '../domain/geometry';
import { withChoice } from '../config/itemOptions';
import { keyAction } from '../domain/gestures';
import { isBookScope } from '../domain/bookScope';
import { isSingleUseElement } from '../domain/pageOps';
import { moveElementAcross } from '../domain/crossDocument';
import { commitElement, commitPageElements, reparent, resolveDrop } from '../domain/reparent';
import type { JournalMarker } from '../domain/bookMarkers';
import type { BookEdits } from './useBookEdits';
import { useRibbonSession, type RibbonTarget } from './useRibbonSession';
import { useMarkerSession } from './useMarkerSession';
import type { UseBookResult } from '../state/useBook';
import { DesignLayer } from './DesignLayer';
import { FIT_TILE_ATTR } from '../config/photoFit';
import { galleryPhotos } from '../domain/galleryPhotos';
import { photoImage } from '../domain/photoImage';
import { withGalleryFits, withPlacedPhoto } from '../domain/placedPhoto';
import type { PhotoPickRequest } from './PhotoPickerDialog';
import type { PhotoFitRequest } from './usePhotoPicker';
import type { TrayVariant } from './TrayFrame';
import type { TrayPageTab } from './Tray';
import { useTraySession, type PageRef } from './useTraySession';
import { GuideStore } from './guideStore';
import type { ItemActions } from './ItemTag';
import { MoveToPageDialog, type MoveTarget } from './MoveToPageDialog';
import { useDragController, type DropResult, type ElementRef } from './useDragController';
import type { JournalTripDto } from '@/lib/types';

interface Options {
  book: Pick<UseBookResult, 'chapter' | 'history' | 'sequence' | 'trips'>;
  /** The book's markers, the edits that change them, and the leaves on screen they are added to. */
  markers: { list: readonly JournalMarker[]; edits: BookEdits; view: { left?: BookLeaf; right?: BookLeaf }; pageIdOf(leaf: BookLeaf): string | undefined; settle(marker: JournalMarker, dir?: 1 | -1): JournalMarker };
  onHoldEdge(dir: 'next' | 'prev'): void;
  /** Pages on screen, left to right: the tray works on one of them. */
  visible: readonly PageRef[];
  trayVariant: TrayVariant;
  pickPhoto(request: PhotoPickRequest): void;
  openFit(request: PhotoFitRequest): void;
  /** The tabs the pages on screen add to the toolbox. */
  pageTabs?: readonly TrayPageTab[];
  ribbon: RibbonTarget;
}

const DESIGN_PAGE = '[data-testid="book-page"][data-mode="design"]';

const ARROW_DELTA: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

type PointerHandlers = Pick<
  HTMLAttributes<HTMLElement>,
  'onPointerDown' | 'onPointerMove' | 'onPointerUp' | 'onPointerCancel' | 'onLostPointerCapture'
>;

/** The tile's shape as the page draws it, so no layout has to be described twice. */
function tileRatioOf(elementId: string, photoId: string): number | undefined {
  const tile = document.querySelector<HTMLElement>(`[data-element-id="${CSS.escape(elementId)}"] [${FIT_TILE_ATTR}="${CSS.escape(photoId)}"]`);
  return tile?.offsetWidth && tile.offsetHeight ? tile.offsetWidth / tile.offsetHeight : undefined;
}

/** Design mode for the book: selection, the tag's actions, keyboard nudges and the drag controller, kept out of `JournalBook`. */
export function useDesignSession({ book, markers, onHoldEdge, visible, trayVariant, pickPhoto, openFit, pageTabs, ribbon }: Options) {
  const { chapter, history, sequence } = book;
  const [design, setDesign] = useState(false);
  const [selected, setSelected] = useState<ElementRef | null>(null);
  const [moveOpen, setMoveOpen] = useState(false);
  const [focus, setFocus] = useState<PageRef | null>(null);
  const [layoutsRequest, setLayoutsRequest] = useState(0);
  const [elementRequest, setElementRequest] = useState(0);
  const guides = useMemo(() => new GuideStore(), []);
  const nudgeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const getDoc = useCallback((tripId: string) => chapter(tripId)?.doc, [chapter]);
  const update = useCallback(
    (tripId: string, fn: (doc: JournalDocumentV2) => JournalDocumentV2) => chapter(tripId)?.update(fn),
    [chapter]
  );

  const element: JournalElement | undefined = selected
    ? getDoc(selected.tripId)?.pages.find((p) => p.id === selected.pageId)?.elements.find((e) => e.id === selected.elementId)
    : undefined;

  const edit = (label: string, fn: (doc: JournalDocumentV2, ref: ElementRef) => JournalDocumentV2) => {
    if (!selected) return;
    history.commit('pending');
    update(selected.tripId, (doc) => fn(doc, selected));
    history.commit(label);
  };
  const pageOf = (doc: JournalDocumentV2, ref: ElementRef) => doc.pages.find((p) => p.id === ref.pageId);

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
      setSelected({ ...selected, elementId: copy.id });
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
        onPick: (attachmentId, placed) => {
          history.commit('pending');
          update(ref.tripId, (doc) => {
            const current = pageOf(doc, ref)?.elements.find((e) => e.id === ref.elementId);
            return current?.type === 'photo' ? commitElement(doc, ref.pageId, withPlacedPhoto(current, attachmentId, placed ?? { box: current })) : doc;
          });
          history.commit('replace');
        },
      });
    },
    setOption: (field, id) =>
      edit('style', (doc, ref) => {
        const current = pageOf(doc, ref)?.elements.find((e) => e.id === ref.elementId);
        return current ? commitElement(doc, ref.pageId, withChoice(current, field, id)) : doc;
      }),
    remove: () => {
      if (!selected) return;
      edit('delete', (doc, ref) => commitPageElements(doc, ref.pageId, (pageOf(doc, ref)?.elements ?? []).filter((e) => e.id !== ref.elementId)));
      setSelected(null);
    },
  };

  /** Reopens the fit step for the selected photo, or for one photo of the selected gallery. */
  const fitPhoto = (photoId?: string) => {
    if (!selected || !element) return;
    const ref = selected;
    const write = (change: (current: JournalElement) => JournalElement) => {
      history.commit('pending');
      update(ref.tripId, (doc) => {
        const current = pageOf(doc, ref)?.elements.find((e) => e.id === ref.elementId);
        return current ? commitElement(doc, ref.pageId, change(current)) : doc;
      });
      history.commit('fit');
    };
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
    setSelected({ ...selected, pageId: toPageId });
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
      // A target the element cannot reach, or a full page, sends it back to where it was.
      update(result.tripId, (doc) => resolveDrop(doc, carry, toTripId === result.tripId ? target : null));
    }
    history.commit('move');
  };

  const releaseElement = useCallback(() => setSelected(null), []);
  const markerSession = useMarkerSession({ design, list: markers.list, edits: markers.edits, history, view: markers.view, sequence, pageIdOf: markers.pageIdOf, settle: markers.settle, onSelected: releaseElement });
  const ribbonSession = useRibbonSession({
    ...ribbon,
    design,
    blocked: !ribbon.shown || selected !== null || markerSession.markerId !== null,
    onSelected: () => {
      setSelected(null);
      markerSession.reset();
    },
  });
  const allTabs = [...ribbonSession.tabs, ...markerSession.tabs, ...(pageTabs ?? [])];

  const tray = useTraySession({ book, design, variant: trayVariant, selected, focus, visible, select: setSelected, pickPhoto, layoutsRequest, element, elementRequest, setOption: actions.setOption, fitPhoto: () => fitPhoto(), pageTabs: allTabs });

  /** Pressing an element on the page also opens its tab in the tray. */
  const selectOnPage = (ref: ElementRef | null) => {
    setSelected(ref);
    if (ref) markerSession.reset();
    if (ref) setElementRequest((count) => count + 1);
  };

  /** The tray works on that page and shows its layouts. */
  const showLayouts = (ref: PageRef) => {
    setSelected(null);
    setFocus(ref);
    setLayoutsRequest((count) => count + 1);
  };

  const drag = useDragController({
    enabled: design,
    selected,
    select: selectOnPage,
    getDoc,
    update,
    commit: history.commit,
    onCommit: drop,
    onHoldEdge,
    guides,
    tray: tray.dragSource,
  });

  const setMode = (on: boolean) => {
    drag.cancel();
    markerSession.reset();
    setDesign(on);
    setSelected(null);
    setMoveOpen(false);
  };

  useEffect(
    () => () => {
      if (nudgeTimer.current) clearTimeout(nudgeTimer.current);
    },
    []
  );

  /** Returns true when the key was used for design work, so the book does not turn the page on it. */
  const handleKey = (event: KeyboardEvent): boolean => {
    if (!design) return false;
    if (event.key === 'Escape' && drag.cancel()) return true;
    if (markerSession.handleKey(event)) return true;
    if (ribbonSession.handleKey(event)) return true;
    if (!selected) return false;
    if (event.key === 'Escape') {
      setSelected(null);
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

  /** Design handlers run first; the turn gesture then sees the same event. */
  const pointerHandlers = (turn: PointerHandlers): PointerHandlers => ({
    onPointerDown: (e) => {
      const page = e.target instanceof Element ? e.target.closest<HTMLElement>(DESIGN_PAGE) : null;
      if (page?.dataset.pageId) setFocus((cur) => (cur?.pageId === page.dataset.pageId ? cur : { tripId: page.dataset.tripId ?? '', pageId: page.dataset.pageId! }));
      drag.onPointerDown(e);
      markerSession.drag.onPointerDown(e);
      turn.onPointerDown?.(e);
    },
    onPointerMove: (e) => {
      drag.onPointerMove(e);
      markerSession.drag.onPointerMove(e);
      turn.onPointerMove?.(e);
    },
    onPointerUp: (e) => {
      drag.onPointerUp(e);
      markerSession.drag.onPointerUp(e);
      turn.onPointerUp?.(e);
    },
    onPointerCancel: (e) => {
      drag.onPointerCancel(e);
      markerSession.drag.onPointerCancel(e);
      turn.onPointerCancel?.(e);
    },
    onLostPointerCapture: (e) => {
      drag.onLostPointerCapture(e);
      markerSession.drag.onLostPointerCapture(e);
      turn.onLostPointerCapture?.(e);
    },
  });

  return { design, setMode, showLayouts, selectedId: selected?.elementId, markerId: markerSession.markerId, editing: markerSession.editing, ribbon: ribbonSession, element, fitPhoto, handleKey, overlayFor, moveDialog, pointerHandlers, tray: tray.node };
}
