import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import {
  BookOpen,
  Pencil,
  Redo2,
  Undo2,
  X,
} from 'lucide-react';
import { api } from '@/lib/api';
import type { JournalTripDto } from '@/lib/types';
import { useBreakpoint } from '@/lib/useBreakpoint';
import { Button, Skeleton, useToast } from '@/components/ui';
import type { CountriesDataset } from '@/components/atlas/countriesData';
import {
  BOOK_PAGE_H,
  BookEngine,
  type BookEngineHandle,
  type ChapterEdgeTab,
} from './BookEngine';
import { resolveInnerBookTheme } from './bookTheme';
import {
  bringForward,
  sendBackward,
} from './canvasTransform';
import {
  countElementsByType,
  createClientId,
  createDefaultElement,
  duplicateElement,
  getPlacedStampCountryCodes,
  isStampCountryPlaced,
  MAX_ELEMENTS_PER_PAGE,
  MAX_PAGES,
  type JournalDocumentV1,
  type JournalElement,
  type JournalElementType,
} from './journalDocument';
import {
  buildJournalPages,
  computeJournalYearRange,
  findTripFirstPageIndex,
  resolveTripChapterDocument,
  type JournalPage,
} from './journalPagination';
import {
  CanvasPage,
  JournalElementBody,
  type ActiveSpreadDragState,
  type PhotoLightboxItem,
} from './CanvasPage';
import { ElementPortalToolbar } from './ElementPortalToolbar';
import {
  Page1AuthorPage,
  Page2IndexPage,
  type IndexTripEntry,
} from './FrontMatterPages';
import { HardcoverFront } from './HardcoverFront';
import {
  JournalChapterSettingsPopover,
  JournalConflictBanner,
  JournalEditorOptInBanner,
} from './JournalChapterControls';
import {
  buildHydratedTicketDefaults,
  buildHydratedWeatherDefaults,
} from './KeepsakeWidgets';
import { buildHydratedLocationPinDefaults } from './elements/ExtendedKeepsakeViews';
import { getElementPlugin } from './elements/registry';
import { resolveSpreadDropTarget } from './domain/crossSpreadDrag';
import { useFloatingToolbox } from './hooks/useFloatingToolbox';
import { useUnifiedJournalHistory } from './hooks/useUnifiedJournalHistory';
import type { ToolboxDragPayload } from './ToolboxVisualCards';
import {
  UnifiedDesignToolbox,
  type ToolboxContextMode,
} from './UnifiedDesignToolbox';
import { useJournal } from './useJournal';

export interface JournalStudioProps {
  dataset: CountriesDataset | null;
  isDark: boolean;
  locale: string;
  initialTripId?: string | null;
  onNavigateToAtlas?: (countryCode?: string) => void;
  onHeaderControlsChange?: (controls: React.ReactNode) => void;
  autoArrangeElements?: (elements: readonly JournalElement[]) => JournalElement[];
  buildRichKeepsakeDoc?: (trip: JournalTripDto, locale: string) => JournalDocumentV1;
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);
  return reduced;
}

type SelectionTarget =
  | { kind: 'page1'; elementId: string }
  | { kind: 'page2'; elementId: string }
  | { kind: 'chapter'; tripId: string; pageId: string; elementId: string };

interface ActivePointerPlacement {
  payload: ToolboxDragPayload;
  clientX: number;
  clientY: number;
  active: boolean;
}

type ChapterAddOptions = Partial<ToolboxDragPayload> & {
  targetPageId?: string;
  dropX?: number;
  dropY?: number;
};

function buildElementOverridesFromPayload(
  kind: JournalElementType,
  options: ChapterAddOptions | undefined,
  activeTrip: JournalTripDto | null,
  activeDoc: JournalDocumentV1 | null,
  locale: string
): Record<string, unknown> {
  const base: Record<string, unknown> = {};
  if (kind === 'map') {
    if (options?.mapStyle) base.style = options.mapStyle;
    return base;
  }
  if (kind === 'stamp') {
    const requestedCountry = options?.countryCode ?? null;
    const resolvedCountry =
      requestedCountry ??
      activeTrip?.countries.find(
        (c) => !activeDoc || !isStampCountryPlaced(activeDoc, c.code)
      )?.code ??
      null;
    base.countryCode = resolvedCountry;
    if (options?.stampStyle) base.stampStyle = options.stampStyle;
    if (options?.inkColor) base.inkColor = options.inkColor;
    return base;
  }
  if (kind === 'stops') {
    if (options?.scope) base.scope = options.scope;
    if (options?.dayId !== undefined) base.dayId = options.dayId;
    if (options?.dayNumber !== undefined) base.dayNumber = options.dayNumber;
    if (options?.stopsLayout) base.layout = options.stopsLayout;
    return base;
  }
  if (kind === 'gallery') {
    if (options?.scope) base.scope = options.scope;
    if (options?.dayId !== undefined) base.dayId = options.dayId;
    if (options?.dayNumber !== undefined) base.dayNumber = options.dayNumber;
    if (options?.galleryLayout) base.layout = options.galleryLayout;
    return base;
  }
  if (kind === 'photo') {
    if (options?.attachmentId) base.attachmentId = options.attachmentId;
    if (options?.caption) base.caption = options.caption;
    if (options?.photoFrame) base.frame = options.photoFrame;
    return base;
  }
  if (kind === 'note') {
    if (options?.variant) base.variant = options.variant;
    if (typeof options?.showHeading === 'boolean') {
      base.showHeading = options.showHeading;
    }
    if (options?.stickyColor) base.stickyColor = options.stickyColor;
    if (options?.fontFamily) base.fontFamily = options.fontFamily;
    return base;
  }
  if (kind === 'sticker') {
    if (options?.stickerId) base.stickerId = options.stickerId;
    if (options?.colorVariant) base.colorVariant = options.colorVariant;
    return base;
  }
  if (kind === 'stats') {
    if (options?.statsStyle) base.style = options.statsStyle;
    if (options?.distanceUnit) base.distanceUnit = options.distanceUnit;
    return base;
  }
  if (kind === 'quote') {
    if (options?.quoteStyle) base.style = options.quoteStyle;
    return base;
  }
  if (kind === 'ticket') {
    const hydrated = activeTrip ? buildHydratedTicketDefaults(activeTrip, locale) : {};
    return {
      ...hydrated,
      ...(options?.ticketMode ? { mode: options.ticketMode } : {}),
    };
  }
  if (kind === 'weather') {
    const hydrated = activeTrip ? buildHydratedWeatherDefaults(activeTrip, locale) : {};
    return {
      ...hydrated,
      ...(options?.weatherCondition ? { condition: options.weatherCondition } : {}),
      ...(options?.weatherUnit ? { unit: options.weatherUnit } : {}),
    };
  }
  if (kind === 'checklist') {
    if (options?.checklistTint) base.tint = options.checklistTint;
    return base;
  }
  if (kind === 'location-pin') {
    const hydrated = buildHydratedLocationPinDefaults(activeTrip);
    return {
      ...hydrated,
      ...(options?.locationPinStyle ? { style: options.locationPinStyle } : {}),
    };
  }
  if (kind === 'divider') {
    if (options?.dividerStyle) base.style = options.dividerStyle;
    if (options?.inkColor) base.inkColor = options.inkColor;
    return base;
  }
  if (kind === 'photo-strip') {
    const fallbackIds = (activeTrip?.images ?? []).slice(0, 3).map((img) => img.id);
    return {
      attachmentIds: options?.attachmentIds ?? fallbackIds,
      ...(options?.photoStripStyle ? { stripStyle: options.photoStripStyle } : {}),
    };
  }
  return base;
}

export function Journal({
  dataset,
  isDark,
  locale,
  initialTripId,
  onNavigateToAtlas,
  onHeaderControlsChange,
  autoArrangeElements,
  buildRichKeepsakeDoc,
}: JournalStudioProps) {
  const { t } = useTranslation();
  const { pushToast } = useToast();
  const breakpoint = useBreakpoint();
  const isSpread = breakpoint === 'desktop';
  const reducedMotion = usePrefersReducedMotion();
  const bookRef = useRef<BookEngineHandle | null>(null);
  const spreadViewportRef = useRef<HTMLDivElement | null>(null);

  const {
    trips,
    bookDesign,
    updateCoverDesign,
    updatePage1Design,
    updatePage2Design,
    documentOverrides,
    conflictByTrip,
    uploadingTripId,
    isLoading,
    isError,
    retry,
    getDocument,
    updateDocument,
    commitHistorySnapshot,
    undo: undoTrip,
    redo: redoTrip,
    canUndoTrip,
    canRedoTrip,
    resolveConflictLoadLatest,
    resolveConflictOverwrite,
    updateSettings,
    updateMembership,
    uploadPhotos,
  } = useJournal();

  const [isCoverClosed, setIsCoverClosed] = useState(!initialTripId);
  const [currentPageIndex, setCurrentPageIndex] = useState(0);
  const [designMode, setDesignMode] = useState(false);
  const [selection, setSelection] = useState<SelectionTarget | null>(null);
  const [selectedAnchorNode, setSelectedAnchorNode] = useState<HTMLElement | null>(null);
  const [lightboxItem, setLightboxItem] = useState<PhotoLightboxItem | null>(null);
  const [optInBusy, setOptInBusy] = useState(false);
  const [activeSpreadDrag, setActiveSpreadDrag] = useState<ActiveSpreadDragState | null>(
    null
  );
  const [pointerPlacement, setPointerPlacement] = useState<ActivePointerPlacement | null>(
    null
  );

  const innerTheme = useMemo(
    () => resolveInnerBookTheme(bookDesign.cover, isDark),
    [bookDesign.cover, isDark]
  );

  const {
    toolboxOpen,
    panelPos,
    handlePos,
    minimizeToolbox,
    startPanelDrag,
    startHandleDrag,
    handleFloatingButtonClick,
  } = useFloatingToolbox({ designMode, isSpread });

  const pages: JournalPage[] = useMemo(
    () => buildJournalPages(trips, documentOverrides),
    [documentOverrides, trips]
  );

  const handledDeepLinkRef = useRef<string | null>(null);
  const pendingDeepLinkIndex = useMemo(() => {
    if (!initialTripId || pages.length === 0) return -1;
    if (handledDeepLinkRef.current === initialTripId) return -1;
    return findTripFirstPageIndex(pages, initialTripId);
  }, [initialTripId, pages]);

  useEffect(() => {
    if (!initialTripId || pendingDeepLinkIndex < 0) return;
    handledDeepLinkRef.current = initialTripId;
    setIsCoverClosed(false);
    setCurrentPageIndex(
      isSpread
        ? pendingDeepLinkIndex - (pendingDeepLinkIndex % 2)
        : pendingDeepLinkIndex
    );
  }, [initialTripId, isSpread, pendingDeepLinkIndex]);

  const normalizedPageIndex = useMemo(() => {
    if (pages.length === 0) return 0;
    const effective =
      pendingDeepLinkIndex >= 0 ? pendingDeepLinkIndex : currentPageIndex;
    const clamped = Math.max(0, Math.min(pages.length - 1, effective));
    return isSpread ? clamped - (clamped % 2) : clamped;
  }, [currentPageIndex, isSpread, pages.length, pendingDeepLinkIndex]);

  useEffect(() => {
    setSelection(null);
    setSelectedAnchorNode(null);
    setActiveSpreadDrag(null);
  }, [normalizedPageIndex, isCoverClosed, designMode]);

  const activeLeftPage = !isCoverClosed ? pages[normalizedPageIndex] ?? null : null;
  const activeRightPage =
    !isCoverClosed && isSpread ? pages[normalizedPageIndex + 1] ?? null : null;

  const activeTrip: JournalTripDto | null = useMemo(() => {
    const candidate =
      activeLeftPage && 'tripId' in activeLeftPage
        ? activeLeftPage
        : activeRightPage && 'tripId' in activeRightPage
          ? activeRightPage
          : null;
    if (!candidate) return null;
    return trips.find((tr) => tr.tripId === candidate.tripId) ?? null;
  }, [activeLeftPage, activeRightPage, trips]);

  const activeDoc: JournalDocumentV1 | null = useMemo(() => {
    if (!activeTrip) return null;
    return resolveTripChapterDocument(activeTrip, documentOverrides);
  }, [activeTrip, documentOverrides]);

  const defaultChapterPageDoc = useMemo(() => {
    if (activeLeftPage?.kind === 'chapter-page') return activeLeftPage.pageDoc;
    if (activeRightPage?.kind === 'chapter-page') return activeRightPage.pageDoc;
    return null;
  }, [activeLeftPage, activeRightPage]);

  const contextMode: ToolboxContextMode = isCoverClosed
    ? 'cover'
    : activeLeftPage?.kind === 'title' || activeLeftPage?.kind === 'toc'
      ? 'front-matter'
      : 'chapter';

  const canEditActiveContext = useMemo(() => {
    if (contextMode === 'cover' || contextMode === 'front-matter') return true;
    if (!activeTrip) return false;
    return activeTrip.activeChapter ? activeTrip.activeChapter.canEdit : true;
  }, [activeTrip, contextMode]);

  const unifiedHistory = useUnifiedJournalHistory({
    contextMode,
    activeTripId: activeTrip?.tripId ?? null,
    bookDesign,
    applyBookDesignCover: updateCoverDesign,
    applyBookDesignPage1: updatePage1Design,
    applyBookDesignPage2: updatePage2Design,
    chapterCanUndo: activeTrip ? canUndoTrip(activeTrip.tripId) : false,
    chapterCanRedo: activeTrip ? canRedoTrip(activeTrip.tripId) : false,
    chapterUndo: useCallback(() => {
      if (activeTrip) undoTrip(activeTrip.tripId);
    }, [activeTrip, undoTrip]),
    chapterRedo: useCallback(() => {
      if (activeTrip) redoTrip(activeTrip.tripId);
    }, [activeTrip, redoTrip]),
  });

  const {
    canUndo,
    canRedo,
    undo,
    redo,
    updateCoverWithHistory,
    updatePage1WithHistory,
    updatePage2WithHistory,
  } = unifiedHistory;

  const yearRange = useMemo(() => computeJournalYearRange(trips), [trips]);

  const uniqueCountryCount = useMemo(() => {
    const set = new Set<string>();
    for (const tr of trips) {
      for (const c of tr.countries) set.add(c.code);
    }
    return set.size;
  }, [trips]);

  const totalStopsCount = useMemo(
    () => trips.reduce((acc, tr) => acc + tr.stops.length, 0),
    [trips]
  );

  const indexEntries: IndexTripEntry[] = useMemo(() => {
    const list: IndexTripEntry[] = [];
    for (const tr of trips) {
      const idx = findTripFirstPageIndex(pages, tr.tripId);
      if (idx >= 0) {
        list.push({
          trip: tr,
          startPageIndex: idx,
          startPageNumber: pages[idx].pageNumber,
        });
      }
    }
    return list;
  }, [pages, trips]);

  const chapterTabs: ChapterEdgeTab[] = useMemo(() => {
    return indexEntries.map((entry, idx) => {
      const active =
        !isCoverClosed && activeTrip?.tripId === entry.trip.tripId;
      return {
        id: entry.trip.tripId,
        label: entry.trip.title,
        shortLabel: String(idx + 1),
        pageIndex: isSpread
          ? entry.startPageIndex - (entry.startPageIndex % 2)
          : entry.startPageIndex,
        active,
      };
    });
  }, [activeTrip?.tripId, indexEntries, isCoverClosed, isSpread]);

  const jumpToPage = useCallback(
    (pageIndex: number) => {
      setIsCoverClosed(false);
      setCurrentPageIndex(isSpread ? pageIndex - (pageIndex % 2) : pageIndex);
    },
    [isSpread]
  );

  const selectedElement: JournalElement | null = useMemo(() => {
    if (!selection) return null;
    if (selection.kind === 'page1') {
      return (
        bookDesign.page1.elements.find((e) => e.id === selection.elementId) ?? null
      );
    }
    if (selection.kind === 'page2') {
      return (
        bookDesign.page2.elements.find((e) => e.id === selection.elementId) ?? null
      );
    }
    const trip = trips.find((tr) => tr.tripId === selection.tripId);
    if (!trip) return null;
    const doc = resolveTripChapterDocument(trip, documentOverrides);
    const page = doc.pages.find((p) => p.id === selection.pageId);
    return page?.elements.find((e) => e.id === selection.elementId) ?? null;
  }, [
    bookDesign.page1.elements,
    bookDesign.page2.elements,
    documentOverrides,
    selection,
    trips,
  ]);

  const placedStampCountries = useMemo(
    () => (activeDoc ? getPlacedStampCountryCodes(activeDoc) : undefined),
    [activeDoc]
  );

  const handleUpdateSelectedElement = useCallback(
    (updater: (el: JournalElement) => JournalElement) => {
      if (!selection) return;
      if (selection.kind === 'page1') {
        updatePage1WithHistory((prev) => ({
          ...prev,
          elements: prev.elements.map((el) =>
            el.id === selection.elementId ? updater(el) : el
          ),
        }));
        return;
      }
      if (selection.kind === 'page2') {
        updatePage2WithHistory((prev) => ({
          ...prev,
          elements: prev.elements.map((el) =>
            el.id === selection.elementId ? updater(el) : el
          ),
        }));
        return;
      }
      updateDocument(
        selection.tripId,
        (doc) => ({
          ...doc,
          pages: doc.pages.map((p) =>
            p.id === selection.pageId
              ? {
                  ...p,
                  elements: p.elements.map((el) =>
                    el.id === selection.elementId ? updater(el) : el
                  ),
                }
              : p
          ),
        }),
        { recordHistory: true }
      );
    },
    [selection, updateDocument, updatePage1WithHistory, updatePage2WithHistory]
  );

  const handleLayerChange = useCallback(
    (direction: 'forward' | 'backward') => {
      if (!selection) return;
      const reorder = direction === 'forward' ? bringForward : sendBackward;
      if (selection.kind === 'page1') {
        updatePage1WithHistory((prev) => ({
          ...prev,
          elements: reorder(prev.elements, selection.elementId),
        }));
        return;
      }
      if (selection.kind === 'page2') {
        updatePage2WithHistory((prev) => ({
          ...prev,
          elements: reorder(prev.elements, selection.elementId),
        }));
        return;
      }
      updateDocument(
        selection.tripId,
        (doc) => ({
          ...doc,
          pages: doc.pages.map((p) =>
            p.id === selection.pageId
              ? { ...p, elements: reorder(p.elements, selection.elementId) }
              : p
          ),
        }),
        { recordHistory: true }
      );
    },
    [selection, updateDocument, updatePage1WithHistory, updatePage2WithHistory]
  );

  const handleDuplicateSelected = useCallback(() => {
    if (!selection || !selectedElement) return;
    if (selection.kind === 'page1') {
      updatePage1WithHistory((prev) => {
        if (prev.elements.length >= MAX_ELEMENTS_PER_PAGE) return prev;
        const copy = duplicateElement(selectedElement, {
          id: 'front-page-1',
          elements: prev.elements,
        });
        if (!copy) return prev;
        setSelection({ kind: 'page1', elementId: copy.id });
        return { ...prev, elements: [...prev.elements, copy] };
      });
      return;
    }
    if (selection.kind === 'page2') {
      updatePage2WithHistory((prev) => {
        if (prev.elements.length >= MAX_ELEMENTS_PER_PAGE) return prev;
        const copy = duplicateElement(selectedElement, {
          id: 'front-page-2',
          elements: prev.elements,
        });
        if (!copy) return prev;
        setSelection({ kind: 'page2', elementId: copy.id });
        return { ...prev, elements: [...prev.elements, copy] };
      });
      return;
    }
    updateDocument(
      selection.tripId,
      (doc) => ({
        ...doc,
        pages: doc.pages.map((p) => {
          if (p.id !== selection.pageId) return p;
          if (p.elements.length >= MAX_ELEMENTS_PER_PAGE) return p;
          const copy = duplicateElement(selectedElement, p);
          if (!copy) return p;
          setSelection({
            kind: 'chapter',
            tripId: selection.tripId,
            pageId: p.id,
            elementId: copy.id,
          });
          return { ...p, elements: [...p.elements, copy] };
        }),
      }),
      { recordHistory: true }
    );
  }, [
    selectedElement,
    selection,
    updateDocument,
    updatePage1WithHistory,
    updatePage2WithHistory,
  ]);

  const handleDeleteSelected = useCallback(() => {
    if (!selection || selectedElement?.locked) return;
    if (selection.kind === 'page1') {
      updatePage1WithHistory((prev) => ({
        ...prev,
        elements: prev.elements.filter((e) => e.id !== selection.elementId),
      }));
      setSelection(null);
      setSelectedAnchorNode(null);
      return;
    }
    if (selection.kind === 'page2') {
      updatePage2WithHistory((prev) => ({
        ...prev,
        elements: prev.elements.filter((e) => e.id !== selection.elementId),
      }));
      setSelection(null);
      setSelectedAnchorNode(null);
      return;
    }
    updateDocument(
      selection.tripId,
      (doc) => ({
        ...doc,
        pages: doc.pages.map((p) =>
          p.id === selection.pageId
            ? {
                ...p,
                elements: p.elements.filter((e) => e.id !== selection.elementId),
              }
            : p
        ),
      }),
      { recordHistory: true }
    );
    setSelection(null);
    setSelectedAnchorNode(null);
  }, [
    selectedElement?.locked,
    selection,
    updateDocument,
    updatePage1WithHistory,
    updatePage2WithHistory,
  ]);

  const handleAddFrontMatterElement = useCallback(
    (
      page: 'page1' | 'page2',
      kind: 'note' | 'quote' | 'sticker' | 'photo' | 'divider',
      options?: Partial<ToolboxDragPayload>
    ) => {
      const overrides = buildElementOverridesFromPayload(
        kind,
        options,
        null,
        null,
        locale
      );
      const updater = (elements: JournalElement[]) => {
        if (elements.length >= MAX_ELEMENTS_PER_PAGE) return elements;
        const pageDoc = { id: `front-${page}`, elements };
        const created = createDefaultElement(kind, pageDoc, overrides);
        setSelection({ kind: page, elementId: created.id });
        return [...elements, created];
      };
      if (page === 'page1') {
        updatePage1WithHistory((prev) => ({
          ...prev,
          elements: updater(prev.elements),
        }));
      } else {
        updatePage2WithHistory((prev) => ({
          ...prev,
          elements: updater(prev.elements),
        }));
      }
    },
    [locale, updatePage1WithHistory, updatePage2WithHistory]
  );

  const handleAddChapterElement = useCallback(
    (kind: JournalElementType, options?: ChapterAddOptions) => {
      const targetPageId = options?.targetPageId ?? defaultChapterPageDoc?.id;
      if (!activeTrip || !targetPageId) return;

      updateDocument(
        activeTrip.tripId,
        (doc) => {
          if (kind === 'map' && countElementsByType(doc, 'map') >= 1) {
            return doc;
          }
          const overrides = buildElementOverridesFromPayload(
            kind,
            options,
            activeTrip,
            doc,
            locale
          );
          if (kind === 'stamp') {
            const targetCountry =
              typeof overrides.countryCode === 'string'
                ? overrides.countryCode
                : null;
            if (isStampCountryPlaced(doc, targetCountry)) {
              return doc;
            }
          }
          const page = doc.pages.find((p) => p.id === targetPageId);
          if (!page || page.elements.length >= MAX_ELEMENTS_PER_PAGE) return doc;
          const baseCreated = createDefaultElement(kind, page, overrides);
          const created =
            typeof options?.dropX === 'number' && typeof options?.dropY === 'number'
              ? {
                  ...baseCreated,
                  x: Math.max(
                    4,
                    Math.min(96 - baseCreated.w, options.dropX - baseCreated.w / 2)
                  ),
                  y: Math.max(
                    10,
                    Math.min(94 - baseCreated.h, options.dropY - baseCreated.h / 2)
                  ),
                }
              : baseCreated;

          setSelection({
            kind: 'chapter',
            tripId: activeTrip.tripId,
            pageId: page.id,
            elementId: created.id,
          });
          return {
            ...doc,
            pages: doc.pages.map((p) =>
              p.id === page.id
                ? { ...p, elements: [...p.elements, created] }
                : p
            ),
          };
        },
        { recordHistory: true }
      );
    },
    [activeTrip, defaultChapterPageDoc?.id, locale, updateDocument]
  );

  const handleDropOnFrontMatter = useCallback(
    (
      page: 'page1' | 'page2',
      payload: ToolboxDragPayload,
      xPct: number,
      yPct: number
    ) => {
      if (
        payload.kind !== 'note' &&
        payload.kind !== 'quote' &&
        payload.kind !== 'sticker' &&
        payload.kind !== 'photo' &&
        payload.kind !== 'divider'
      ) {
        return;
      }
      const overrides = buildElementOverridesFromPayload(
        payload.kind,
        payload,
        null,
        null,
        locale
      );
      const updater = (elements: JournalElement[]) => {
        if (elements.length >= MAX_ELEMENTS_PER_PAGE) return elements;
        const pageDoc = { id: `front-${page}`, elements };
        const base = createDefaultElement(payload.kind, pageDoc, overrides);
        const placed = {
          ...base,
          x: Math.max(4, Math.min(96 - base.w, xPct - base.w / 2)),
          y: Math.max(8, Math.min(94 - base.h, yPct - base.h / 2)),
        };
        setSelection({ kind: page, elementId: placed.id });
        return [...elements, placed];
      };
      if (page === 'page1') {
        updatePage1WithHistory((prev) => ({ ...prev, elements: updater(prev.elements) }));
      } else {
        updatePage2WithHistory((prev) => ({ ...prev, elements: updater(prev.elements) }));
      }
    },
    [locale, updatePage1WithHistory, updatePage2WithHistory]
  );

  const handleStartPointerPlace = useCallback(
    (payload: ToolboxDragPayload, startEvent: React.PointerEvent<HTMLElement>) => {
      const startX = startEvent.clientX;
      const startY = startEvent.clientY;
      let dragging = false;

      const onMove = (ev: PointerEvent) => {
        if (!dragging && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 10) {
          return;
        }
        if (!dragging) {
          dragging = true;
          if (!isSpread) minimizeToolbox();
        }
        setPointerPlacement({
          payload,
          clientX: ev.clientX,
          clientY: ev.clientY,
          active: true,
        });
      };

      const onUp = (ev: PointerEvent) => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        setPointerPlacement(null);
        if (!dragging) return;

        const bounds = spreadViewportRef.current?.getBoundingClientRect();
        if (!bounds) return;

        const hasLeft =
          activeLeftPage?.kind === 'chapter-page' ||
          activeLeftPage?.kind === 'title' ||
          activeLeftPage?.kind === 'toc';
        const hasRight =
          activeRightPage?.kind === 'chapter-page' ||
          activeRightPage?.kind === 'title' ||
          activeRightPage?.kind === 'toc';

        const drop = resolveSpreadDropTarget(ev.clientX, ev.clientY, bounds, {
          hasLeft,
          hasRight,
          isSinglePage: !isSpread,
        });
        if (!drop) return;

        const resolvedPage =
          drop.side === 'right' && isSpread ? activeRightPage : activeLeftPage;
        if (!resolvedPage) return;

        if (resolvedPage.kind === 'title') {
          handleDropOnFrontMatter('page1', payload, drop.xPct, drop.yPct);
        } else if (resolvedPage.kind === 'toc') {
          handleDropOnFrontMatter('page2', payload, drop.xPct, drop.yPct);
        } else if (resolvedPage.kind === 'chapter-page') {
          handleAddChapterElement(payload.kind, {
            ...payload,
            targetPageId: resolvedPage.pageDoc.id,
            dropX: drop.xPct,
            dropY: drop.yPct,
          });
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [
      activeLeftPage,
      activeRightPage,
      handleAddChapterElement,
      handleDropOnFrontMatter,
      isSpread,
      minimizeToolbox,
    ]
  );

  const handleUploadPhotoFiles = useCallback(
    async (files: File[]) => {
      if (!activeTrip || !defaultChapterPageDoc) return;
      const uploaded = await uploadPhotos(activeTrip.tripId, files);
      for (const att of uploaded) {
        handleAddChapterElement('photo', {
          attachmentId: att.id,
          caption: att.label,
        });
      }
    },
    [activeTrip, defaultChapterPageDoc, handleAddChapterElement, uploadPhotos]
  );

  const handleAddPage = useCallback(() => {
    if (!activeTrip) return;
    updateDocument(
      activeTrip.tripId,
      (doc) => {
        if (doc.pages.length >= MAX_PAGES) return doc;
        return {
          ...doc,
          pages: [
            ...doc.pages,
            { id: createClientId(), elements: [] },
          ],
        };
      },
      { recordHistory: true }
    );
  }, [activeTrip, updateDocument]);

  const handleDeletePage = useCallback(() => {
    if (!activeTrip || !defaultChapterPageDoc || !activeDoc) return;
    if (activeDoc.pages.length <= 1) return;
    const removeId = defaultChapterPageDoc.id;
    updateDocument(
      activeTrip.tripId,
      (doc) => ({
        ...doc,
        pages: doc.pages.filter((p) => p.id !== removeId),
      }),
      { recordHistory: true }
    );
  }, [activeDoc, activeTrip, defaultChapterPageDoc, updateDocument]);

  const handleAutoArrangePage = useCallback(() => {
    if (!activeTrip || !defaultChapterPageDoc || !autoArrangeElements) return;
    const targetPageId = defaultChapterPageDoc.id;
    updateDocument(
      activeTrip.tripId,
      (doc) => ({
        ...doc,
        pages: doc.pages.map((p) =>
          p.id === targetPageId
            ? { ...p, elements: autoArrangeElements(p.elements) }
            : p
        ),
      }),
      { recordHistory: true }
    );
    pushToast({ title: t('journal.layout.autoArrangedToast') });
  }, [
    activeTrip,
    autoArrangeElements,
    defaultChapterPageDoc,
    pushToast,
    t,
    updateDocument,
  ]);

  const handleAutoFillChapter = useCallback(() => {
    if (!activeTrip || !buildRichKeepsakeDoc) return;
    const generated = buildRichKeepsakeDoc(activeTrip, locale);
    updateDocument(activeTrip.tripId, () => generated, { recordHistory: true });
    pushToast({ title: t('journal.layout.autoFilledToast') });
  }, [activeTrip, buildRichKeepsakeDoc, locale, pushToast, t, updateDocument]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      if (e.key === 'Escape') {
        if (lightboxItem) {
          setLightboxItem(null);
        } else if (selection) {
          setSelection(null);
          setSelectedAnchorNode(null);
        } else if (designMode) {
          setDesignMode(false);
        }
        return;
      }

      if (inInput) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && designMode) {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y' && designMode) {
        e.preventDefault();
        redo();
        return;
      }

      if ((e.key === 'Delete' || e.key === 'Backspace') && designMode && selection) {
        e.preventDefault();
        handleDeleteSelected();
        return;
      }

      if (!lightboxItem) {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          bookRef.current?.turnNext();
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          bookRef.current?.turnPrev();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    designMode,
    handleDeleteSelected,
    lightboxItem,
    redo,
    selection,
    undo,
  ]);

  const headerControls = useMemo(() => {
    return (
      <div className="flex items-center gap-1.5 sm:gap-2">
        {canEditActiveContext && (
          <Button
            type="button"
            data-testid="journal-design-toggle"
            variant={designMode ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => setDesignMode((v) => !v)}
            className="h-9 sm:h-8 rounded-lg px-2.5 text-xs gap-1.5"
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {designMode ? t('app.done') : t('journal.nav.design')}
            </span>
          </Button>
        )}

        {designMode && (
          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              data-testid="journal-undo-button"
              disabled={!canUndo}
              onClick={undo}
              aria-label={t('journal.nav.undo')}
              className="h-9 w-9 sm:h-8 sm:w-8 rounded-lg inline-flex items-center justify-center border border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-35 cursor-pointer"
            >
              <Undo2 className="h-4 w-4 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              data-testid="journal-redo-button"
              disabled={!canRedo}
              onClick={redo}
              aria-label={t('journal.nav.redo')}
              className="h-9 w-9 sm:h-8 sm:w-8 rounded-lg inline-flex items-center justify-center border border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-35 cursor-pointer"
            >
              <Redo2 className="h-4 w-4 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {activeTrip && !isCoverClosed && (
          <JournalChapterSettingsPopover
            trip={activeTrip}
            onUpdateSettings={updateSettings}
            onChooseMembership={updateMembership}
          />
        )}
      </div>
    );
  }, [
    activeTrip,
    canEditActiveContext,
    canRedo,
    canUndo,
    designMode,
    isCoverClosed,
    redo,
    t,
    undo,
    updateMembership,
    updateSettings,
  ]);

  useEffect(() => {
    onHeaderControlsChange?.(headerControls);
    return () => onHeaderControlsChange?.(null);
  }, [headerControls, onHeaderControlsChange]);

  const renderPageByIndex = useCallback(
    (pageIndex: number, side: 'left' | 'right' | 'single') => {
      const page = pages[pageIndex];
      if (!page) return null;

      if (page.kind === 'title') {
        return (
          <Page1AuthorPage
            design={bookDesign.page1}
            coverDesign={bookDesign.cover}
            tripCount={trips.length}
            countryCount={uniqueCountryCount}
            totalStopsCount={totalStopsCount}
            yearRange={yearRange}
            dataset={dataset}
            isDark={isDark}
            locale={locale}
            designMode={designMode}
            canEdit
            selectedElementId={
              selection?.kind === 'page1' ? selection.elementId : null
            }
            onSelectElement={(elementId, anchorNode) => {
              if (!elementId) {
                setSelection(null);
                setSelectedAnchorNode(null);
              } else {
                setSelection({ kind: 'page1', elementId });
                setSelectedAnchorNode(anchorNode);
              }
            }}
            onChangeDesign={updatePage1WithHistory}
            onOpenPhotoLightbox={setLightboxItem}
            onDropToolboxItem={(payload, xPct, yPct) =>
              handleDropOnFrontMatter('page1', payload, xPct, yPct)
            }
          />
        );
      }

      if (page.kind === 'toc') {
        return (
          <Page2IndexPage
            design={bookDesign.page2}
            coverDesign={bookDesign.cover}
            entries={indexEntries}
            dataset={dataset}
            isDark={isDark}
            locale={locale}
            designMode={designMode}
            canEdit
            selectedElementId={
              selection?.kind === 'page2' ? selection.elementId : null
            }
            onSelectElement={(elementId, anchorNode) => {
              if (!elementId) {
                setSelection(null);
                setSelectedAnchorNode(null);
              } else {
                setSelection({ kind: 'page2', elementId });
                setSelectedAnchorNode(anchorNode);
              }
            }}
            onChangeDesign={updatePage2WithHistory}
            onJumpToPage={jumpToPage}
            onOpenPhotoLightbox={setLightboxItem}
            onDropToolboxItem={(payload, xPct, yPct) =>
              handleDropOnFrontMatter('page2', payload, xPct, yPct)
            }
          />
        );
      }

      const trip = trips[page.tripIndex];
      if (!trip) return null;

      if (page.kind === 'chapter-padding') {
        return (
          <div className="relative w-full h-full flex items-center justify-center p-10 text-center">
            <div className="w-16 h-px bg-[var(--journal-rule-strong,var(--journal-rule))]" />
            <div className="journal-folio-strip">{page.pageNumber}</div>
          </div>
        );
      }

      const canEditTrip = trip.activeChapter ? trip.activeChapter.canEdit : true;
      const canEditChapter = designMode && canEditTrip;

      const pairedPeer =
        isSpread && side === 'left'
          ? pages[pageIndex + 1]
          : isSpread && side === 'right'
            ? pages[pageIndex - 1]
            : null;
      const hasPairedChapterPeer = Boolean(
        pairedPeer &&
          pairedPeer.kind === 'chapter-page' &&
          pairedPeer.tripId === trip.tripId
      );

      return (
        <CanvasPage
          pageDoc={page.pageDoc}
          trip={trip}
          dataset={dataset}
          isDark={isDark}
          locale={locale}
          pageNumber={page.pageNumber}
          isChapterStart={page.isChapterStart}
          isUnderFoil={false}
          innerTheme={innerTheme}
          designMode={canEditChapter}
          canEdit={canEditTrip}
          side={side}
          hasPairedRightPage={side === 'left' && hasPairedChapterPeer}
          hasPairedLeftPage={side === 'right' && hasPairedChapterPeer}
          activeSpreadDragElementId={activeSpreadDrag?.element.id ?? null}
          onSpreadDragChange={setActiveSpreadDrag}
          selectedElementId={
            selection?.kind === 'chapter' &&
            selection.tripId === trip.tripId &&
            selection.pageId === page.pageDoc.id
              ? selection.elementId
              : null
          }
          onSelectElement={(elementId, anchorNode) => {
            if (!elementId) {
              setSelection(null);
              setSelectedAnchorNode(null);
            } else {
              setSelection((prev) =>
                prev &&
                prev.kind === 'chapter' &&
                prev.tripId === trip.tripId &&
                prev.pageId === page.pageDoc.id &&
                prev.elementId === elementId
                  ? prev
                  : {
                      kind: 'chapter',
                      tripId: trip.tripId,
                      pageId: page.pageDoc.id,
                      elementId,
                    }
              );
              setSelectedAnchorNode((prev) => (prev === anchorNode ? prev : anchorNode));
            }
          }}
          onCommitHistoryBefore={() => {
            const beforeDoc = getDocument(trip);
            commitHistorySnapshot(trip.tripId, beforeDoc);
          }}
          onChangeElements={(updater, opts) => {
            updateDocument(
              trip.tripId,
              (doc) => ({
                ...doc,
                pages: doc.pages.map((p) =>
                  p.id === page.pageDoc.id
                    ? { ...p, elements: updater(p.elements) }
                    : p
                ),
              }),
              { recordHistory: opts?.recordHistory ?? true }
            );
          }}
          onTransferAcrossSpread={
            hasPairedChapterPeer && pairedPeer && pairedPeer.kind === 'chapter-page'
              ? (movedEl) => {
                  const targetPageId = pairedPeer.pageDoc.id;
                  updateDocument(
                    trip.tripId,
                    (doc) => ({
                      ...doc,
                      pages: doc.pages.map((p) => {
                        if (p.id === page.pageDoc.id) {
                          return {
                            ...p,
                            elements: p.elements.filter((e) => e.id !== movedEl.id),
                          };
                        }
                        if (p.id === targetPageId) {
                          return {
                            ...p,
                            elements: [...p.elements, movedEl],
                          };
                        }
                        return p;
                      }),
                    }),
                    { recordHistory: false }
                  );
                  setSelection({
                    kind: 'chapter',
                    tripId: trip.tripId,
                    pageId: targetPageId,
                    elementId: movedEl.id,
                  });
                }
              : undefined
          }
          onOpenPhotoLightbox={setLightboxItem}
          onOpenCountryInAtlas={
            onNavigateToAtlas
              ? (countryCode) => onNavigateToAtlas(countryCode)
              : undefined
          }
          onDropToolboxItem={(payload, xPct, yPct) =>
            handleAddChapterElement(payload.kind, {
              ...payload,
              targetPageId: page.pageDoc.id,
              dropX: xPct,
              dropY: yPct,
            })
          }
          onRevealUnderFoil={
            onNavigateToAtlas
              ? (tr) => {
                  const under = tr.countries.find((c) => c.state === 'UnderFoil');
                  onNavigateToAtlas(under?.code);
                }
              : undefined
          }
        />
      );
    },
    [
      activeSpreadDrag?.element.id,
      bookDesign.cover,
      bookDesign.page1,
      bookDesign.page2,
      commitHistorySnapshot,
      dataset,
      designMode,
      getDocument,
      handleAddChapterElement,
      handleDropOnFrontMatter,
      indexEntries,
      innerTheme,
      isDark,
      isSpread,
      jumpToPage,
      locale,
      onNavigateToAtlas,
      pages,
      selection,
      totalStopsCount,
      trips,
      uniqueCountryCount,
      updateDocument,
      updatePage1WithHistory,
      updatePage2WithHistory,
      yearRange,
    ]
  );

  const renderSpreadOverlay = useCallback(() => {
    if (!activeSpreadDrag) return null;
    const { element, trip, spreadRect } = activeSpreadDrag;
    const scopeDays = (trip?.days ?? []).map((d) => ({
      id: d.dayId,
      dayNumber: d.dayNumber ?? 0,
      kind: d.kind,
      date: d.date,
    }));
    const noop = () => {};

    return (
      <div
        data-testid="journal-cross-spread-drag-ghost"
        style={{
          position: 'absolute',
          left: `${spreadRect.x}%`,
          top: `${spreadRect.y}%`,
          width: `${spreadRect.w}%`,
          height: `${spreadRect.h}%`,
          transform: `rotate(${element.rotation}deg)`,
          transformOrigin: 'center center',
          filter: 'drop-shadow(0 14px 26px rgba(18, 12, 6, 0.28))',
        }}
        className="pointer-events-none select-none ring-2 ring-[var(--journal-handle-brass)] rounded-sm"
      >
        <JournalElementBody
          element={element}
          trip={trip}
          scopeDays={scopeDays}
          dataset={dataset}
          isDark={isDark}
          isDarkPaper={innerTheme.isDarkPaper}
          locale={locale}
          designMode
          canEdit={false}
          isSelected
          isEditingNote={false}
          pageHeightPx={BOOK_PAGE_H}
          onRequestEditNote={noop}
          onFinishEditNote={noop}
          onPatchElement={noop}
        />
      </div>
    );
  }, [activeSpreadDrag, dataset, innerTheme.isDarkPaper, isDark, locale]);

  if (isLoading) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-4 p-8">
        <Skeleton className="w-[340px] sm:w-[460px] h-[520px] rounded-xl" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-3 p-8 text-center">
        <BookOpen className="h-8 w-8 text-[var(--ink-muted)]" />
        <p className="text-sm text-[var(--ink-secondary)]">
          {t('atlas.journal.loadError')}
        </p>
        <Button type="button" variant="primary" size="sm" onClick={retry}>
          {t('app.retry')}
        </Button>
      </div>
    );
  }

  const activeConflict = activeTrip
    ? conflictByTrip.get(activeTrip.tripId) ?? null
    : null;

  return (
    <div className="relative flex-1 min-h-0 flex flex-col overflow-hidden">
      {activeTrip && !isCoverClosed && (
        <div className="px-4 pt-2 flex flex-col gap-2 max-w-3xl mx-auto w-full shrink-0 empty:hidden">
          <JournalEditorOptInBanner
            trip={activeTrip}
            busy={optInBusy}
            onChooseMembership={async (tripId, useShared) => {
              setOptInBusy(true);
              try {
                await updateMembership(tripId, useShared);
              } finally {
                setOptInBusy(false);
              }
            }}
          />
          {activeConflict && (
            <JournalConflictBanner
              conflict={activeConflict}
              onLoadLatest={() => resolveConflictLoadLatest(activeTrip.tripId)}
              onOverwrite={() => resolveConflictOverwrite(activeTrip.tripId)}
            />
          )}
        </div>
      )}

      <BookEngine
        ref={bookRef}
        pageCount={pages.length}
        currentPageIndex={normalizedPageIndex}
        isCoverClosed={isCoverClosed}
        hasCover
        isSpread={isSpread}
        disableSwipeTurn={designMode}
        reducedMotion={reducedMotion}
        isDark={isDark}
        coverDesign={bookDesign.cover}
        renderCoverFront={() => (
          <HardcoverFront
            design={bookDesign.cover}
            isDark={isDark}
            tripCount={trips.length}
            countryCount={uniqueCountryCount}
            yearRange={yearRange}
            designMode={designMode}
            onChangeDesign={updateCoverWithHistory}
            onOpenBook={() => bookRef.current?.openCover()}
          />
        )}
        renderPage={renderPageByIndex}
        renderSpreadOverlay={renderSpreadOverlay}
        spreadViewportRef={spreadViewportRef}
        onPageIndexChange={setCurrentPageIndex}
        onCoverClosedChange={setIsCoverClosed}
        chapterTabs={chapterTabs}
        onSelectChapterTab={jumpToPage}
        onRibbonClick={() => jumpToPage(0)}
        ribbonAriaLabel={t('atlas.journal.tocHeading')}
        prevAriaLabel={t('atlas.journal.prevPage')}
        nextAriaLabel={t('atlas.journal.nextPage')}
        openCoverAriaLabel={t('journal.cover.openJournal')}
      />

      <UnifiedDesignToolbox
        designMode={designMode}
        toolboxOpen={toolboxOpen}
        isSpread={isSpread}
        isDark={isDark}
        contextMode={contextMode}
        bookDesign={bookDesign}
        allTrips={trips}
        activeTrip={activeTrip}
        activeDoc={activeDoc}
        locale={locale}
        canDeleteCurrentPage={Boolean(activeDoc && activeDoc.pages.length > 1)}
        isUploadingPhoto={Boolean(activeTrip && uploadingTripId === activeTrip.tripId)}
        panelPos={panelPos}
        handlePos={handlePos}
        onStartPanelDrag={startPanelDrag}
        onStartHandleDrag={startHandleDrag}
        onExpandToolbox={handleFloatingButtonClick}
        onMinimizeToolbox={minimizeToolbox}
        onStartPointerPlace={handleStartPointerPlace}
        onUpdateCover={updateCoverWithHistory}
        onUpdatePage1={updatePage1WithHistory}
        onUpdatePage2={updatePage2WithHistory}
        onAddFrontMatterElement={handleAddFrontMatterElement}
        onAddChapterElement={handleAddChapterElement}
        onUploadPhotoFiles={(files) => void handleUploadPhotoFiles(files)}
        onAddPage={handleAddPage}
        onDeletePage={handleDeletePage}
        onAutoArrangePage={autoArrangeElements ? handleAutoArrangePage : undefined}
        onAutoFillChapter={buildRichKeepsakeDoc ? handleAutoFillChapter : undefined}
      />

      {pointerPlacement?.active && (
        <div
          style={{
            position: 'fixed',
            left: pointerPlacement.clientX,
            top: pointerPlacement.clientY,
            transform: 'translate(-50%, -50%)',
            zIndex: 85,
          }}
          className="pointer-events-none px-3 py-1.5 rounded-xl border border-[var(--journal-handle-brass)] bg-[#FAF6EE]/95 dark:bg-[#1A242B]/95 text-xs font-semibold text-[var(--ink-primary)] shadow-lg"
        >
          {t(
            getElementPlugin(pointerPlacement.payload.kind)?.labelKey ??
              'journal.toolbox.note'
          )}
        </div>
      )}

      {designMode && selectedElement && selectedAnchorNode && (
        <ElementPortalToolbar
          element={selectedElement}
          anchorNode={selectedAnchorNode}
          trip={selection?.kind === 'chapter' ? activeTrip : null}
          placedStampCountries={placedStampCountries}
          locale={locale}
          onUpdate={handleUpdateSelectedElement}
          onBringForward={() => handleLayerChange('forward')}
          onSendBackward={() => handleLayerChange('backward')}
          onDuplicate={handleDuplicateSelected}
          onDelete={handleDeleteSelected}
        />
      )}

      {lightboxItem && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxItem(null)}
          className="fixed inset-0 z-[90] bg-black/80 backdrop-blur-sm flex flex-col items-center justify-center p-4 sm:p-8"
        >
          <button
            type="button"
            aria-label={t('app.close')}
            onClick={() => setLightboxItem(null)}
            className="absolute top-4 right-4 h-10 w-10 rounded-full bg-white/15 text-white hover:bg-white/25 inline-flex items-center justify-center cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
          <img
            src={api.attachments.url(lightboxItem.attachmentId)}
            alt={lightboxItem.label}
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[82dvh] rounded-lg shadow-2xl object-contain"
          />
          {lightboxItem.label && (
            <p className="mt-3 font-serif italic text-sm text-white/90 text-center max-w-xl">
              {lightboxItem.label}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
