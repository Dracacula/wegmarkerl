import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  Book,
  BookMarked,
  BookOpen,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Paintbrush,
  Palette,
  Redo2,
  StickyNote,
  Undo2,
} from 'lucide-react';
import { Button, Dialog, Skeleton } from '@/components/ui';
import { api } from '@/lib/api';
import type {
  JournalImageDto,
  JournalTripDto,
  SharedJournalDto,
} from '@/lib/types';
import { cn } from '@/lib/utils';
import { applyDrag } from './canvasTransform';
import type { CountriesDataset } from './countriesData';
import {
  MAX_ELEMENTS_PER_PAGE,
  MAX_NOTE_LENGTH,
  MAX_PAGES,
  countElementsByType,
  createClientId,
  createDefaultElement,
  duplicateElement,
  parseJournalDocument,
  type JournalDocumentV1,
  type JournalElement,
} from './journalDocument';
import {
  buildJournalPages,
  buildSingleChapterPages,
  findTripFirstPageIndex,
  type JournalPage,
} from './journalPagination';
import { JournalBookCover } from './JournalBookCover';
import {
  JournalCanvasPage,
  type JournalToolDropPayload,
  type QuickAddPositionContext,
} from './JournalCanvasPage';
import {
  JournalChapterSettingsPopover,
  JournalConflictBanner,
  JournalEditorOptInBanner,
} from './JournalChapterControls';
import { JournalPageContent } from './JournalPageContent';
import {
  JournalPhotoPickerDialog,
  JournalQuickAdd,
  JournalToolbox,
} from './JournalToolbox';
import { useJournal, type PhotoUploadOwner } from './useJournal';

const SINGLE_BREAKPOINT_PX = 720;
const MOBILE_TOOLBOX_BREAKPOINT_PX = 960;
const BOOK_MARGIN_PX = 16;
const SPREAD_WIDTH = 984;
const SPREAD_HEIGHT = 664;
const SPREAD_FLIP_MS = 680;
const SINGLE_FLIP_MS = 500;
const SWIPE_MIN_DX = 40;
const SWIPE_DIRECTION_RATIO = 1.4;
const DRAG_SUPPRESS_DISTANCE_PX = 10;
const POST_SWIPE_SUPPRESS_MS = 350;

export interface JournalProps {
  dataset: CountriesDataset;
  isDark: boolean;
  locale: string;
  reducedMotion: boolean;
  initialTripId?: string;
  onScratchCountry: (code: string) => void;
  onBackToMap: () => void;
}

interface FlipState {
  from: number;
  to: number;
  dir: 'next' | 'prev';
  mode: 'spread' | 'single';
  started: boolean;
}

interface LightboxPhotoState {
  image: JournalImageDto;
  tripTitle: string;
}

function isEditableElement(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  if (tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT') return true;
  return Boolean(el.closest('textarea, input, select, [contenteditable="true"]'));
}

function clampPageIndex(index: number, pageCount: number, single: boolean): number {
  if (pageCount <= 0) return 0;
  const maxIndex = single ? pageCount - 1 : Math.max(0, pageCount - 2);
  let clamped = Math.max(0, Math.min(index, maxIndex));
  if (!single && clamped % 2 === 1) {
    clamped -= 1;
  }
  return clamped;
}

function sharedJournalToTrip(shared: SharedJournalDto): JournalTripDto {
  return {
    tripId: shared.tripId,
    title: shared.title,
    startDate: shared.startDate,
    endDate: shared.endDate,
    countries: shared.countries,
    stops: shared.stops,
    note: '',
    imageAttachmentIds: shared.images.map((i) => i.id),
    images: shared.images,
    canUploadPhotos: false,
    isActive: shared.isActive,
    currentDayNumber: shared.currentDayNumber,
    days: shared.days,
    role: 'Viewer',
    sharedJournalEnabled: false,
    useSharedJournal: null,
    activeChapter: {
      id: `shared-${shared.tripId}`,
      tripId: shared.tripId,
      isShared: true,
      ownerUserId: null,
      schemaVersion: shared.schemaVersion,
      documentJson: shared.documentJson,
      revision: 1,
      canEdit: false,
      updatedByUserId: null,
      updatedByDisplayName: null,
      createdAt: '',
      updatedAt: '',
    },
  };
}

export function Journal({
  dataset,
  isDark,
  locale,
  reducedMotion,
  initialTripId,
  onScratchCountry,
  onBackToMap,
}: JournalProps) {
  const { t } = useTranslation();
  const {
    journal,
    trips,
    cover,
    saveCover,
    scratchedCount,
    documentOverrides,
    saveStatusByTrip,
    conflictByTrip,
    uploadingTripId,
    isLoading,
    isError,
    retry,
    getDocument,
    updateDocument,
    commitHistorySnapshot,
    undo,
    redo,
    canUndoTrip,
    canRedoTrip,
    flushChapter,
    flushAllChapters,
    resolveConflictLoadLatest,
    resolveConflictOverwrite,
    updateSettings,
    updateMembership,
    uploadPhoto,
    addQuickNote,
    addQuickPhoto,
  } = useJournal();

  const pages = useMemo(
    () => buildJournalPages(trips, documentOverrides),
    [trips, documentOverrides]
  );

  const fitRef = useRef<HTMLDivElement | null>(null);
  const [containerSize, setContainerSize] = useState<{
    width: number;
    height: number;
  }>(() => {
    if (typeof window === 'undefined') {
      return {
        width: SPREAD_WIDTH + BOOK_MARGIN_PX * 2,
        height: SPREAD_HEIGHT + BOOK_MARGIN_PX * 2,
      };
    }
    return {
      width: Math.max(320, window.innerWidth),
      height: Math.max(400, window.innerHeight - 112),
    };
  });

  useEffect(() => {
    const el = fitRef.current;
    if (!el) return;

    const updateSize = (measuredWidth: number, measuredHeight: number) => {
      if (measuredWidth <= 0 && measuredHeight <= 0) return;
      setContainerSize((prev) => {
        const nextWidth = measuredWidth > 0 ? measuredWidth : prev.width;
        const nextHeight = measuredHeight > 0 ? measuredHeight : prev.height;
        if (nextWidth === prev.width && nextHeight === prev.height) {
          return prev;
        }
        return { width: nextWidth, height: nextHeight };
      });
    };

    if (el.clientWidth > 0 || el.clientHeight > 0) {
      updateSize(el.clientWidth, el.clientHeight);
    }

    if (typeof ResizeObserver === 'undefined') {
      const onResize = () => {
        updateSize(
          Math.max(320, window.innerWidth),
          Math.max(400, window.innerHeight - 112)
        );
      };
      window.addEventListener('resize', onResize);
      return () => window.removeEventListener('resize', onResize);
    }

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        updateSize(entry.contentRect.width, entry.contentRect.height);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [isLoading, isError]);

  const [bookClosed, setBookClosed] = useState(false);
  const [editingCover, setEditingCover] = useState(false);
  const [designMode, setDesignMode] = useState(false);
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [photoPickerOpen, setPhotoPickerOpen] = useState(false);
  const [photoPickerTargetPageId, setPhotoPickerTargetPageId] = useState<string | null>(null);
  const [photoPickerTargetSide, setPhotoPickerTargetSide] = useState<'left' | 'right' | null>(null);
  const [photoPickerTargetPos, setPhotoPickerTargetPos] = useState<{ x: number; y: number } | null>(null);
  const [quickAddMenu, setQuickAddMenu] = useState<{
    tripId: string;
    ctx: QuickAddPositionContext;
  } | null>(null);
  const [quickNoteModal, setQuickNoteModal] = useState<{
    tripId: string;
    pageId: string | null;
    side: 'left' | 'right';
    pos: { x: number; y: number };
  } | null>(null);
  const [quickNoteDraft, setQuickNoteDraft] = useState('');
  const [deletePageConfirm, setDeletePageConfirm] = useState<{
    tripId: string;
    pageId: string;
    elementCount: number;
  } | null>(null);
  const [lightboxPhoto, setLightboxPhoto] = useState<LightboxPhotoState | null>(null);
  const [flip, setFlip] = useState<FlipState | null>(null);

  // Keep onScratchCountry prop compatible without rendering foil badges inside Journal
  void onScratchCountry;

  // Close Quick Add context menu on outside pointerdown or Escape
  useEffect(() => {
    if (!quickAddMenu) return;
    const close = () => setQuickAddMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setQuickAddMenu(null);
    };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [quickAddMenu]);

  const single = containerSize.width < SINGLE_BREAKPOINT_PX;
  const isMobileToolbox = containerSize.width < MOBILE_TOOLBOX_BREAKPOINT_PX;

  const [currentIndex, setCurrentIndex] = useState<number>(() => {
    if (!initialTripId || !journal) return 0;
    const idx = findTripFirstPageIndex(pages, initialTripId);
    if (idx < 0) return 0;
    return clampPageIndex(idx, pages.length, single);
  });

  const appliedInitialTripRef = useRef<string | undefined>(
    initialTripId && journal && findTripFirstPageIndex(pages, initialTripId) >= 0
      ? initialTripId
      : undefined
  );
  const pagesRef = useRef(pages);
  pagesRef.current = pages;
  const prevPagesRef = useRef(pages);
  const flipTimerRef = useRef<number | null>(null);
  const flipRafRef = useRef<number | null>(null);
  const pagesElRef = useRef<HTMLDivElement | null>(null);
  const gestureActiveRef = useRef(false);
  const gestureBeforeDocRef = useRef<Map<string, JournalDocumentV1>>(new Map());
  const swipeStartRef = useRef<{
    x: number;
    y: number;
    pointerId: number;
  } | null>(null);
  const touchSwipeRef = useRef<{
    id: number;
    startX: number;
    startY: number;
    lockedHorizontal: boolean;
  } | null>(null);
  const swipedAtRef = useRef<number>(-Infinity);

  const clearFlipAnimation = useCallback(() => {
    if (flipTimerRef.current !== null) {
      window.clearTimeout(flipTimerRef.current);
      flipTimerRef.current = null;
    }
    if (flipRafRef.current !== null) {
      window.cancelAnimationFrame(flipRafRef.current);
      flipRafRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearFlipAnimation();
  }, [clearFlipAnimation]);

  // Keep currentIndex aligned when resizing or when page count changes.
  useEffect(() => {
    const prevPages = prevPagesRef.current;
    prevPagesRef.current = pages;

    setCurrentIndex((prev) => {
      const clamped = clampPageIndex(prev, pages.length, single);
      const prevPage = prevPages[prev];
      const anchorTripId =
        prevPage && 'tripId' in prevPage ? prevPage.tripId : null;
      if (!anchorTripId) return clamped;

      const nextPage = pages[clamped];
      if (nextPage && 'tripId' in nextPage && nextPage.tripId === anchorTripId) {
        return clamped;
      }

      const firstIdx = findTripFirstPageIndex(pages, anchorTripId);
      if (firstIdx < 0) return clamped;

      let lastIdx = firstIdx;
      for (let i = pages.length - 1; i >= firstIdx; i--) {
        const candidate = pages[i];
        if ('tripId' in candidate && candidate.tripId === anchorTripId) {
          lastIdx = i;
          break;
        }
      }

      if (clamped > lastIdx) {
        return clampPageIndex(lastIdx, pages.length, single);
      }
      return clampPageIndex(firstIdx, pages.length, single);
    });
  }, [pages, single]);

  // Jump straight to initialTripId once journal data loads, with no flip animation.
  useEffect(() => {
    if (!initialTripId) {
      appliedInitialTripRef.current = undefined;
      return;
    }
    if (!journal) return;
    if (appliedInitialTripRef.current === initialTripId) return;
    const idx = findTripFirstPageIndex(pages, initialTripId);
    if (idx >= 0) {
      appliedInitialTripRef.current = initialTripId;
      clearFlipAnimation();
      setFlip(null);
      setCurrentIndex(clampPageIndex(idx, pages.length, single));
    }
  }, [clearFlipAnimation, initialTripId, journal, pages, single]);

  // Cancel an in-progress flip if layout mode changes mid-turn.
  useEffect(() => {
    if (!flip) return;
    const expectedMode = single ? 'single' : 'spread';
    if (flip.mode !== expectedMode) {
      clearFlipAnimation();
      setCurrentIndex(clampPageIndex(flip.to, pages.length, single));
      setFlip(null);
    }
  }, [clearFlipAnimation, flip, pages.length, single]);

  const effectiveIndex = flip ? flip.to : currentIndex;

  const activePage = pages[effectiveIndex] ?? pages[0];
  const rightSpreadPage = !single ? pages[effectiveIndex + 1] : undefined;
  const activeTrip =
    activePage && 'tripIndex' in activePage
      ? trips[activePage.tripIndex]
      : undefined;

  const canEditActiveTrip = Boolean(
    activeTrip &&
      (activeTrip.activeChapter ? activeTrip.activeChapter.canEdit : true)
  );

  // Exit design mode automatically if navigating to Title/TOC or read-only chapter.
  useEffect(() => {
    if (!activeTrip || !canEditActiveTrip) {
      if (designMode) setDesignMode(false);
      setSelectedElementId(null);
      setEditingNoteId(null);
    }
  }, [activeTrip, canEditActiveTrip, designMode]);

  const activeDoc = useMemo(
    () => (activeTrip ? getDocument(activeTrip) : null),
    [activeTrip, getDocument, documentOverrides]
  );

  const showDesktopToolbox =
    !bookClosed &&
    designMode &&
    !isMobileToolbox &&
    Boolean(activeTrip && canEditActiveTrip);
  // Desktop Werkzeugkiste is a floating draggable overlay on the left — book keeps 100% available space!
  const availW = Math.max(0, containerSize.width - BOOK_MARGIN_PX * 2);
  const availH = Math.max(0, containerSize.height - BOOK_MARGIN_PX * 2);
  const rawScale = single
    ? 1
    : availW > 0 && availH > 0
      ? Math.min(availW / SPREAD_WIDTH, availH / SPREAD_HEIGHT)
      : availW > 0
        ? availW / SPREAD_WIDTH
        : 1;
  const scale = single ? 1 : Math.max(0.4, Math.round(rawScale * 10000) / 10000);
  const plateRenderScale = single ? 1 : Math.max(1, Math.round(scale * 4) / 4);
  const scaledWidth = Math.round(SPREAD_WIDTH * scale);
  const scaledHeight = Math.round(SPREAD_HEIGHT * scale);

  const flipTo = useCallback(
    (rawTarget: number) => {
      const target = clampPageIndex(rawTarget, pages.length, single);
      const origin = flip ? flip.to : currentIndex;
      if (target === origin) return;

      flushAllChapters();
      setSelectedElementId(null);
      setEditingNoteId(null);
      clearFlipAnimation();

      if (reducedMotion) {
        setFlip(null);
        setCurrentIndex(target);
        return;
      }

      const dir: 'next' | 'prev' = target > origin ? 'next' : 'prev';
      const mode: 'spread' | 'single' = single ? 'single' : 'spread';
      const durationMs = mode === 'spread' ? SPREAD_FLIP_MS : SINGLE_FLIP_MS;

      if (flip) {
        setCurrentIndex(origin);
      }

      setFlip({
        from: origin,
        to: target,
        dir,
        mode,
        started: false,
      });

      flipRafRef.current = window.requestAnimationFrame(() => {
        flipRafRef.current = window.requestAnimationFrame(() => {
          flipRafRef.current = null;
          setFlip((active) => (active ? { ...active, started: true } : active));
        });
      });

      flipTimerRef.current = window.setTimeout(() => {
        flipTimerRef.current = null;
        const maxIdx = Math.max(0, pagesRef.current.length - 1);
        const clamped = single
          ? Math.min(target, maxIdx)
          : Math.min(target, maxIdx - (maxIdx % 2));
        setCurrentIndex(Math.max(0, clamped));
        setFlip(null);
      }, durationMs);
    },
    [
      clearFlipAnimation,
      currentIndex,
      flip,
      flushAllChapters,
      pages.length,
      reducedMotion,
      single,
    ]
  );

  const stepForward = useCallback(() => {
    const step = single ? 1 : 2;
    flipTo(effectiveIndex + step);
  }, [effectiveIndex, flipTo, single]);

  const stepBackward = useCallback(() => {
    const step = single ? 1 : 2;
    flipTo(effectiveIndex - step);
  }, [effectiveIndex, flipTo, single]);

  const handleSelectTrip = useCallback(
    (tripId: string) => {
      const idx = findTripFirstPageIndex(pages, tripId);
      if (idx >= 0) {
        flipTo(idx);
      }
    },
    [flipTo, pages]
  );

  const shouldSuppressClick = useCallback(() => {
    return performance.now() - swipedAtRef.current < POST_SWIPE_SUPPRESS_MS;
  }, []);

  // Resolve preferred target page ID for toolbox click-to-place or Quick Add
  const getPreferredChapterPage = useCallback(() => {
    if (!activeTrip) return null;
    const candidates: JournalPage[] = [];
    if (rightSpreadPage && rightSpreadPage.kind === 'chapter-page') {
      candidates.push(rightSpreadPage);
    }
    if (activePage && activePage.kind === 'chapter-page') {
      candidates.push(activePage);
    }
    if (selectedElementId) {
      const selectedPage = candidates.find(
        (p) =>
          p.kind === 'chapter-page' &&
          p.pageDoc.elements.some((el) => el.id === selectedElementId)
      );
      if (selectedPage && selectedPage.kind === 'chapter-page') {
        return selectedPage.pageDoc;
      }
    }
    const first = candidates[0];
    return first && first.kind === 'chapter-page' ? first.pageDoc : null;
  }, [activePage, activeTrip, rightSpreadPage, selectedElementId]);

  const handleMutatePageElements = useCallback(
    (
      tripId: string,
      pageId: string,
      updater: (elements: readonly JournalElement[]) => JournalElement[],
      options?: { recordHistory?: boolean; immediate?: boolean }
    ) => {
      updateDocument(
        tripId,
        (doc) => ({
          ...doc,
          pages: doc.pages.map((p) =>
            p.id === pageId ? { ...p, elements: updater(p.elements) } : p
          ),
        }),
        options
      );
    },
    [updateDocument]
  );

  const handleGestureStart = useCallback(
    (tripId: string) => {
      gestureActiveRef.current = true;
      const trip = trips.find((tr) => tr.tripId === tripId);
      if (trip) {
        gestureBeforeDocRef.current.set(tripId, getDocument(trip));
      }
    },
    [getDocument, trips]
  );

  const handleGestureEnd = useCallback(
    (tripId: string) => {
      gestureActiveRef.current = false;
      const beforeDoc = gestureBeforeDocRef.current.get(tripId);
      gestureBeforeDocRef.current.delete(tripId);
      if (beforeDoc) {
        commitHistorySnapshot(tripId, beforeDoc);
      }
    },
    [commitHistorySnapshot]
  );

  const placeToolOnPage = useCallback(
    (
      tripId: string,
      pageId: string,
      payload: JournalToolDropPayload,
      dropPosPct?: { x: number; y: number }
    ) => {
      if (payload.type === 'photo') {
        setPhotoPickerTargetPageId(pageId);
        setPhotoPickerTargetSide(null);
        setPhotoPickerTargetPos(dropPosPct ?? null);
        setPhotoPickerOpen(true);
        return;
      }

      let createdId: string | null = null;
      let createdIsNote = false;

      updateDocument(tripId, (doc) => {
        if (payload.type === 'map' && countElementsByType(doc, 'map') >= 1) {
          return doc;
        }
        if (payload.type === 'stamp' && countElementsByType(doc, 'stamp') >= 1) {
          return doc;
        }
        const pageIdx = doc.pages.findIndex((p) => p.id === pageId);
        if (pageIdx < 0) return doc;
        const page = doc.pages[pageIdx];
        if (page.elements.length >= MAX_ELEMENTS_PER_PAGE) return doc;

        const el = createDefaultElement(payload.type, page, {
          x: dropPosPct?.x,
          y: dropPosPct?.y,
          scope: payload.scope,
          dayId: payload.dayId,
          dayNumber: payload.dayNumber,
          stickerId: payload.stickerId,
          colorVariant: payload.colorVariant,
          variant: payload.noteVariant,
          stickyColor: payload.stickyColor,
        });
        createdId = el.id;
        createdIsNote = el.type === 'note';

        return {
          ...doc,
          pages: doc.pages.map((p, idx) =>
            idx === pageIdx ? { ...p, elements: [...p.elements, el] } : p
          ),
        };
      });

      if (createdId) {
        setSelectedElementId(createdId);
        if (createdIsNote) {
          setEditingNoteId(createdId);
        } else {
          setEditingNoteId(null);
        }
      }
    },
    [updateDocument]
  );

  // Move / resize an element smoothly across the center spine of an open 2-page spread
  const handleMoveElementAcrossSpread = useCallback(
    (
      tripId: string,
      leftPageId: string,
      rightPageId: string | null,
      fromPageId: string,
      targetSide: 'left' | 'right',
      nextElement: JournalElement,
      options?: { recordHistory?: boolean; immediate?: boolean }
    ) => {
      updateDocument(
        tripId,
        (doc) => {
          const leftIdx = doc.pages.findIndex((p) => p.id === leftPageId);
          if (leftIdx < 0) return doc;

          let nextPages = [...doc.pages];
          let resolvedRightIdx = rightPageId
            ? nextPages.findIndex((p) => p.id === rightPageId)
            : leftIdx + 1;

          // If dragging onto a chapter-padding right leaf, auto-create the right page cleanly
          if (
            targetSide === 'right' &&
            (resolvedRightIdx < 0 || resolvedRightIdx >= nextPages.length)
          ) {
            if (nextPages.length >= MAX_PAGES) return doc;
            const createdRight = {
              id: createClientId('page'),
              dayId: null,
              dayNumber: null,
              elements: [],
            };
            nextPages.splice(leftIdx + 1, 0, createdRight);
            resolvedRightIdx = leftIdx + 1;
          }

          const targetPageIdx = targetSide === 'right' ? resolvedRightIdx : leftIdx;
          const targetPage = nextPages[targetPageIdx];
          if (!targetPage) return doc;

          // Same page update
          if (targetPage.id === fromPageId) {
            nextPages = nextPages.map((p, idx) =>
              idx === targetPageIdx
                ? {
                    ...p,
                    elements: p.elements.map((el) =>
                      el.id === nextElement.id ? nextElement : el
                    ),
                  }
                : p
            );
            return { ...doc, pages: nextPages };
          }

          // Cross-fold transfer from leftPage <-> rightPage
          if (targetPage.elements.length >= MAX_ELEMENTS_PER_PAGE) return doc;
          const nextZIndex =
            targetPage.elements.reduce((max, el) => Math.max(max, el.zIndex), 0) + 1;
          const transferred: JournalElement = { ...nextElement, zIndex: nextZIndex };

          nextPages = nextPages.map((p, idx) => {
            if (p.id === fromPageId) {
              return {
                ...p,
                elements: p.elements.filter((el) => el.id !== nextElement.id),
              };
            }
            if (idx === targetPageIdx) {
              return {
                ...p,
                elements: [
                  ...p.elements.filter((el) => el.id !== nextElement.id),
                  transferred,
                ],
              };
            }
            return p;
          });

          return { ...doc, pages: nextPages };
        },
        options
      );
    },
    [updateDocument]
  );

  // Drop a tool anywhere on the left OR right half of a unified spread
  const handleDropToolOnSpread = useCallback(
    (
      tripId: string,
      leftPageId: string,
      rightPageId: string | null,
      targetSide: 'left' | 'right',
      payload: JournalToolDropPayload,
      dropPosPct: { x: number; y: number }
    ) => {
      if (payload.type === 'photo') {
        setPhotoPickerTargetPageId(targetSide === 'right' ? rightPageId : leftPageId);
        setPhotoPickerTargetSide(targetSide);
        setPhotoPickerTargetPos(dropPosPct);
        setPhotoPickerOpen(true);
        return;
      }

      if (targetSide === 'right' && !rightPageId) {
        // Materialize right page and place tool directly on it
        let createdId: string | null = null;
        let createdIsNote = false;
        updateDocument(tripId, (doc) => {
          if (doc.pages.length >= MAX_PAGES) return doc;
          if (payload.type === 'map' && countElementsByType(doc, 'map') >= 1) return doc;
          if (payload.type === 'stamp' && countElementsByType(doc, 'stamp') >= 1) return doc;
          const leftIdx = doc.pages.findIndex((p) => p.id === leftPageId);
          if (leftIdx < 0) return doc;
          const newPage = {
            id: createClientId('page'),
            dayId: null,
            dayNumber: null,
            elements: [] as JournalElement[],
          };
          const el = createDefaultElement(payload.type, newPage, {
            x: dropPosPct.x,
            y: dropPosPct.y,
            scope: payload.scope,
            dayId: payload.dayId,
            dayNumber: payload.dayNumber,
            stickerId: payload.stickerId,
            colorVariant: payload.colorVariant,
            variant: payload.noteVariant,
            stickyColor: payload.stickyColor,
          });
          newPage.elements = [el];
          createdId = el.id;
          createdIsNote = el.type === 'note';
          const nextPages = [...doc.pages];
          nextPages.splice(leftIdx + 1, 0, newPage);
          return { ...doc, pages: nextPages };
        });
        if (createdId) {
          setSelectedElementId(createdId);
          setEditingNoteId(createdIsNote ? createdId : null);
        }
        return;
      }

      const resolvedPageId = targetSide === 'right' && rightPageId ? rightPageId : leftPageId;
      placeToolOnPage(tripId, resolvedPageId, payload, dropPosPct);
    },
    [placeToolOnPage, updateDocument]
  );

  const handleDuplicateElement = useCallback(
    (tripId: string, pageId: string, elementId: string) => {
      let duplicatedId: string | null = null;
      updateDocument(tripId, (doc) => {
        const pageIdx = doc.pages.findIndex((p) => p.id === pageId);
        if (pageIdx < 0) return doc;
        const page = doc.pages[pageIdx];
        if (page.elements.length >= MAX_ELEMENTS_PER_PAGE) return doc;
        const target = page.elements.find((el) => el.id === elementId);
        if (!target) return doc;
        const copy = duplicateElement(target, page);
        if (!copy) return doc;
        duplicatedId = copy.id;
        return {
          ...doc,
          pages: doc.pages.map((p, idx) =>
            idx === pageIdx ? { ...p, elements: [...p.elements, copy] } : p
          ),
        };
      });
      if (duplicatedId) {
        setSelectedElementId(duplicatedId);
        setEditingNoteId(null);
      }
    },
    [updateDocument]
  );

  const handleAddToolFromToolbox = useCallback(
    (payload: JournalToolDropPayload) => {
      if (!activeTrip) return;
      const targetPage = getPreferredChapterPage();
      if (!targetPage) return;
      placeToolOnPage(activeTrip.tripId, targetPage.id, payload);
    },
    [activeTrip, getPreferredChapterPage, placeToolOnPage]
  );

  const handleAddBlankPage = useCallback(
    (tripId: string) => {
      updateDocument(tripId, (doc) => {
        if (doc.pages.length >= MAX_PAGES) return doc;
        const targetPage = getPreferredChapterPage();
        const insertAfter = targetPage
          ? doc.pages.findIndex((p) => p.id === targetPage.id)
          : doc.pages.length - 1;
        const newPage = {
          id: createClientId('page'),
          dayId: null,
          dayNumber: null,
          elements: [],
        };
        const nextPages = [...doc.pages];
        nextPages.splice(
          insertAfter >= 0 ? insertAfter + 1 : nextPages.length,
          0,
          newPage
        );
        return { ...doc, pages: nextPages };
      });
    },
    [getPreferredChapterPage, updateDocument]
  );

  const deletePageNow = useCallback(
    (tripId: string, pageId: string) => {
      updateDocument(tripId, (doc) => {
        if (doc.pages.length <= 1) return doc;
        return {
          ...doc,
          pages: doc.pages.filter((p) => p.id !== pageId),
        };
      });
      setSelectedElementId(null);
      setEditingNoteId(null);
    },
    [updateDocument]
  );

  const handleRequestDeletePage = useCallback(() => {
    if (!activeTrip || !activeDoc || activeDoc.pages.length <= 1) return;
    const targetPage = getPreferredChapterPage();
    if (!targetPage) return;
    if (targetPage.elements.length === 0) {
      deletePageNow(activeTrip.tripId, targetPage.id);
      return;
    }
    setDeletePageConfirm({
      tripId: activeTrip.tripId,
      pageId: targetPage.id,
      elementCount: targetPage.elements.length,
    });
  }, [activeDoc, activeTrip, deletePageNow, getPreferredChapterPage]);

  const placePhotoOnTarget = useCallback(
    (tripId: string, attachmentId: string, label?: string) => {
      if (photoPickerTargetSide === 'right' && !photoPickerTargetPageId) {
        // Materialize right page when dropping/adding photo onto padding side
        let created: JournalElement | null = null;
        const leftPageId =
          activePage && activePage.kind === 'chapter-page' ? activePage.pageDoc.id : null;
        updateDocument(
          tripId,
          (doc) => {
            if (doc.pages.length >= MAX_PAGES) return doc;
            const leftIdx = leftPageId
              ? doc.pages.findIndex((p) => p.id === leftPageId)
              : doc.pages.length - 1;
            const newPage = {
              id: createClientId('page'),
              dayId: null,
              dayNumber: null,
              elements: [] as JournalElement[],
            };
            const el = createDefaultElement('photo', newPage, {
              attachmentId,
              caption: label,
              frame: 'polaroid',
              x: photoPickerTargetPos?.x,
              y: photoPickerTargetPos?.y,
            });
            newPage.elements = [el];
            created = el;
            const nextPages = [...doc.pages];
            nextPages.splice(leftIdx >= 0 ? leftIdx + 1 : nextPages.length, 0, newPage);
            return { ...doc, pages: nextPages };
          },
          { recordHistory: true, immediate: true }
        );
        setPhotoPickerTargetSide(null);
        setPhotoPickerTargetPos(null);
        return created;
      }

      const el = addQuickPhoto(
        tripId,
        photoPickerTargetPageId,
        attachmentId,
        label,
        photoPickerTargetPos ?? undefined
      );
      setPhotoPickerTargetSide(null);
      setPhotoPickerTargetPos(null);
      return el;
    },
    [
      activePage,
      addQuickPhoto,
      photoPickerTargetPageId,
      photoPickerTargetPos,
      photoPickerTargetSide,
      updateDocument,
    ]
  );

  const handleRequestQuickAddAt = useCallback(
    (tripId: string, ctx: QuickAddPositionContext) => {
      if (designMode) return;
      setQuickAddMenu({ tripId, ctx });
    },
    [designMode]
  );

  const handleSubmitQuickNoteAtPosition = useCallback(() => {
    if (!quickNoteModal) return;
    const trimmed = quickNoteDraft.trim();
    if (!trimmed) return;

    if (quickNoteModal.side === 'right' && !quickNoteModal.pageId) {
      const leftPageId =
        activePage && activePage.kind === 'chapter-page' ? activePage.pageDoc.id : null;
      updateDocument(
        quickNoteModal.tripId,
        (doc) => {
          if (doc.pages.length >= MAX_PAGES) return doc;
          const leftIdx = leftPageId
            ? doc.pages.findIndex((p) => p.id === leftPageId)
            : doc.pages.length - 1;
          const newPage = {
            id: createClientId('page'),
            dayId: null,
            dayNumber: null,
            elements: [] as JournalElement[],
          };
          const el = createDefaultElement('note', newPage, {
            text: trimmed,
            x: quickNoteModal.pos.x,
            y: quickNoteModal.pos.y,
          });
          newPage.elements = [el];
          const nextPages = [...doc.pages];
          nextPages.splice(leftIdx >= 0 ? leftIdx + 1 : nextPages.length, 0, newPage);
          return { ...doc, pages: nextPages };
        },
        { recordHistory: true, immediate: true }
      );
    } else {
      addQuickNote(
        quickNoteModal.tripId,
        quickNoteModal.pageId,
        trimmed,
        undefined,
        quickNoteModal.pos
      );
    }

    setQuickNoteDraft('');
    setQuickNoteModal(null);
  }, [activePage, addQuickNote, quickNoteDraft, quickNoteModal, updateDocument]);

  // Keyboard shortcuts: page navigation + Design mode undo/redo/nudge/delete/escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (
        bookClosed ||
        lightboxPhoto !== null ||
        photoPickerOpen ||
        quickNoteModal !== null ||
        deletePageConfirm !== null
      ) {
        return;
      }

      const editable =
        isEditableElement(document.activeElement) || isEditableElement(e.target);

      if (
        document.activeElement instanceof HTMLElement &&
        document.activeElement.closest('[role="dialog"]')
      ) {
        return;
      }

      // Design mode undo / redo
      if (designMode && activeTrip && (e.metaKey || e.ctrlKey) && !e.altKey) {
        const keyLower = e.key.toLowerCase();
        if (keyLower === 'z' && !editable) {
          e.preventDefault();
          if (e.shiftKey) {
            redo(activeTrip.tripId);
          } else {
            undo(activeTrip.tripId);
          }
          return;
        }
        if (keyLower === 'y' && !editable) {
          e.preventDefault();
          redo(activeTrip.tripId);
          return;
        }
      }

      if (editable) return;

      if (e.key === 'Escape' && designMode) {
        if (editingNoteId) {
          setEditingNoteId(null);
          return;
        }
        if (selectedElementId) {
          setSelectedElementId(null);
          return;
        }
      }

      // Delete selected element
      if (
        designMode &&
        activeTrip &&
        selectedElementId &&
        (e.key === 'Delete' || e.key === 'Backspace')
      ) {
        const doc = getDocument(activeTrip);
        const ownerPage = doc.pages.find((p) =>
          p.elements.some((el) => el.id === selectedElementId)
        );
        const targetEl = ownerPage?.elements.find((el) => el.id === selectedElementId);
        if (ownerPage && targetEl && !targetEl.locked) {
          e.preventDefault();
          handleMutatePageElements(activeTrip.tripId, ownerPage.id, (els) =>
            els.filter((el) => el.id !== selectedElementId)
          );
          setSelectedElementId(null);
          setEditingNoteId(null);
        }
        return;
      }

      // Arrow nudge selected element in Design mode
      if (
        designMode &&
        activeTrip &&
        selectedElementId &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        (e.key === 'ArrowUp' ||
          e.key === 'ArrowDown' ||
          e.key === 'ArrowLeft' ||
          e.key === 'ArrowRight')
      ) {
        const doc = getDocument(activeTrip);
        const ownerPage = doc.pages.find((p) =>
          p.elements.some((el) => el.id === selectedElementId)
        );
        const targetEl = ownerPage?.elements.find((el) => el.id === selectedElementId);
        if (ownerPage && targetEl && !targetEl.locked) {
          e.preventDefault();
          const step = e.shiftKey ? 2 : 0.5;
          const dx =
            e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
          const dy =
            e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
          handleMutatePageElements(activeTrip.tripId, ownerPage.id, (els) =>
            els.map((el) =>
              el.id === selectedElementId ? applyDrag(el, dx, dy) : el
            )
          );
          return;
        }
      }

      // Page turn arrows when no element is selected
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      e.preventDefault();
      if (e.key === 'ArrowRight') {
        stepForward();
      } else {
        stepBackward();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeTrip,
    bookClosed,
    deletePageConfirm,
    designMode,
    editingNoteId,
    getDocument,
    handleMutatePageElements,
    lightboxPhoto,
    photoPickerOpen,
    quickNoteModal,
    redo,
    selectedElementId,
    stepBackward,
    stepForward,
    undo,
  ]);

  // Complete horizontal swipe
  const completeHorizontalSwipe = useCallback(
    (dx: number, dy: number) => {
      if (gestureActiveRef.current) return;
      if (Math.hypot(dx, dy) > DRAG_SUPPRESS_DISTANCE_PX) {
        swipedAtRef.current = performance.now();
      }
      if (
        Math.abs(dx) > SWIPE_MIN_DX &&
        Math.abs(dx) > Math.abs(dy) * SWIPE_DIRECTION_RATIO
      ) {
        if (
          document.activeElement instanceof HTMLElement &&
          document.activeElement.closest('.journal-pages')
        ) {
          document.activeElement.blur();
        }
        if (dx < 0) {
          stepForward();
        } else {
          stepBackward();
        }
      }
    },
    [stepBackward, stepForward]
  );

  const completeHorizontalSwipeRef = useRef(completeHorizontalSwipe);
  completeHorizontalSwipeRef.current = completeHorizontalSwipe;

  const finishSwipe = useCallback(
    (clientX: number, clientY: number, pointerId: number) => {
      const start = swipeStartRef.current;
      if (!start || start.pointerId !== pointerId) return;
      swipeStartRef.current = null;
      completeHorizontalSwipe(clientX - start.x, clientY - start.y);
    },
    [completeHorizontalSwipe]
  );

  useEffect(() => {
    const onWindowPointerUp = (e: PointerEvent) => {
      finishSwipe(e.clientX, e.clientY, e.pointerId);
    };
    const onWindowPointerCancel = (e: PointerEvent) => {
      if (swipeStartRef.current?.pointerId === e.pointerId) {
        swipeStartRef.current = null;
      }
    };
    window.addEventListener('pointerup', onWindowPointerUp);
    window.addEventListener('pointercancel', onWindowPointerCancel);
    return () => {
      window.removeEventListener('pointerup', onWindowPointerUp);
      window.removeEventListener('pointercancel', onWindowPointerCancel);
    };
  }, [finishSwipe]);

  // Native touch swipe (paused in Design mode when dragging/pinching elements)
  useEffect(() => {
    const pagesEl = pagesElRef.current;
    if (!pagesEl) return;

    const findTouch = (list: TouchList, id: number): Touch | null => {
      for (let i = 0; i < list.length; i++) {
        if (list[i].identifier === id) return list[i];
      }
      return null;
    };

    const onTouchStart = (e: TouchEvent) => {
      if (gestureActiveRef.current || e.touches.length !== 1) {
        touchSwipeRef.current = null;
        return;
      }
      const target = e.target as HTMLElement | null;
      if (
        target?.closest('.journal-corner') ||
        target?.closest('[data-element-type]') && designMode
      ) {
        touchSwipeRef.current = null;
        return;
      }
      const touch = e.touches[0];
      swipeStartRef.current = null;
      touchSwipeRef.current = {
        id: touch.identifier,
        startX: touch.clientX,
        startY: touch.clientY,
        lockedHorizontal: false,
      };
    };

    const onTouchMove = (e: TouchEvent) => {
      const state = touchSwipeRef.current;
      if (!state || gestureActiveRef.current) return;
      if (e.touches.length !== 1) {
        touchSwipeRef.current = null;
        return;
      }
      const touch = findTouch(e.touches, state.id);
      if (!touch) return;
      const dx = touch.clientX - state.startX;
      const dy = touch.clientY - state.startY;
      if (
        !state.lockedHorizontal &&
        Math.abs(dx) > DRAG_SUPPRESS_DISTANCE_PX &&
        Math.abs(dx) > Math.abs(dy) * 1.2
      ) {
        state.lockedHorizontal = true;
      }
      if (state.lockedHorizontal && e.cancelable) {
        e.preventDefault();
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      const state = touchSwipeRef.current;
      if (!state) return;
      const touch = findTouch(e.changedTouches, state.id);
      if (!touch) return;
      touchSwipeRef.current = null;
      completeHorizontalSwipeRef.current(
        touch.clientX - state.startX,
        touch.clientY - state.startY
      );
    };

    const onTouchCancel = (e: TouchEvent) => {
      const state = touchSwipeRef.current;
      if (!state) return;
      if (findTouch(e.changedTouches, state.id)) {
        touchSwipeRef.current = null;
      }
    };

    pagesEl.addEventListener('touchstart', onTouchStart, { passive: true });
    pagesEl.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchCancel, { passive: true });
    return () => {
      pagesEl.removeEventListener('touchstart', onTouchStart);
      pagesEl.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchCancel);
    };
  }, [designMode, isLoading, isError]);

  const handlePagesPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (gestureActiveRef.current) return;
      if (e.pointerType === 'touch' && touchSwipeRef.current !== null) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('.journal-corner')) return;
      if (designMode && target?.closest('[data-element-type]')) return;
      if (
        e.pointerType === 'mouse' &&
        target?.closest('textarea, input, [contenteditable="true"]')
      ) {
        return;
      }
      swipeStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        pointerId: e.pointerId,
      };
    },
    [designMode]
  );

  const handlePagesPointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      finishSwipe(e.clientX, e.clientY, e.pointerId);
    },
    [finishSwipe]
  );

  const handlePagesPointerCancel = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (swipeStartRef.current?.pointerId === e.pointerId) {
        swipeStartRef.current = null;
      }
    },
    []
  );

  const handleOpenLightbox = useCallback(
    (image: JournalImageDto, tripTitle: string) => {
      setLightboxPhoto({ image, tripTitle });
    },
    []
  );

  const positionText = useMemo(() => {
    if (!activePage) return '';
    if (
      activePage.kind === 'title' ||
      activePage.kind === 'toc' ||
      !activeTrip
    ) {
      return t('atlas.journal.positionContents');
    }
    return t('atlas.journal.positionPage', {
      trip: activeTrip.title,
      page: activePage.pageNumber,
      total: pages.length,
    });
  }, [activePage, activeTrip, pages.length, t]);

  const canPrev = effectiveIndex > 0;
  const canNext = single
    ? effectiveIndex < pages.length - 1
    : effectiveIndex + 2 < pages.length;

  const activeSaveStatus = activeTrip
    ? saveStatusByTrip.get(activeTrip.tripId)
    : undefined;
  const activeConflict = activeTrip
    ? conflictByTrip.get(activeTrip.tripId)
    : undefined;

  const preferredChapterPage = getPreferredChapterPage();
  const canDeleteCurrentPage = Boolean(
    activeDoc && preferredChapterPage && activeDoc.pages.length > 1
  );

  const photoUploadOwner: PhotoUploadOwner | undefined = useMemo(() => {
    if (!activeTrip) return undefined;
    if (preferredChapterPage?.dayId) {
      return { ownerType: 'Day', ownerId: preferredChapterPage.dayId };
    }
    return { ownerType: 'Trip', ownerId: activeTrip.tripId };
  }, [activeTrip, preferredChapterPage?.dayId]);

  if (isLoading) {
    return (
      <div className="w-full flex flex-col items-center justify-center gap-3 py-12 px-4">
        <div className="h-12 w-12 rounded-full bg-[var(--route-primary-soft)] text-[var(--route-ink)] inline-flex items-center justify-center">
          <BookOpen className="h-6 w-6" aria-hidden="true" />
        </div>
        <p className="text-sm font-medium text-[var(--ink-secondary)]">
          {t('atlas.journal.loading')}
        </p>
        <Skeleton className="h-2.5 w-44 rounded-full" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="w-full flex items-center justify-center p-6">
        <div className="max-w-sm w-full rounded-[var(--radius-card)] bg-[var(--surface)] border border-[var(--border-subtle)] shadow-[var(--elevation-card)] p-6 text-center space-y-3">
          <div className="mx-auto h-11 w-11 rounded-full bg-[var(--danger-soft)] text-[var(--danger)] inline-flex items-center justify-center">
            <AlertCircle className="h-5 w-5" aria-hidden="true" />
          </div>
          <p className="text-sm font-semibold text-[var(--ink-primary)]">
            {t('atlas.journal.loadError')}
          </p>
          <Button variant="primary" size="sm" onClick={retry}>
            {t('atlas.retry')}
          </Button>
        </div>
      </div>
    );
  }

  const staticLeftIndex =
    !single && flip
      ? flip.dir === 'next'
        ? flip.from
        : flip.to
      : currentIndex;
  const staticRightIndex =
    !single && flip
      ? flip.dir === 'next'
        ? flip.to + 1
        : flip.from + 1
      : currentIndex + 1;
  const staticSingleIndex =
    single && flip
      ? flip.dir === 'next'
        ? flip.to
        : flip.from
      : currentIndex;

  const renderPage = (pageIndex: number, isInteractive: boolean) => {
    const page = pages[pageIndex];
    if (!page) return null;
    return (
      <JournalPageContent
        page={page}
        trips={trips}
        pages={pages}
        cover={cover}
        dataset={dataset}
        scratchedCount={scratchedCount}
        isDark={isDark}
        locale={locale}
        single={single}
        renderScale={plateRenderScale}
        isInteractive={isInteractive}
        designMode={designMode}
        selectedElementId={selectedElementId}
        editingNoteId={editingNoteId}
        onSelectElement={setSelectedElementId}
        onSetEditingNoteId={setEditingNoteId}
        onMutatePageElements={handleMutatePageElements}
        onDuplicateElement={handleDuplicateElement}
        onRequestQuickAddAt={handleRequestQuickAddAt}
        onGestureStart={handleGestureStart}
        onGestureEnd={handleGestureEnd}
        onDropTool={placeToolOnPage}
        onAddBlankPage={handleAddBlankPage}
        onSelectTrip={handleSelectTrip}
        onOpenLightbox={handleOpenLightbox}
        onBackToMap={onBackToMap}
        shouldSuppressClick={shouldSuppressClick}
      />
    );
  };

  // Determine whether the current open desktop spread renders a unified chapter canvas
  const leftSpreadPageObj = !single ? pages[staticLeftIndex] : undefined;
  const rightSpreadPageObj = !single ? pages[staticRightIndex] : undefined;
  const unifiedSpreadTrip =
    !single &&
    !flip &&
    leftSpreadPageObj &&
    leftSpreadPageObj.kind === 'chapter-page' &&
    (!rightSpreadPageObj ||
      ((rightSpreadPageObj.kind === 'chapter-page' ||
        rightSpreadPageObj.kind === 'chapter-padding') &&
        rightSpreadPageObj.tripId === leftSpreadPageObj.tripId))
      ? trips[leftSpreadPageObj.tripIndex]
      : undefined;

  const shareTargetTrip = activeTrip ?? trips[0] ?? null;

  return (
    <div className="w-full h-full flex-1 min-h-0 flex flex-col">
      {/* Centered top action toolbar above the book */}
      <div
        data-testid="journal-toolbar"
        className="w-full shrink-0 px-3 py-1.5 grid grid-cols-[1fr_auto_1fr] items-center gap-2 max-w-[1360px] mx-auto"
      >
        {/* Left status slot (save indicator / mobile title) */}
        <div className="flex items-center gap-2 min-w-0">
          {!bookClosed && activeTrip && (
            <>
              {single && (
                <span className="text-xs font-semibold text-[var(--ink-primary)] truncate">
                  {activeTrip.title}
                </span>
              )}
              {activeSaveStatus === 'saving' && (
                <span className="text-[11px] text-[var(--ink-muted)] shrink-0">
                  {t('atlas.journal.saving')}
                </span>
              )}
              {activeSaveStatus === 'saved' && (
                <span className="text-[11px] text-[var(--route-ink)] shrink-0">
                  {t('atlas.journal.saved')}
                </span>
              )}
              {activeSaveStatus === 'error' && (
                <button
                  type="button"
                  onClick={() => flushChapter(activeTrip.tripId)}
                  className="text-[11px] font-semibold text-[var(--danger-ink)] hover:underline cursor-pointer shrink-0"
                >
                  {t('atlas.retry')}
                </button>
              )}
            </>
          )}
        </div>

        {/* Centered primary actions */}
        <div className="flex items-center justify-center gap-1.5 flex-wrap">
          {bookClosed ? (
            <>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setBookClosed(false);
                  setEditingCover(false);
                }}
                className="h-8 rounded-full px-3 text-xs gap-1.5"
              >
                <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('atlas.journal.openBook')}</span>
              </Button>
              <Button
                type="button"
                variant={editingCover ? 'primary' : 'secondary'}
                size="sm"
                onClick={() => setEditingCover((prev) => !prev)}
                className="h-8 rounded-full px-3 text-xs gap-1.5"
              >
                <Palette className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {editingCover
                    ? t('atlas.journal.cover.editingActive')
                    : t('atlas.journal.cover.editButton')}
                </span>
              </Button>
              {shareTargetTrip && (
                <JournalChapterSettingsPopover
                  trip={shareTargetTrip}
                  onUpdateSettings={updateSettings}
                  onChooseMembership={updateMembership}
                />
              )}
            </>
          ) : (
            <>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  flushAllChapters();
                  setDesignMode(false);
                  setSelectedElementId(null);
                  setEditingNoteId(null);
                  setQuickAddMenu(null);
                  setBookClosed(true);
                  setEditingCover(false);
                }}
                className="h-8 rounded-full px-3 text-xs gap-1.5"
              >
                <Book className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">{t('atlas.journal.closeBook')}</span>
              </Button>

              {activeTrip && canEditActiveTrip && !designMode && (
                <>
                  <JournalQuickAdd
                    trip={activeTrip}
                    onAddNote={(text) => {
                      addQuickNote(
                        activeTrip.tripId,
                        preferredChapterPage?.id ?? null,
                        text
                      );
                    }}
                    onOpenPhotoPicker={() => {
                      setPhotoPickerTargetPageId(preferredChapterPage?.id ?? null);
                      setPhotoPickerTargetSide(null);
                      setPhotoPickerTargetPos(null);
                      setPhotoPickerOpen(true);
                    }}
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setQuickAddMenu(null);
                      setDesignMode(true);
                    }}
                    className="h-8 rounded-full px-3 text-xs gap-1.5"
                  >
                    <Paintbrush className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t('atlas.journal.designButton')}</span>
                  </Button>
                </>
              )}

              {activeTrip && canEditActiveTrip && designMode && (
                <>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={!canUndoTrip(activeTrip.tripId)}
                    aria-label={t('atlas.journal.undo')}
                    title={t('atlas.journal.undo')}
                    onClick={() => undo(activeTrip.tripId)}
                    className="h-8 w-8 p-0 rounded-full"
                  >
                    <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={!canRedoTrip(activeTrip.tripId)}
                    aria-label={t('atlas.journal.redo')}
                    title={t('atlas.journal.redo')}
                    onClick={() => redo(activeTrip.tripId)}
                    className="h-8 w-8 p-0 rounded-full"
                  >
                    <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      flushChapter(activeTrip.tripId);
                      setDesignMode(false);
                      setSelectedElementId(null);
                      setEditingNoteId(null);
                    }}
                    className="h-8 rounded-full px-3 text-xs gap-1.5"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t('atlas.journal.done')}</span>
                  </Button>
                </>
              )}

              {activeTrip && (
                <JournalChapterSettingsPopover
                  trip={activeTrip}
                  onUpdateSettings={updateSettings}
                  onChooseMembership={updateMembership}
                />
              )}
            </>
          )}
        </div>

        {/* Right balancer slot */}
        <div className="flex items-center justify-end min-w-0" />
      </div>

      {/* Inline Editor Opt-In & Conflict banners */}
      {!bookClosed && activeTrip && (
        <div className="w-full shrink-0 px-3 max-w-[1040px] mx-auto space-y-1.5">
          <JournalEditorOptInBanner
            trip={activeTrip}
            onChooseMembership={updateMembership}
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

      {/* Closed Hardcover Book OR Open Spread Book */}
      {bookClosed ? (
        <JournalBookCover
          cover={cover}
          trips={trips}
          scratchedCount={scratchedCount}
          editingCover={editingCover}
          isMobile={isMobileToolbox}
          onOpenBook={() => {
            setBookClosed(false);
            setEditingCover(false);
          }}
          onCloseEditor={() => setEditingCover(false)}
          onChangeCover={saveCover}
        />
      ) : (
        <>
          {/* Main book stage + floating draggable left Werkzeugkiste overlay */}
          <div
            ref={fitRef}
            className="journal-fit relative flex-1 min-h-0 flex items-center justify-center px-2"
            data-testid="journal-fit"
          >
            {/* Desktop floating draggable LEFT Werkzeugkiste overlay (never shifts book) */}
            {showDesktopToolbox && activeTrip && activeDoc && (
              <JournalToolbox
                trip={activeTrip}
                doc={activeDoc}
                isMobile={false}
                canAddBlankPage={activeDoc.pages.length < MAX_PAGES}
                canDeletePage={canDeleteCurrentPage}
                onAddTool={handleAddToolFromToolbox}
                onOpenPhotoPicker={() => {
                  setPhotoPickerTargetPageId(preferredChapterPage?.id ?? null);
                  setPhotoPickerTargetSide(null);
                  setPhotoPickerTargetPos(null);
                  setPhotoPickerOpen(true);
                }}
                onAddBlankPage={() => handleAddBlankPage(activeTrip.tripId)}
                onDeletePage={handleRequestDeletePage}
              />
            )}

            <div
              className="journal-scale-box shrink-0"
              data-testid="journal-scale-box"
              style={
                single
                  ? { width: '100%', height: '100%' }
                  : { width: scaledWidth, height: scaledHeight }
              }
            >
              <section
                aria-label={t('atlas.journal.bookAriaLabel')}
                data-testid="journal-book"
                data-mode={single ? 'single' : 'spread'}
                data-scale={String(scale)}
                className={cn(
                  'journal-book',
                  single ? 'journal-book-single' : 'journal-book-spread'
                )}
                style={
                  !single && scale !== 1
                    ? { transform: `scale(${scale})` }
                    : undefined
                }
              >
                {!single && <div className="journal-ribbon" aria-hidden="true" />}

                <div
                  ref={pagesElRef}
                  className="journal-pages"
                  data-testid="journal-pages"
                  onPointerDown={handlePagesPointerDown}
                  onPointerUp={handlePagesPointerUp}
                  onPointerCancel={handlePagesPointerCancel}
                >
                  {!single && (
                    <div className="journal-deck journal-deck-left" aria-hidden="true" />
                  )}
                  <div className="journal-deck journal-deck-right" aria-hidden="true" />
                  <div className="journal-deck journal-deck-bottom" aria-hidden="true" />

                  {single ? (
                    <div className="journal-leaf journal-leaf-single">
                      {renderPage(staticSingleIndex, !flip)}
                    </div>
                  ) : unifiedSpreadTrip && leftSpreadPageObj?.kind === 'chapter-page' ? (
                    <>
                      <div className="journal-leaf journal-leaf-left" aria-hidden="true" />
                      <div className="journal-leaf journal-leaf-right" aria-hidden="true" />
                      <div className="journal-spine-line" aria-hidden="true" />
                      <JournalCanvasPage
                        trip={unifiedSpreadTrip}
                        pageDoc={leftSpreadPageObj.pageDoc}
                        rightPageDoc={
                          rightSpreadPageObj?.kind === 'chapter-page'
                            ? rightSpreadPageObj.pageDoc
                            : null
                        }
                        isSpreadUnified={true}
                        isRightChapterOpener={
                          rightSpreadPageObj?.kind === 'chapter-page'
                            ? rightSpreadPageObj.isChapterOpenerRight
                            : false
                        }
                        isRightPadding={
                          !rightSpreadPageObj ||
                          rightSpreadPageObj.kind === 'chapter-padding'
                        }
                        leftPageNumber={leftSpreadPageObj.pageNumber}
                        rightPageNumber={rightSpreadPageObj?.pageNumber}
                        dataset={dataset}
                        isDark={isDark}
                        locale={locale}
                        renderScale={plateRenderScale}
                        isInteractive={true}
                        readOnly={
                          unifiedSpreadTrip.activeChapter
                            ? !unifiedSpreadTrip.activeChapter.canEdit
                            : false
                        }
                        designMode={designMode && canEditActiveTrip}
                        selectedElementId={selectedElementId}
                        editingNoteId={editingNoteId}
                        onSelectElement={setSelectedElementId}
                        onSetEditingNoteId={setEditingNoteId}
                        onMutatePageElements={(pageId, updater, opts) =>
                          handleMutatePageElements(
                            unifiedSpreadTrip.tripId,
                            pageId,
                            updater,
                            opts
                          )
                        }
                        onMoveElementAcrossSpread={(
                          fromPageId,
                          targetSide,
                          nextEl,
                          opts
                        ) =>
                          handleMoveElementAcrossSpread(
                            unifiedSpreadTrip.tripId,
                            leftSpreadPageObj.pageDoc.id,
                            rightSpreadPageObj?.kind === 'chapter-page'
                              ? rightSpreadPageObj.pageDoc.id
                              : null,
                            fromPageId,
                            targetSide,
                            nextEl,
                            opts
                          )
                        }
                        onDuplicateElement={(pageId, elementId) =>
                          handleDuplicateElement(
                            unifiedSpreadTrip.tripId,
                            pageId,
                            elementId
                          )
                        }
                        onGestureStart={() =>
                          handleGestureStart(unifiedSpreadTrip.tripId)
                        }
                        onGestureEnd={() =>
                          handleGestureEnd(unifiedSpreadTrip.tripId)
                        }
                        onDropToolOnSpread={(targetSide, payload, dropPosPct) =>
                          handleDropToolOnSpread(
                            unifiedSpreadTrip.tripId,
                            leftSpreadPageObj.pageDoc.id,
                            rightSpreadPageObj?.kind === 'chapter-page'
                              ? rightSpreadPageObj.pageDoc.id
                              : null,
                            targetSide,
                            payload,
                            dropPosPct
                          )
                        }
                        onAddBlankPage={() =>
                          handleAddBlankPage(unifiedSpreadTrip.tripId)
                        }
                        onRequestQuickAddAt={(ctx) =>
                          handleRequestQuickAddAt(unifiedSpreadTrip.tripId, ctx)
                        }
                        onOpenLightbox={handleOpenLightbox}
                        shouldSuppressClick={shouldSuppressClick}
                      />
                    </>
                  ) : (
                    <>
                      <div className="journal-leaf journal-leaf-left">
                        {renderPage(staticLeftIndex, !flip)}
                      </div>
                      <div className="journal-leaf journal-leaf-right">
                        {renderPage(staticRightIndex, !flip)}
                      </div>
                      <div className="journal-spine-line" aria-hidden="true" />
                    </>
                  )}

                  {canPrev && (
                    <button
                      type="button"
                      aria-label={t('atlas.journal.prevPage')}
                      onClick={stepBackward}
                      className="journal-corner journal-corner-prev"
                    />
                  )}
                  {canNext && (
                    <button
                      type="button"
                      aria-label={t('atlas.journal.nextPage')}
                      onClick={stepForward}
                      className="journal-corner journal-corner-next"
                    />
                  )}

                  {flip && (
                    <div
                      key={`cast-${flip.from}-${flip.to}-${flip.dir}`}
                      aria-hidden="true"
                      data-testid="journal-flip-cast"
                      className={cn(
                        'journal-flip-cast',
                        flip.mode === 'spread'
                          ? flip.dir === 'next'
                            ? 'journal-flip-cast-spread-next'
                            : 'journal-flip-cast-spread-prev'
                          : flip.dir === 'next'
                            ? 'journal-flip-cast-solo-next'
                            : 'journal-flip-cast-solo-prev',
                        flip.started && 'journal-flip-cast-active'
                      )}
                    />
                  )}

                  {flip && flip.mode === 'spread' && (
                    <div
                      key={`${flip.from}-${flip.to}-${flip.dir}`}
                      aria-hidden="true"
                      data-testid="journal-turning-flap"
                      className={cn(
                        'journal-flap',
                        flip.dir === 'next'
                          ? 'journal-flap-spread-next'
                          : 'journal-flap-spread-prev',
                        flip.started && 'journal-flap-turned'
                      )}
                    >
                      <div
                        className={cn(
                          'journal-flap-face',
                          flip.dir === 'next'
                            ? 'journal-leaf-right'
                            : 'journal-leaf-left'
                        )}
                      >
                        {renderPage(
                          flip.dir === 'next' ? flip.from + 1 : flip.from,
                          false
                        )}
                      </div>
                      <div
                        className={cn(
                          'journal-flap-face journal-flap-back',
                          flip.dir === 'next'
                            ? 'journal-leaf-left'
                            : 'journal-leaf-right'
                        )}
                      >
                        {renderPage(
                          flip.dir === 'next' ? flip.to : flip.to + 1,
                          false
                        )}
                      </div>
                    </div>
                  )}

                  {flip && flip.mode === 'single' && (
                    <div
                      key={`${flip.from}-${flip.to}-${flip.dir}`}
                      aria-hidden="true"
                      data-testid="journal-turning-flap"
                      className={cn(
                        'journal-flap journal-flap-solo',
                        flip.dir === 'next'
                          ? 'journal-flap-solo-next'
                          : 'journal-flap-solo-prev',
                        flip.started && 'journal-flap-turned'
                      )}
                    >
                      <div className="journal-flap-face journal-leaf-single">
                        {renderPage(
                          flip.dir === 'next' ? flip.from : flip.to,
                          false
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </section>
            </div>
          </div>

          {/* Bottom navigation bar with clear "Zum Index" jump button */}
          <div
            data-testid="journal-bottom-bar"
            className="w-full shrink-0 px-3 py-1.5 flex items-center justify-center gap-2"
          >
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={!canPrev}
              aria-label={t('atlas.journal.prevPage')}
              onClick={stepBackward}
              className="h-8 w-8 p-0 rounded-full"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </Button>

            {effectiveIndex > 0 && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                data-testid="journal-back-to-index"
                onClick={() => flipTo(0)}
                className="h-8 rounded-full px-3 text-xs gap-1.5"
              >
                <BookMarked className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('atlas.journal.backToIndex')}</span>
              </Button>
            )}

            <span className="text-[11px] font-medium text-[var(--ink-muted)] font-numeric tabular-nums px-1.5">
              {single
                ? `${effectiveIndex + 1} / ${pages.length}`
                : `${effectiveIndex + 1}–${Math.min(effectiveIndex + 2, pages.length)} / ${pages.length}`}
            </span>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={!canNext}
              aria-label={t('atlas.journal.nextPage')}
              onClick={stepForward}
              className="h-8 w-8 p-0 rounded-full"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>

          {/* Mobile collapsible bottom-sheet Werkzeugkiste */}
          {designMode && isMobileToolbox && activeTrip && activeDoc && canEditActiveTrip && (
            <JournalToolbox
              trip={activeTrip}
              doc={activeDoc}
              isMobile={true}
              canAddBlankPage={activeDoc.pages.length < MAX_PAGES}
              canDeletePage={canDeleteCurrentPage}
              onAddTool={handleAddToolFromToolbox}
              onOpenPhotoPicker={() => {
                setPhotoPickerTargetPageId(preferredChapterPage?.id ?? null);
                setPhotoPickerTargetSide(null);
                setPhotoPickerTargetPos(null);
                setPhotoPickerOpen(true);
              }}
              onAddBlankPage={() => handleAddBlankPage(activeTrip.tripId)}
              onDeletePage={handleRequestDeletePage}
            />
          )}
        </>
      )}

      {/* Right-click (Desktop) / Long-press (Mobile) Quick Add Context Menu outside Design Mode */}
      {quickAddMenu && !designMode && !bookClosed && (
        <div
          role="menu"
          data-testid="journal-quick-add-context-menu"
          onPointerDown={(e) => e.stopPropagation()}
          className="journal-context-menu fixed z-50 min-w-[196px] rounded-xl p-1.5 space-y-0.5"
          style={{
            left: `${Math.min(
              typeof window !== 'undefined' ? window.innerWidth - 216 : 400,
              Math.max(12, quickAddMenu.ctx.clientX)
            )}px`,
            top: `${Math.min(
              typeof window !== 'undefined' ? window.innerHeight - 120 : 400,
              Math.max(12, quickAddMenu.ctx.clientY)
            )}px`,
          }}
        >
          <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-muted)]">
            {t('atlas.journal.quickAddTitle')}
          </div>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              const target = quickAddMenu;
              setQuickAddMenu(null);
              setQuickNoteDraft('');
              setQuickNoteModal({
                tripId: target.tripId,
                pageId: target.ctx.pageId,
                side: target.ctx.side,
                pos: { x: target.ctx.x, y: target.ctx.y },
              });
            }}
            className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] cursor-pointer text-left"
          >
            <StickyNote className="h-3.5 w-3.5 text-[var(--walk-ink)]" aria-hidden="true" />
            <span>{t('atlas.journal.quickAddNoteHere')}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              const target = quickAddMenu;
              setQuickAddMenu(null);
              setPhotoPickerTargetPageId(target.ctx.pageId);
              setPhotoPickerTargetSide(target.ctx.side);
              setPhotoPickerTargetPos({ x: target.ctx.x, y: target.ctx.y });
              setPhotoPickerOpen(true);
            }}
            className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] cursor-pointer text-left"
          >
            <Camera className="h-3.5 w-3.5 text-[var(--route-ink)]" aria-hidden="true" />
            <span>{t('atlas.journal.quickAddPhotoHere')}</span>
          </button>
        </div>
      )}

      {/* Quick Note Dialog (triggered from context menu / long-press) */}
      <Dialog
        open={Boolean(quickNoteModal)}
        onOpenChange={(open) => {
          if (!open) setQuickNoteModal(null);
        }}
        title={t('atlas.journal.quickAddNoteHere')}
        size="sm"
      >
        <div className="space-y-3">
          <textarea
            value={quickNoteDraft}
            onChange={(e) => setQuickNoteDraft(e.target.value)}
            maxLength={MAX_NOTE_LENGTH}
            rows={4}
            autoFocus
            placeholder={t('atlas.journal.quickNotePlaceholder')}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--journal-paper)] px-3 py-2 text-xs text-[var(--ink-primary)] resize-none focus:outline-none focus:border-[var(--route-primary)]"
          />
          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setQuickNoteModal(null)}
            >
              {t('common.cancel')}
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={!quickNoteDraft.trim()}
              onClick={handleSubmitQuickNoteAtPosition}
            >
              {t('atlas.journal.addNoteSubmit')}
            </Button>
          </div>
        </div>
      </Dialog>

      {/* Delete Occupied Page Confirmation Dialog */}
      <Dialog
        open={Boolean(deletePageConfirm)}
        onOpenChange={(open) => {
          if (!open) setDeletePageConfirm(null);
        }}
        title={t('atlas.journal.deletePageConfirmTitle')}
        size="sm"
      >
        {deletePageConfirm && (
          <div className="space-y-4">
            <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
              {t('atlas.journal.deletePageConfirmBody', {
                count: deletePageConfirm.elementCount,
              })}
            </p>
            <div className="flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setDeletePageConfirm(null)}
              >
                {t('common.cancel')}
              </Button>
              <Button
                type="button"
                variant="danger"
                size="sm"
                onClick={() => {
                  const target = deletePageConfirm;
                  setDeletePageConfirm(null);
                  deletePageNow(target.tripId, target.pageId);
                }}
              >
                {t('atlas.journal.toolbox.deletePage')}
              </Button>
            </div>
          </div>
        )}
      </Dialog>

      {/* Screen-reader live announcement for page turns */}
      <p aria-live="polite" data-testid="journal-position" className="sr-only">
        {positionText}
      </p>

      {/* Trip Photo Picker & Upload dialog */}
      <JournalPhotoPickerDialog
        open={photoPickerOpen}
        onOpenChange={setPhotoPickerOpen}
        trip={activeTrip ?? null}
        uploadOwner={photoUploadOwner}
        isUploading={Boolean(
          activeTrip && uploadingTripId === activeTrip.tripId
        )}
        onUploadAndPlace={async (tripId, file, owner) => {
          const uploaded = await uploadPhoto(tripId, file, owner);
          if (uploaded) {
            const el = placePhotoOnTarget(tripId, uploaded.id, uploaded.label);
            if (el && designMode) {
              setSelectedElementId(el.id);
            }
            setPhotoPickerOpen(false);
          }
        }}
        onSelectExisting={(attachmentId, label) => {
          if (!activeTrip) return;
          const el = placePhotoOnTarget(activeTrip.tripId, attachmentId, label);
          if (el && designMode) {
            setSelectedElementId(el.id);
          }
        }}
      />

      {/* Photo lightbox dialog */}
      <Dialog
        open={Boolean(lightboxPhoto)}
        onOpenChange={(open) => {
          if (!open) setLightboxPhoto(null);
        }}
        title={lightboxPhoto?.image.label || lightboxPhoto?.tripTitle || ''}
        size="xl"
      >
        {lightboxPhoto && (
          <div className="atlas-image-frame bg-[var(--surface-inset)]">
            <img
              src={api.attachments.url(lightboxPhoto.image.id)}
              alt={lightboxPhoto.image.label || lightboxPhoto.tripTitle}
              className="w-full max-h-[72dvh] object-contain block mx-auto"
            />
          </div>
        )}
      </Dialog>
    </div>
  );
}

/* ============================================================================
 * Public Read-Only Hardcover Book (used by SharedTripViewer for /s/:token)
 * ========================================================================== */

export interface ReadOnlyJournalBookProps {
  sharedJournal: SharedJournalDto;
  shareToken: string;
  dataset: CountriesDataset;
  isDark: boolean;
  locale: string;
  reducedMotion?: boolean;
}

export function ReadOnlyJournalBook({
  sharedJournal,
  shareToken,
  dataset,
  isDark,
  locale,
  reducedMotion = false,
}: ReadOnlyJournalBookProps) {
  const { t } = useTranslation();
  const trip = useMemo(() => sharedJournalToTrip(sharedJournal), [sharedJournal]);
  const doc = useMemo(
    () => parseJournalDocument(sharedJournal.documentJson),
    [sharedJournal.documentJson]
  );
  const pages = useMemo(() => buildSingleChapterPages(trip, doc), [trip, doc]);
  const trips = useMemo(() => [trip], [trip]);

  const fitRef = useRef<HTMLDivElement | null>(null);
  const [containerSize, setContainerSize] = useState({
    width: typeof window === 'undefined' ? 1024 : Math.max(320, window.innerWidth),
    height:
      typeof window === 'undefined' ? 720 : Math.max(400, window.innerHeight - 80),
  });
  const [currentIndex, setCurrentIndex] = useState(0);
  const [lightboxPhoto, setLightboxPhoto] = useState<LightboxPhotoState | null>(null);

  useEffect(() => {
    const el = fitRef.current;
    if (!el) return;
    const update = (w: number, h: number) => {
      if (w > 0 && h > 0) setContainerSize({ width: w, height: h });
    };
    update(el.clientWidth, el.clientHeight);
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        update(entry.contentRect.width, entry.contentRect.height);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const single = containerSize.width < SINGLE_BREAKPOINT_PX;
  const availW = Math.max(0, containerSize.width - BOOK_MARGIN_PX * 2);
  const availH = Math.max(0, containerSize.height - BOOK_MARGIN_PX * 2);
  const rawScale = single
    ? 1
    : availW > 0 && availH > 0
      ? Math.min(availW / SPREAD_WIDTH, availH / SPREAD_HEIGHT)
      : 1;
  const scale = single ? 1 : Math.max(0.4, Math.round(rawScale * 10000) / 10000);
  const plateRenderScale = single ? 1 : Math.max(1, Math.round(scale * 4) / 4);
  const scaledWidth = Math.round(SPREAD_WIDTH * scale);
  const scaledHeight = Math.round(SPREAD_HEIGHT * scale);

  useEffect(() => {
    setCurrentIndex((prev) => clampPageIndex(prev, pages.length, single));
  }, [pages.length, single]);

  const stepForward = useCallback(() => {
    setCurrentIndex((prev) =>
      clampPageIndex(prev + (single ? 1 : 2), pages.length, single)
    );
  }, [pages.length, single]);

  const stepBackward = useCallback(() => {
    setCurrentIndex((prev) =>
      clampPageIndex(prev - (single ? 1 : 2), pages.length, single)
    );
  }, [pages.length, single]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (lightboxPhoto) return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepForward();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepBackward();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxPhoto, stepBackward, stepForward]);

  const canPrev = currentIndex > 0;
  const canNext = single
    ? currentIndex < pages.length - 1
    : currentIndex + 2 < pages.length;

  void reducedMotion;

  const renderPage = (idx: number) => {
    const page = pages[idx];
    if (!page) return null;
    return (
      <JournalPageContent
        page={page}
        trips={trips}
        pages={pages}
        dataset={dataset}
        scratchedCount={trip.countries.length}
        isDark={isDark}
        locale={locale}
        single={single}
        renderScale={plateRenderScale}
        isInteractive={true}
        readOnly={true}
        designMode={false}
        shareToken={shareToken}
        onOpenLightbox={(image, tripTitle) =>
          setLightboxPhoto({ image, tripTitle })
        }
      />
    );
  };

  return (
    <div
      className="flex-1 min-h-0 w-full flex flex-col items-center justify-center bg-[var(--canvas)] overflow-hidden p-0 md:p-4"
      style={{ backgroundImage: 'var(--contour-pattern)' }}
    >
      <div
        ref={fitRef}
        className="journal-fit flex-1 min-h-0 w-full flex items-center justify-center"
        data-testid="shared-journal-fit"
      >
        <div
          className="journal-scale-box shrink-0"
          style={
            single
              ? { width: '100%', height: '100%' }
              : { width: scaledWidth, height: scaledHeight }
          }
        >
          <section
            aria-label={t('atlas.journal.bookAriaLabel')}
            data-testid="shared-journal-book"
            data-mode={single ? 'single' : 'spread'}
            className={cn(
              'journal-book',
              single ? 'journal-book-single' : 'journal-book-spread'
            )}
            style={
              !single && scale !== 1
                ? { transform: `scale(${scale})` }
                : undefined
            }
          >
            {!single && <div className="journal-ribbon" aria-hidden="true" />}

            <div className="journal-pages">
              {!single && (
                <div className="journal-deck journal-deck-left" aria-hidden="true" />
              )}
              <div className="journal-deck journal-deck-right" aria-hidden="true" />
              <div className="journal-deck journal-deck-bottom" aria-hidden="true" />

              {single ? (
                <div className="journal-leaf journal-leaf-single">
                  {renderPage(currentIndex)}
                </div>
              ) : (() => {
                const leftPg = pages[currentIndex];
                const rightPg = pages[currentIndex + 1];
                if (leftPg?.kind === 'chapter-page') {
                  return (
                    <>
                      <div className="journal-leaf journal-leaf-left" aria-hidden="true" />
                      <div className="journal-leaf journal-leaf-right" aria-hidden="true" />
                      <div className="journal-spine-line" aria-hidden="true" />
                      <JournalCanvasPage
                        trip={trip}
                        pageDoc={leftPg.pageDoc}
                        rightPageDoc={
                          rightPg?.kind === 'chapter-page' ? rightPg.pageDoc : null
                        }
                        isSpreadUnified={true}
                        isRightChapterOpener={
                          rightPg?.kind === 'chapter-page'
                            ? rightPg.isChapterOpenerRight
                            : false
                        }
                        leftPageNumber={leftPg.pageNumber}
                        rightPageNumber={rightPg?.pageNumber}
                        dataset={dataset}
                        isDark={isDark}
                        locale={locale}
                        renderScale={plateRenderScale}
                        isInteractive={true}
                        readOnly={true}
                        designMode={false}
                        shareToken={shareToken}
                        onOpenLightbox={(image, tripTitle) =>
                          setLightboxPhoto({ image, tripTitle })
                        }
                      />
                    </>
                  );
                }
                return (
                  <>
                    <div className="journal-leaf journal-leaf-left">
                      {renderPage(currentIndex)}
                    </div>
                    <div className="journal-leaf journal-leaf-right">
                      {renderPage(currentIndex + 1)}
                    </div>
                    <div className="journal-spine-line" aria-hidden="true" />
                  </>
                );
              })()}

              {canPrev && (
                <button
                  type="button"
                  aria-label={t('atlas.journal.prevPage')}
                  onClick={stepBackward}
                  className="journal-corner journal-corner-prev"
                />
              )}
              {canNext && (
                <button
                  type="button"
                  aria-label={t('atlas.journal.nextPage')}
                  onClick={stepForward}
                  className="journal-corner journal-corner-next"
                />
              )}
            </div>
          </section>
        </div>
      </div>

      <Dialog
        open={Boolean(lightboxPhoto)}
        onOpenChange={(open) => {
          if (!open) setLightboxPhoto(null);
        }}
        title={lightboxPhoto?.image.label || lightboxPhoto?.tripTitle || ''}
        size="xl"
      >
        {lightboxPhoto && (
          <div className="atlas-image-frame bg-[var(--surface-inset)]">
            <img
              src={api.attachments.url(lightboxPhoto.image.id, shareToken)}
              alt={lightboxPhoto.image.label || lightboxPhoto.tripTitle}
              className="w-full max-h-[72dvh] object-contain block mx-auto"
            />
          </div>
        )}
      </Dialog>
    </div>
  );
}
