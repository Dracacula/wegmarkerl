import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertCircle, BookOpen } from 'lucide-react';
import { Button, Dialog, Skeleton } from '@/components/ui';
import { api } from '@/lib/api';
import type { JournalImageDto } from '@/lib/types';
import { cn } from '@/lib/utils';
import type { CountriesDataset } from './countriesData';
import {
  MAX_JOURNAL_NOTE_LENGTH,
  buildJournalPages,
  findTripFirstPageIndex,
} from './journalPagination';
import { JournalPageContent } from './JournalPageContent';
import { useJournal } from './useJournal';

const SINGLE_BREAKPOINT_PX = 720;
const BOOK_MARGIN_PX = 20;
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
    scratchedCount,
    draftNotes,
    saveStatusByTrip,
    uploadingTripId,
    isLoading,
    isError,
    retry,
    setNoteDraft,
    flushNote,
    flushAllNotes,
    uploadPhotos,
  } = useJournal();

  const pages = useMemo(
    () => buildJournalPages(trips, draftNotes),
    [trips, draftNotes]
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
      height: Math.max(400, window.innerHeight - 64),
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
          Math.max(400, window.innerHeight - 64)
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

  const single = containerSize.width < SINGLE_BREAKPOINT_PX;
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

  const [currentIndex, setCurrentIndex] = useState<number>(() => {
    if (!initialTripId || !journal) return 0;
    const idx = findTripFirstPageIndex(pages, initialTripId);
    if (idx < 0) return 0;
    return clampPageIndex(idx, pages.length, single);
  });

  const [flip, setFlip] = useState<FlipState | null>(null);
  const [noteSheetTripId, setNoteSheetTripId] = useState<string | null>(null);
  const [lightboxPhoto, setLightboxPhoto] = useState<LightboxPhotoState | null>(null);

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

  // Keep currentIndex aligned when resizing between spread/single or when page count changes,
  // anchoring to the currently viewed trip so shortening a note never jumps onto the next trip.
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

  const flipTo = useCallback(
    (rawTarget: number) => {
      const target = clampPageIndex(rawTarget, pages.length, single);
      const origin = flip ? flip.to : currentIndex;
      if (target === origin) return;

      flushAllNotes();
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
    [clearFlipAnimation, currentIndex, flip, flushAllNotes, pages.length, reducedMotion, single]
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

  // Keyboard ArrowLeft / ArrowRight navigation (ignored inside text fields or dialogs).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (noteSheetTripId !== null || lightboxPhoto !== null) {
        return;
      }
      if (isEditableElement(document.activeElement) || isEditableElement(e.target)) {
        return;
      }
      if (
        document.activeElement instanceof HTMLElement &&
        document.activeElement.closest('[role="dialog"]')
      ) {
        return;
      }

      e.preventDefault();
      if (e.key === 'ArrowRight') {
        stepForward();
      } else {
        stepBackward();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxPhoto, noteSheetTripId, stepBackward, stepForward]);

  // Complete horizontal swipe even if pointerup happens outside .journal-pages.
  const completeHorizontalSwipe = useCallback(
    (dx: number, dy: number) => {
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

  // Native TouchEvents with non-passive touchmove prevent mobile browsers from
  // stealing horizontal swipes started inside the notes <textarea> (which fires pointercancel).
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
      if (e.touches.length !== 1) {
        touchSwipeRef.current = null;
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target?.closest('.journal-corner')) {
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
      if (!state) return;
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
  }, [isLoading, isError]);

  const handlePagesPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerType === 'touch' && touchSwipeRef.current !== null) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('.journal-corner')) return;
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
    []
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

  const handleUploadPhotos = useCallback(
    (tripId: string, files: File[]) => {
      void uploadPhotos(tripId, files);
    },
    [uploadPhotos]
  );

  const activePage = pages[effectiveIndex] ?? pages[0];
  const activeTrip =
    activePage && 'tripIndex' in activePage
      ? trips[activePage.tripIndex]
      : undefined;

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

  const noteSheetTrip = useMemo(
    () =>
      noteSheetTripId
        ? trips.find((tr) => tr.tripId === noteSheetTripId) ?? null
        : null,
    [noteSheetTripId, trips]
  );
  const noteSheetValue = noteSheetTrip
    ? (draftNotes.get(noteSheetTrip.tripId) ?? noteSheetTrip.note)
    : '';
  const noteSheetStatus = noteSheetTrip
    ? saveStatusByTrip.get(noteSheetTrip.tripId)
    : undefined;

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

  // Resolve static leaf indices and turning flap faces.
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
        dataset={dataset}
        scratchedCount={scratchedCount}
        isDark={isDark}
        locale={locale}
        single={single}
        renderScale={plateRenderScale}
        isInteractive={isInteractive}
        draftNotes={draftNotes}
        saveStatusByTrip={saveStatusByTrip}
        uploadingTripId={uploadingTripId}
        onNoteChange={setNoteDraft}
        onNoteBlur={flushNote}
        onRetrySave={flushNote}
        onOpenNoteSheet={setNoteSheetTripId}
        onSelectTrip={handleSelectTrip}
        onScratchCountry={onScratchCountry}
        onUploadPhotos={handleUploadPhotos}
        onOpenLightbox={handleOpenLightbox}
        onBackToMap={onBackToMap}
        shouldSuppressClick={shouldSuppressClick}
      />
    );
  };

  return (
    <div className="w-full h-full flex-1 min-h-0 flex flex-col items-center justify-center">
      <div
        ref={fitRef}
        className="journal-fit"
        data-testid="journal-fit"
      >
        <div
          className="journal-scale-box"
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
            style={!single && scale !== 1 ? { transform: `scale(${scale})` } : undefined}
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
              {/* Stacked photo-album page-block deck edges */}
              {!single && (
                <div className="journal-deck journal-deck-left" aria-hidden="true" />
              )}
              <div className="journal-deck journal-deck-right" aria-hidden="true" />
              <div className="journal-deck journal-deck-bottom" aria-hidden="true" />

              {single ? (
                <div className="journal-leaf journal-leaf-single">
                  {renderPage(staticSingleIndex, !flip)}
                </div>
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

              {/* Folded bottom corners sit below the turning flap (z-index 3 vs 5) */}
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

              {/* Sweeping cast shadow projected across the underlying page during turns */}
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

              {/* 3D turning flap */}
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

      {/* Screen-reader live announcement for page turns */}
      <p
        aria-live="polite"
        data-testid="journal-position"
        className="sr-only"
      >
        {positionText}
      </p>

      {/* Full-note editing dialog */}
      <Dialog
        open={Boolean(noteSheetTrip)}
        onOpenChange={(open) => {
          if (!open && noteSheetTrip) {
            flushNote(noteSheetTrip.tripId);
            setNoteSheetTripId(null);
          }
        }}
        title={noteSheetTrip?.title ?? ''}
        description={t('atlas.journal.noteSheetSubtitle')}
        size="md"
        footer={
          <div className="w-full flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-[var(--ink-muted)] font-numeric tabular-nums">
              <span>
                {t('atlas.journal.charCount', {
                  current: noteSheetValue.length.toLocaleString(locale),
                  max: MAX_JOURNAL_NOTE_LENGTH.toLocaleString(locale),
                })}
              </span>
              {noteSheetStatus === 'saving' && (
                <span>{t('atlas.journal.saving')}</span>
              )}
              {noteSheetStatus === 'saved' && (
                <span className="text-[var(--route-ink)]">
                  {t('atlas.journal.saved')}
                </span>
              )}
              {noteSheetStatus === 'error' && noteSheetTrip && (
                <button
                  type="button"
                  onClick={() => flushNote(noteSheetTrip.tripId)}
                  className="font-semibold text-[var(--danger-ink)] hover:underline cursor-pointer"
                >
                  {t('atlas.retry')}
                </button>
              )}
            </div>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                if (noteSheetTrip) {
                  flushNote(noteSheetTrip.tripId);
                }
                setNoteSheetTripId(null);
              }}
            >
              {t('atlas.journal.done')}
            </Button>
          </div>
        }
      >
        {noteSheetTrip && (
          <div className="rounded-[var(--radius-control)] bg-[var(--journal-paper)] border border-[var(--border-subtle)] px-4 py-2">
            <div className="journal-ruled min-h-[288px]">
              <textarea
                value={noteSheetValue}
                maxLength={MAX_JOURNAL_NOTE_LENGTH}
                rows={9}
                onBlur={() => flushNote(noteSheetTrip.tripId)}
                onChange={(e) => setNoteDraft(noteSheetTrip.tripId, e.target.value)}
                placeholder={t('atlas.journal.notePlaceholder')}
                aria-label={t('atlas.journal.noteAriaLabel', {
                  trip: noteSheetTrip.title,
                })}
                className="journal-ruled-input min-h-[288px] w-full"
              />
            </div>
          </div>
        )}
      </Dialog>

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
