import { useCallback, useMemo, useState, type HTMLAttributes } from 'react';
import type { BookLeaf } from '../domain/bookSequence';
import type { JournalMarker } from '../domain/bookMarkers';
import type { BookEdits } from '../state/editingApi';
import { useRibbonSession, type RibbonTarget } from './useRibbonSession';
import { useMarkerSession } from './useMarkerSession';
import { useElementSession } from './useElementSession';
import type { UseBookResult } from '../state/useBook';
import type { PhotoPickRequest } from './PhotoPickerDialog';
import type { PhotoFitRequest } from './usePhotoPicker';
import type { TrayVariant } from './TrayFrame';
import type { TrayPageTab } from './Tray';
import { useTraySession, type PageRef } from './useTraySession';
import { GuideStore } from './guideStore';
import { useDragController, type ElementRef } from './useDragController';
import { DESIGN_PAGE } from '../selectors';

interface Options {
  book: Pick<UseBookResult, 'chapter' | 'history' | 'sequence' | 'trips'>;
  markers: { list: readonly JournalMarker[]; edits: BookEdits; view: { left?: BookLeaf; right?: BookLeaf }; pageIdOf(leaf: BookLeaf): string | undefined; settle(marker: JournalMarker, dir?: 1 | -1): JournalMarker };
  onHoldEdge(dir: 'next' | 'prev'): void;
  visible: readonly PageRef[];
  trayVariant: TrayVariant;
  pickPhoto(request: PhotoPickRequest): void;
  openFit(request: PhotoFitRequest): void;
  pageTabs?: readonly TrayPageTab[];
  ribbon: RibbonTarget;
}


type PointerHandlers = Pick<
  HTMLAttributes<HTMLElement>,
  'onPointerDown' | 'onPointerMove' | 'onPointerUp' | 'onPointerCancel' | 'onLostPointerCapture'
>;

export function useDesignSession({ book, markers, onHoldEdge, visible, trayVariant, pickPhoto, openFit, pageTabs, ribbon }: Options) {
  const { history, sequence } = book;
  const [design, setDesign] = useState(false);
  const [focus, setFocus] = useState<PageRef | null>(null);
  const [layoutsRequest, setLayoutsRequest] = useState(0);
  const [elementRequest, setElementRequest] = useState(0);
  const guides = useMemo(() => new GuideStore(), []);
  const elements = useElementSession({ book, design, visible, guides, pickPhoto, openFit });
  const { selected, select, element, getDoc, update, actions, fitPhoto } = elements;

  const releaseElement = useCallback(() => select(null), [select]);
  const markerSession = useMarkerSession({ design, list: markers.list, edits: markers.edits, history, view: markers.view, sequence, pageIdOf: markers.pageIdOf, settle: markers.settle, onSelected: releaseElement });
  const ribbonSession = useRibbonSession({
    ...ribbon,
    design,
    blocked: !ribbon.shown || selected !== null || markerSession.markerId !== null,
    onSelected: () => {
      select(null);
      markerSession.reset();
    },
  });
  const allTabs = [...ribbonSession.tabs, ...markerSession.tabs, ...(pageTabs ?? [])];

  const tray = useTraySession({ book, design, variant: trayVariant, selected, focus, visible, select, pickPhoto, layoutsRequest, element, elementRequest, setOption: actions.setOption, fitPhoto: () => fitPhoto(), pageTabs: allTabs });

  const selectOnPage = (ref: ElementRef | null) => {
    select(ref);
    if (ref) markerSession.reset();
    if (ref) setElementRequest((count) => count + 1);
  };

  const showLayouts = (ref: PageRef) => {
    select(null);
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
    onCommit: elements.drop,
    onHoldEdge,
    guides,
    tray: tray.dragSource,
  });

  const setMode = (on: boolean) => {
    drag.cancel();
    markerSession.reset();
    setDesign(on);
    elements.reset();
  };

  const handleKey = (event: KeyboardEvent): boolean => {
    if (!design) return false;
    if (event.key === 'Escape' && drag.cancel()) return true;
    if (markerSession.handleKey(event)) return true;
    if (ribbonSession.handleKey(event)) return true;
    return elements.handleKey(event);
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

  return { design, setMode, showLayouts, selectedId: selected?.elementId, markerId: markerSession.markerId, editing: markerSession.editing, ribbon: ribbonSession, element, fitPhoto, handleKey, overlayFor: elements.overlayFor, moveDialog: elements.moveDialog, pointerHandlers, tray: tray.node };
}
