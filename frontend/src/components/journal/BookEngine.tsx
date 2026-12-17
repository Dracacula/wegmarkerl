import React, {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { cn } from '@/lib/utils';
import {
  type BookmarkRibbonColor,
  type HardcoverDesign,
  RIBBON_PALETTES,
} from './bookDesign';
import { resolveInnerBookTheme } from './bookTheme';
import { BOOK_PHYSICS_CONFIG } from './config/bookPhysicsConfig';
import {
  computeHardcoverStageVisibility,
  type BookTurnKind,
} from './domain/bookPhysics';

export const BOOK_PAGE_W = BOOK_PHYSICS_CONFIG.pageWidthPx;
export const BOOK_PAGE_H = BOOK_PHYSICS_CONFIG.pageHeightPx;
export const BOOK_PAD = 12;
export const BOOK_SPREAD_W = BOOK_PAGE_W * 2 + BOOK_PAD * 2;
export const BOOK_SPREAD_H = BOOK_PAGE_H + BOOK_PAD * 2;

export interface ChapterEdgeTab {
  id: string;
  label: string;
  shortLabel: string;
  pageIndex: number;
  active: boolean;
}

export interface BookEngineHandle {
  turnNext: () => void;
  turnPrev: () => void;
  openCover: () => void;
  closeCover: () => void;
}

export interface BookEngineProps {
  pageCount: number;
  currentPageIndex: number;
  isCoverClosed: boolean;
  hasCover?: boolean;
  isSpread: boolean;
  disableSwipeTurn?: boolean;
  reducedMotion?: boolean;
  isDark: boolean;
  coverDesign: HardcoverDesign;
  renderCoverFront?: () => React.ReactNode;
  renderPage: (pageIndex: number, side: 'left' | 'right' | 'single') => React.ReactNode;
  renderSpreadOverlay?: () => React.ReactNode;
  spreadViewportRef?: React.RefObject<HTMLDivElement | null>;
  onPageIndexChange: (nextIndex: number) => void;
  onCoverClosedChange: (closed: boolean) => void;
  chapterTabs?: readonly ChapterEdgeTab[];
  onSelectChapterTab?: (pageIndex: number) => void;
  onRibbonClick?: () => void;
  ribbonAriaLabel?: string;
  prevAriaLabel: string;
  nextAriaLabel: string;
  openCoverAriaLabel?: string;
}

type ActiveTurn =
  | {
      kind: 'open-cover';
      targetPageIndex: number;
    }
  | {
      kind: 'close-cover';
      fromPageIndex: number;
    }
  | {
      kind: 'next-spread';
      fromIndex: number;
      toIndex: number;
    }
  | {
      kind: 'prev-spread';
      fromIndex: number;
      toIndex: number;
    }
  | {
      kind: 'next-single';
      fromIndex: number;
      toIndex: number;
    }
  | {
      kind: 'prev-single';
      fromIndex: number;
      toIndex: number;
    };

function mapActiveTurnToBookTurnKind(turn: ActiveTurn | null): BookTurnKind {
  if (!turn) return null;
  if (turn.kind === 'open-cover' || turn.kind === 'close-cover') return turn.kind;
  if (turn.kind === 'next-spread' || turn.kind === 'next-single') return 'next';
  return 'prev';
}

function easeOutCubic(t: number): number {
  const inv = 1 - Math.max(0, Math.min(1, t));
  return 1 - inv * inv * inv;
}

function isInteractiveClickTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest(
      'button, a, input, textarea, select, [contenteditable="true"], [data-no-book-swipe="true"]'
    )
  );
}

export const BookEngine = React.forwardRef<BookEngineHandle, BookEngineProps>(
  function BookEngine(
    {
      pageCount,
      currentPageIndex,
      isCoverClosed,
      hasCover = true,
      isSpread,
      disableSwipeTurn = false,
      reducedMotion = false,
      isDark,
      coverDesign,
      renderCoverFront,
      renderPage,
      renderSpreadOverlay,
      spreadViewportRef,
      onPageIndexChange,
      onCoverClosedChange,
      chapterTabs,
      onSelectChapterTab,
      onRibbonClick,
      ribbonAriaLabel,
      prevAriaLabel,
      nextAriaLabel,
      openCoverAriaLabel,
    },
    ref
  ) {
    const stageRef = useRef<HTMLDivElement | null>(null);
    const bookTrackRef = useRef<HTMLDivElement | null>(null);
    const leafRef = useRef<HTMLDivElement | null>(null);
    const frontShadeRef = useRef<HTMLDivElement | null>(null);
    const backShadeRef = useRef<HTMLDivElement | null>(null);
    const underCastRef = useRef<HTMLDivElement | null>(null);
    const leftBoardRef = useRef<HTMLDivElement | null>(null);
    const leftDeckRef = useRef<HTMLDivElement | null>(null);
    const spineRidgeRef = useRef<HTMLDivElement | null>(null);
    const spineLineRef = useRef<HTMLDivElement | null>(null);
    const bottomDeckRef = useRef<HTMLDivElement | null>(null);

    const [scale, setScale] = useState(1);
    const [activeTurn, setActiveTurn] = useState<ActiveTurn | null>(null);
    const activeTurnRef = useRef<ActiveTurn | null>(null);
    activeTurnRef.current = activeTurn;

    const progressRef = useRef(0);
    const animFrameRef = useRef<number | null>(null);

    const innerTheme = useMemo(
      () => resolveInnerBookTheme(coverDesign, isDark),
      [coverDesign, isDark]
    );

    const ribbonConfig =
      coverDesign.ribbonColor !== 'none'
        ? RIBBON_PALETTES[
            coverDesign.ribbonColor as Exclude<BookmarkRibbonColor, 'none'>
          ] ?? RIBBON_PALETTES.ochre
        : null;

    useLayoutEffect(() => {
      const el = stageRef.current;
      if (!el || !isSpread) {
        setScale(1);
        return;
      }

      const measure = () => {
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        const padX = chapterTabs && chapterTabs.length > 0 ? 76 : 40;
        const padY = 28;
        const availW = Math.max(240, rect.width - padX);
        const availH = Math.max(240, rect.height - padY);
        const nextScale = Math.min(
          1.12,
          availW / BOOK_SPREAD_W,
          availH / BOOK_SPREAD_H
        );
        setScale(Number.isFinite(nextScale) && nextScale > 0.2 ? nextScale : 1);
      };

      measure();
      const ro =
        typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
      ro?.observe(el);
      window.addEventListener('resize', measure);
      return () => {
        ro?.disconnect();
        window.removeEventListener('resize', measure);
      };
    }, [isSpread, chapterTabs?.length]);

    const cancelAnimation = useCallback(() => {
      if (animFrameRef.current !== null) {
        cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }
    }, []);

    const syncHardcoverDomVisibility = useCallback(
      (turn: ActiveTurn | null, progress: number) => {
        const vis = computeHardcoverStageVisibility({
          hasCover,
          isCoverClosed,
          activeTurnKind: mapActiveTurnToBookTurnKind(turn),
          turnProgress: progress,
          isSinglePage: !isSpread,
        });

        if (leftBoardRef.current) {
          leftBoardRef.current.style.opacity = String(vis.leftBoardOpacity);
          leftBoardRef.current.style.visibility = vis.showLeftBackingBoard
            ? 'visible'
            : 'hidden';
        }
        if (leftDeckRef.current) {
          leftDeckRef.current.style.opacity = vis.showLeftDeck ? '1' : '0';
        }
        if (spineRidgeRef.current) {
          spineRidgeRef.current.style.opacity = vis.showCenterSpine
            ? String(vis.leftBoardOpacity)
            : '0';
        }
        if (spineLineRef.current) {
          spineLineRef.current.style.opacity = vis.showCenterSpine
            ? String(vis.leftBoardOpacity)
            : '0';
        }
        if (bottomDeckRef.current) {
          bottomDeckRef.current.style.left = vis.showLeftBackingBoard
            ? `${BOOK_PAD + 2}px`
            : `${BOOK_PAGE_W + BOOK_PAD + 2}px`;
        }
      },
      [hasCover, isCoverClosed, isSpread]
    );

    const applyVisualProgress = useCallback(
      (turn: ActiveTurn, rawProgress: number) => {
        const p = Math.max(0, Math.min(1, rawProgress));
        progressRef.current = p;

        syncHardcoverDomVisibility(turn, p);

        const leaf = leafRef.current;
        const track = bookTrackRef.current;
        const frontShade = frontShadeRef.current;
        const backShade = backShadeRef.current;
        const underCast = underCastRef.current;

        const midBell = Math.sin(p * Math.PI);

        if (turn.kind === 'open-cover') {
          if (isSpread) {
            const shiftX = -(BOOK_PAGE_W / 2) * (1 - p);
            if (track) track.style.transform = `translate3d(${shiftX}px, 0, 0)`;
            if (leaf) leaf.style.transform = `rotateY(${-180 * p}deg)`;
          } else {
            if (track) track.style.transform = 'translate3d(0, 0, 0)';
            if (leaf) leaf.style.transform = `rotateY(${-108 * p}deg)`;
          }
          if (frontShade) frontShade.style.opacity = String(Math.min(0.45, p * 0.55));
          if (backShade) backShade.style.opacity = String(Math.max(0, (1 - p) * 0.42));
          if (underCast) underCast.style.opacity = String(midBell * 0.48);
          return;
        }

        if (turn.kind === 'close-cover') {
          if (isSpread) {
            const shiftX = -(BOOK_PAGE_W / 2) * p;
            if (track) track.style.transform = `translate3d(${shiftX}px, 0, 0)`;
            if (leaf) leaf.style.transform = `rotateY(${-180 * (1 - p)}deg)`;
          } else {
            if (track) track.style.transform = 'translate3d(0, 0, 0)';
            if (leaf) leaf.style.transform = `rotateY(${-108 * (1 - p)}deg)`;
          }
          if (frontShade) frontShade.style.opacity = String(Math.max(0, (1 - p) * 0.48));
          if (backShade) backShade.style.opacity = String(Math.min(0.45, p * 0.52));
          if (underCast) underCast.style.opacity = String(midBell * 0.48);
          return;
        }

        if (turn.kind === 'next-spread') {
          if (leaf) leaf.style.transform = `rotateY(${-180 * p}deg)`;
          if (frontShade) frontShade.style.opacity = String(Math.min(0.42, p * 0.55));
          if (backShade) backShade.style.opacity = String(Math.max(0, (1 - p) * 0.42));
          if (underCast) underCast.style.opacity = String(midBell * 0.45);
          return;
        }

        if (turn.kind === 'prev-spread') {
          if (leaf) leaf.style.transform = `rotateY(${180 * p}deg)`;
          if (frontShade) frontShade.style.opacity = String(Math.min(0.42, p * 0.55));
          if (backShade) backShade.style.opacity = String(Math.max(0, (1 - p) * 0.42));
          if (underCast) underCast.style.opacity = String(midBell * 0.45);
          return;
        }

        if (turn.kind === 'next-single') {
          if (leaf) leaf.style.transform = `rotateY(${-108 * p}deg)`;
          if (frontShade) frontShade.style.opacity = String(midBell * 0.45);
          if (underCast) underCast.style.opacity = String(midBell * 0.42);
          return;
        }

        if (turn.kind === 'prev-single') {
          if (leaf) leaf.style.transform = `rotateY(${-108 * (1 - p)}deg)`;
          if (frontShade) frontShade.style.opacity = String(midBell * 0.45);
          if (underCast) underCast.style.opacity = String(midBell * 0.42);
        }
      },
      [isSpread, syncHardcoverDomVisibility]
    );

    const commitTurnResult = useCallback(
      (turn: ActiveTurn, completed: boolean) => {
        if (completed) {
          switch (turn.kind) {
            case 'open-cover':
              onCoverClosedChange(false);
              onPageIndexChange(turn.targetPageIndex);
              break;
            case 'close-cover':
              onCoverClosedChange(true);
              break;
            case 'next-spread':
            case 'prev-spread':
            case 'next-single':
            case 'prev-single':
              onPageIndexChange(turn.toIndex);
              break;
          }
        }
        setActiveTurn(null);
      },
      [onCoverClosedChange, onPageIndexChange]
    );

    const animateToTarget = useCallback(
      (turn: ActiveTurn, fromP: number, toP: 0 | 1, durationMs: number) => {
        cancelAnimation();
        if (reducedMotion || durationMs <= 16) {
          applyVisualProgress(turn, toP);
          commitTurnResult(turn, toP === 1);
          return;
        }

        const startTime = performance.now();
        const step = (now: number) => {
          const t = Math.min(1, (now - startTime) / durationMs);
          const eased = easeOutCubic(t);
          const curP = fromP + (toP - fromP) * eased;
          applyVisualProgress(turn, curP);
          if (t < 1) {
            animFrameRef.current = requestAnimationFrame(step);
          } else {
            animFrameRef.current = null;
            commitTurnResult(turn, toP === 1);
          }
        };
        animFrameRef.current = requestAnimationFrame(step);
      },
      [applyVisualProgress, cancelAnimation, commitTurnResult, reducedMotion]
    );

    useLayoutEffect(() => {
      if (activeTurn) {
        applyVisualProgress(activeTurn, progressRef.current);
      } else {
        syncHardcoverDomVisibility(null, 0);
        if (bookTrackRef.current) {
          if (isSpread && hasCover && isCoverClosed) {
            bookTrackRef.current.style.transform = `translate3d(${-(BOOK_PAGE_W / 2)}px, 0, 0)`;
          } else {
            bookTrackRef.current.style.transform = 'translate3d(0, 0, 0)';
          }
        }
      }
    }, [
      activeTurn,
      applyVisualProgress,
      hasCover,
      isCoverClosed,
      isSpread,
      syncHardcoverDomVisibility,
    ]);

    useEffect(() => () => cancelAnimation(), [cancelAnimation]);

    const stepSize = isSpread ? 2 : 1;
    const canTurnPrev = !isCoverClosed && (currentPageIndex > 0 || hasCover);
    const canTurnNext = isCoverClosed
      ? pageCount > 0
      : currentPageIndex + stepSize < pageCount;

    const triggerProgrammaticTurn = useCallback(
      (turn: ActiveTurn, durationMs: number) => {
        if (activeTurnRef.current) return;
        if (reducedMotion) {
          commitTurnResult(turn, true);
          return;
        }
        progressRef.current = 0;
        setActiveTurn(turn);
        requestAnimationFrame(() => {
          animateToTarget(turn, 0, 1, durationMs);
        });
      },
      [animateToTarget, commitTurnResult, reducedMotion]
    );

    const openCover = useCallback(() => {
      if (!isCoverClosed || !hasCover) return;
      triggerProgrammaticTurn(
        { kind: 'open-cover', targetPageIndex: 0 },
        isSpread ? 560 : 420
      );
    }, [hasCover, isCoverClosed, isSpread, triggerProgrammaticTurn]);

    const closeCover = useCallback(() => {
      if (isCoverClosed || !hasCover) return;
      triggerProgrammaticTurn(
        { kind: 'close-cover', fromPageIndex: currentPageIndex },
        isSpread ? 540 : 400
      );
    }, [currentPageIndex, hasCover, isCoverClosed, isSpread, triggerProgrammaticTurn]);

    const turnNext = useCallback(() => {
      if (activeTurnRef.current) return;
      if (isCoverClosed && hasCover) {
        openCover();
        return;
      }
      const nextIdx = currentPageIndex + stepSize;
      if (nextIdx >= pageCount) return;
      triggerProgrammaticTurn(
        {
          kind: isSpread ? 'next-spread' : 'next-single',
          fromIndex: currentPageIndex,
          toIndex: nextIdx,
        },
        isSpread ? 520 : 380
      );
    }, [
      currentPageIndex,
      hasCover,
      isCoverClosed,
      isSpread,
      openCover,
      pageCount,
      stepSize,
      triggerProgrammaticTurn,
    ]);

    const turnPrev = useCallback(() => {
      if (activeTurnRef.current || isCoverClosed) return;
      if (currentPageIndex <= 0) {
        if (hasCover) closeCover();
        return;
      }
      const prevIdx = Math.max(0, currentPageIndex - stepSize);
      triggerProgrammaticTurn(
        {
          kind: isSpread ? 'prev-spread' : 'prev-single',
          fromIndex: currentPageIndex,
          toIndex: prevIdx,
        },
        isSpread ? 520 : 380
      );
    }, [
      closeCover,
      currentPageIndex,
      hasCover,
      isCoverClosed,
      isSpread,
      stepSize,
      triggerProgrammaticTurn,
    ]);

    useImperativeHandle(
      ref,
      () => ({
        turnNext,
        turnPrev,
        openCover,
        closeCover,
      }),
      [closeCover, openCover, turnNext, turnPrev]
    );

    const gestureRef = useRef<{
      pointerId: number;
      startX: number;
      startY: number;
      lastX: number;
      lastTime: number;
      velocityX: number;
      widthPx: number;
      locked: boolean;
      aborted: boolean;
      turn: ActiveTurn | null;
      startedOnInteractive: boolean;
    } | null>(null);

    const handlePointerDown = useCallback(
      (e: React.PointerEvent<HTMLDivElement>) => {
        if (disableSwipeTurn || activeTurnRef.current) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;

        const rect = e.currentTarget.getBoundingClientRect();
        gestureRef.current = {
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          lastX: e.clientX,
          lastTime: performance.now(),
          velocityX: 0,
          widthPx: Math.max(220, isSpread ? rect.width / 2 : rect.width),
          locked: false,
          aborted: false,
          turn: null,
          startedOnInteractive: isInteractiveClickTarget(e.target),
        };
      },
      [disableSwipeTurn, isSpread]
    );

    const handlePointerMove = useCallback(
      (e: React.PointerEvent<HTMLDivElement>) => {
        const g = gestureRef.current;
        if (!g || g.pointerId !== e.pointerId || g.aborted) return;

        const dx = e.clientX - g.startX;
        const dy = e.clientY - g.startY;
        const now = performance.now();
        const dt = Math.max(1, now - g.lastTime);
        g.velocityX = (e.clientX - g.lastX) / dt;
        g.lastX = e.clientX;
        g.lastTime = now;

        if (!g.locked) {
          if (Math.hypot(dx, dy) < BOOK_PHYSICS_CONFIG.swipeStartThresholdPx) return;
          if (Math.abs(dy) > Math.abs(dx) * 1.15) {
            g.aborted = true;
            return;
          }
          let turn: ActiveTurn | null = null;
          if (dx < 0) {
            if (isCoverClosed && hasCover) {
              turn = { kind: 'open-cover', targetPageIndex: 0 };
            } else if (currentPageIndex + stepSize < pageCount) {
              turn = {
                kind: isSpread ? 'next-spread' : 'next-single',
                fromIndex: currentPageIndex,
                toIndex: currentPageIndex + stepSize,
              };
            }
          } else {
            if (!isCoverClosed) {
              if (currentPageIndex <= 0 && hasCover) {
                turn = { kind: 'close-cover', fromPageIndex: 0 };
              } else if (currentPageIndex > 0) {
                turn = {
                  kind: isSpread ? 'prev-spread' : 'prev-single',
                  fromIndex: currentPageIndex,
                  toIndex: Math.max(0, currentPageIndex - stepSize),
                };
              }
            }
          }

          if (!turn) {
            g.aborted = true;
            return;
          }

          g.locked = true;
          g.turn = turn;
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            void 0;
          }
          const initialP = Math.min(1, Math.abs(dx) / g.widthPx);
          progressRef.current = initialP;
          setActiveTurn(turn);
          return;
        }

        if (g.turn) {
          const isLeftward =
            g.turn.kind === 'open-cover' ||
            g.turn.kind === 'next-spread' ||
            g.turn.kind === 'next-single';
          const signedTravel = isLeftward ? -dx : dx;
          const p = Math.max(0, Math.min(1, signedTravel / g.widthPx));
          applyVisualProgress(g.turn, p);
        }
      },
      [
        applyVisualProgress,
        currentPageIndex,
        hasCover,
        isCoverClosed,
        isSpread,
        pageCount,
        stepSize,
      ]
    );

    const finishGesture = useCallback(
      (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
        const g = gestureRef.current;
        if (!g || g.pointerId !== e.pointerId) return;
        gestureRef.current = null;

        if (!g.locked || !g.turn) {
          return;
        }

        const isLeftward =
          g.turn.kind === 'open-cover' ||
          g.turn.kind === 'next-spread' ||
          g.turn.kind === 'next-single';
        const flickForward = isLeftward ? g.velocityX < -0.35 : g.velocityX > 0.35;
        const flickBack = isLeftward ? g.velocityX > 0.35 : g.velocityX < -0.35;
        const currentP = progressRef.current;
        const shouldComplete =
          !cancelled &&
          !flickBack &&
          (currentP > BOOK_PHYSICS_CONFIG.swipeCommitThreshold || flickForward);

        const targetP: 0 | 1 = shouldComplete ? 1 : 0;
        const remaining = Math.abs(targetP - currentP);
        const duration = Math.max(150, Math.round(remaining * 420));
        animateToTarget(g.turn, currentP, targetP, duration);
      },
      [animateToTarget]
    );

    let baseLeftIndex: number | null = null;
    let baseRightIndex: number | null = null;
    let baseSingleIndex: number | null = null;

    if (!activeTurn) {
      if (!isCoverClosed) {
        if (isSpread) {
          baseLeftIndex = currentPageIndex;
          baseRightIndex = currentPageIndex + 1 < pageCount ? currentPageIndex + 1 : null;
        } else {
          baseSingleIndex = currentPageIndex;
        }
      }
    } else {
      switch (activeTurn.kind) {
        case 'open-cover':
          if (isSpread) {
            baseLeftIndex = null;
            baseRightIndex = 1 < pageCount ? 1 : null;
          } else {
            baseSingleIndex = 0;
          }
          break;
        case 'close-cover':
          if (isSpread) {
            baseLeftIndex = null;
            baseRightIndex = 1 < pageCount ? 1 : null;
          } else {
            baseSingleIndex = 0;
          }
          break;
        case 'next-spread':
          baseLeftIndex = activeTurn.fromIndex;
          baseRightIndex =
            activeTurn.toIndex + 1 < pageCount ? activeTurn.toIndex + 1 : null;
          break;
        case 'prev-spread':
          baseLeftIndex = activeTurn.toIndex;
          baseRightIndex =
            activeTurn.fromIndex + 1 < pageCount ? activeTurn.fromIndex + 1 : null;
          break;
        case 'next-single':
          baseSingleIndex = activeTurn.toIndex;
          break;
        case 'prev-single':
          baseSingleIndex = activeTurn.fromIndex;
          break;
      }
    }

    const paperSurfaceVars = innerTheme.cssVars;
    const restVisibility = computeHardcoverStageVisibility({
      hasCover,
      isCoverClosed,
      activeTurnKind: mapActiveTurnToBookTurnKind(activeTurn),
      turnProgress: progressRef.current,
      isSinglePage: !isSpread,
    });
    const showClosedCoverOnly = restVisibility.showClosedCoverOnly;
    const isCoverTransition =
      activeTurn?.kind === 'open-cover' || activeTurn?.kind === 'close-cover';

    if (isSpread) {
      const scaledW = Math.round(BOOK_SPREAD_W * scale);
      const scaledH = Math.round(BOOK_SPREAD_H * scale);

      return (
        <div
          key="spread-stage"
          ref={stageRef}
          className="relative flex-1 min-h-0 w-full flex items-center justify-center overflow-visible select-none"
          data-testid="journal-book-stage"
          data-book-preset={innerTheme.preset}
          data-paper-pattern={innerTheme.pattern}
        >
          <div
            className="relative shrink-0"
            style={{ width: scaledW, height: scaledH }}
          >
            <div
              style={{
                width: BOOK_SPREAD_W,
                height: BOOK_SPREAD_H,
                transform: `scale(${scale})`,
                transformOrigin: 'top left',
                ...paperSurfaceVars,
              }}
              className="relative"
            >
              <div
                ref={bookTrackRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={(e) => finishGesture(e, false)}
                onPointerCancel={(e) => finishGesture(e, true)}
                style={{
                  width: BOOK_SPREAD_W,
                  height: BOOK_SPREAD_H,
                  willChange: 'transform',
                  perspective: '2600px',
                }}
                className="relative"
              >
                <div
                  ref={leftBoardRef}
                  data-testid="journal-left-hardcover-board"
                  className="absolute top-0 bottom-0 left-0 rounded-l-[16px] pointer-events-none"
                  style={{
                    width: BOOK_PAGE_W + BOOK_PAD,
                    backgroundColor: 'var(--journal-cover)',
                    backgroundImage:
                      'var(--journal-linen-pattern), linear-gradient(165deg, rgb(255 255 255 / 0.08) 0%, transparent 45%, rgb(0 0 0 / 0.14) 100%)',
                    boxShadow: '-12px 22px 42px -12px rgb(16 24 30 / 0.24)',
                    opacity: restVisibility.leftBoardOpacity,
                    visibility: restVisibility.showLeftBackingBoard ? 'visible' : 'hidden',
                  }}
                >
                  <div
                    className="absolute top-[4px] bottom-[4px] left-[4px] right-0 rounded-l-[12px] pointer-events-none"
                    style={{
                      borderTop: '1px solid var(--journal-cover-stitch)',
                      borderBottom: '1px solid var(--journal-cover-stitch)',
                      borderLeft: '1px solid var(--journal-cover-stitch)',
                    }}
                  />
                </div>

                <div
                  data-testid="journal-right-hardcover-board"
                  className="absolute top-0 bottom-0 right-0 rounded-r-[16px] pointer-events-none"
                  style={{
                    left: BOOK_PAGE_W + BOOK_PAD,
                    borderRadius: showClosedCoverOnly ? '6px 16px 16px 6px' : '0 16px 16px 0',
                    backgroundColor: 'var(--journal-cover)',
                    backgroundImage:
                      'var(--journal-linen-pattern), linear-gradient(165deg, rgb(255 255 255 / 0.08) 0%, transparent 40%, rgb(0 0 0 / 0.16) 100%)',
                    boxShadow: isCoverTransition
                      ? '0 22px 48px -12px rgb(16 24 30 / 0.28), 0 4px 12px rgb(16 24 30 / 0.16)'
                      : 'var(--journal-book-shadow)',
                    opacity: showClosedCoverOnly ? 0 : 1,
                  }}
                >
                  <div
                    className="absolute top-[4px] bottom-[4px] right-[4px] left-0 rounded-r-[12px] pointer-events-none"
                    style={{
                      borderTop: '1px solid var(--journal-cover-stitch)',
                      borderBottom: '1px solid var(--journal-cover-stitch)',
                      borderRight: '1px solid var(--journal-cover-stitch)',
                    }}
                  />
                </div>

                {!showClosedCoverOnly && (
                  <>
                    <div
                      ref={spineRidgeRef}
                      className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-[36px] pointer-events-none z-0"
                      style={{
                        opacity: restVisibility.showCenterSpine
                          ? restVisibility.leftBoardOpacity
                          : 0,
                        background:
                          'linear-gradient(90deg, transparent 0%, var(--journal-cover-hinge) 18%, var(--journal-cover-spine) 40%, rgb(0 0 0 / 0.18) 50%, var(--journal-cover-spine) 60%, var(--journal-cover-hinge) 82%, transparent 100%)',
                      }}
                    />

                    <div
                      ref={leftDeckRef}
                      className="journal-deck journal-deck-left"
                      style={{
                        left: BOOK_PAD - 5,
                        top: BOOK_PAD + 3,
                        bottom: BOOK_PAD - 4,
                        opacity: restVisibility.showLeftDeck ? 1 : 0,
                      }}
                    />
                    <div
                      className="journal-deck journal-deck-right"
                      style={{ right: BOOK_PAD - 5, top: BOOK_PAD + 3, bottom: BOOK_PAD - 4 }}
                    />
                    <div
                      ref={bottomDeckRef}
                      className="journal-deck journal-deck-bottom"
                      style={{
                        left: restVisibility.showLeftBackingBoard
                          ? BOOK_PAD + 2
                          : BOOK_PAGE_W + BOOK_PAD + 2,
                        right: BOOK_PAD + 2,
                        bottom: BOOK_PAD - 5,
                      }}
                    />

                    {chapterTabs && chapterTabs.length > 0 && !isCoverTransition && (
                      <div className="journal-edge-tabs" data-no-book-swipe="true">
                        {chapterTabs.slice(0, 10).map((tab) => (
                          <button
                            key={tab.id}
                            type="button"
                            data-active={tab.active ? 'true' : 'false'}
                            onClick={() => onSelectChapterTab?.(tab.pageIndex)}
                            title={tab.label}
                            aria-label={tab.label}
                            className="journal-edge-tab"
                          >
                            {tab.shortLabel}
                          </button>
                        ))}
                      </div>
                    )}

                    {ribbonConfig && !isCoverTransition && (
                      <button
                        type="button"
                        data-no-book-swipe="true"
                        onClick={onRibbonClick}
                        aria-label={ribbonAriaLabel}
                        title={ribbonAriaLabel}
                        className="journal-ribbon"
                        style={{
                          backgroundColor: ribbonConfig.base,
                          backgroundImage: `repeating-linear-gradient(-45deg, rgb(255 255 255 / 0.09) 0, rgb(255 255 255 / 0.09) 1.5px, transparent 1.5px, transparent 4px), linear-gradient(180deg, ${ribbonConfig.top} 0%, ${ribbonConfig.mid} 72%, ${ribbonConfig.bottom} 100%)`,
                        }}
                      />
                    )}
                  </>
                )}

                <div
                  ref={spreadViewportRef}
                  className="absolute"
                  style={{
                    top: BOOK_PAD,
                    left: BOOK_PAD,
                    width: BOOK_PAGE_W * 2,
                    height: BOOK_PAGE_H,
                    perspective: '2600px',
                    transformStyle: 'preserve-3d',
                  }}
                >
                  {showClosedCoverOnly && renderCoverFront && (
                    <div
                      className="absolute top-0 bottom-0"
                      style={{
                        left: BOOK_PAGE_W,
                        width: BOOK_PAGE_W,
                        zIndex: 6,
                      }}
                    >
                      <div
                        role="button"
                        tabIndex={0}
                        aria-label={openCoverAriaLabel}
                        onClick={(e) => {
                          if (disableSwipeTurn) return;
                          if (isInteractiveClickTarget(e.target)) return;
                          openCover();
                        }}
                        onKeyDown={(e) => {
                          if (disableSwipeTurn) return;
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            openCover();
                          }
                        }}
                        className={cn(
                          'w-full h-full relative',
                          !disableSwipeTurn && 'cursor-pointer'
                        )}
                      >
                        {renderCoverFront()}
                      </div>
                    </div>
                  )}

                  {baseLeftIndex !== null && (
                    <div
                      className="journal-leaf journal-leaf-left"
                      style={{ width: BOOK_PAGE_W }}
                    >
                      <div className="relative z-[1] w-full h-full">
                        {renderPage(baseLeftIndex, 'left')}
                      </div>
                    </div>
                  )}

                  {baseRightIndex !== null && (
                    <div
                      className="journal-leaf journal-leaf-right"
                      style={{ width: BOOK_PAGE_W }}
                    >
                      <div className="relative z-[1] w-full h-full">
                        {renderPage(baseRightIndex, 'right')}
                      </div>
                    </div>
                  )}

                  {!showClosedCoverOnly && (
                    <div
                      ref={spineLineRef}
                      className="journal-spine-line"
                      style={{
                        opacity: restVisibility.showCenterSpine
                          ? restVisibility.leftBoardOpacity
                          : 0,
                      }}
                    />
                  )}

                  {renderSpreadOverlay && !showClosedCoverOnly && !activeTurn && (
                    <div
                      className="absolute inset-0 pointer-events-none z-[25]"
                      style={{ ['--ju' as string]: `${BOOK_PAGE_W / 100}px` }}
                    >
                      {renderSpreadOverlay()}
                    </div>
                  )}

                  {activeTurn && (
                    <div
                      ref={underCastRef}
                      className="absolute inset-0 pointer-events-none z-[4] rounded-[8px]"
                      style={{
                        opacity: 0,
                        background:
                          activeTurn.kind === 'prev-spread' ||
                          activeTurn.kind === 'close-cover'
                            ? 'linear-gradient(90deg, transparent 42%, rgba(28, 22, 14, 0.24) 50%, rgba(28, 22, 14, 0.08) 64%, transparent 82%)'
                            : 'linear-gradient(270deg, transparent 42%, rgba(28, 22, 14, 0.24) 50%, rgba(28, 22, 14, 0.08) 64%, transparent 82%)',
                      }}
                    />
                  )}

                  {activeTurn && (
                    <div
                      ref={leafRef}
                      className="absolute top-0 bottom-0 pointer-events-none z-[12]"
                      style={{
                        left: activeTurn.kind === 'prev-spread' ? 0 : BOOK_PAGE_W,
                        width: BOOK_PAGE_W,
                        transformOrigin:
                          activeTurn.kind === 'prev-spread'
                            ? 'right center'
                            : 'left center',
                        transformStyle: 'preserve-3d',
                        willChange: 'transform',
                      }}
                    >
                      <div
                        className={cn(
                          'absolute inset-0 overflow-hidden',
                          activeTurn.kind === 'open-cover' ||
                            activeTurn.kind === 'close-cover'
                            ? 'rounded-r-[14px]'
                            : activeTurn.kind === 'prev-spread'
                              ? 'journal-leaf journal-leaf-left'
                              : 'journal-leaf journal-leaf-right'
                        )}
                        style={{
                          width: BOOK_PAGE_W,
                          backfaceVisibility: 'hidden',
                          WebkitBackfaceVisibility: 'hidden',
                        }}
                      >
                        <div className="relative z-[1] w-full h-full">
                          {activeTurn.kind === 'open-cover' ||
                          activeTurn.kind === 'close-cover'
                            ? renderCoverFront?.()
                            : activeTurn.kind === 'next-spread'
                              ? activeTurn.fromIndex + 1 < pageCount
                                ? renderPage(activeTurn.fromIndex + 1, 'right')
                                : null
                              : renderPage(activeTurn.fromIndex, 'left')}
                        </div>
                        <div
                          ref={frontShadeRef}
                          className="absolute inset-0 pointer-events-none z-[5]"
                          style={{
                            opacity: 0,
                            background:
                              activeTurn.kind === 'prev-spread'
                                ? 'linear-gradient(270deg, rgba(255, 250, 238, 0.14) 0%, transparent 28%, rgba(26, 20, 12, 0.34) 100%)'
                                : 'linear-gradient(90deg, rgba(255, 250, 238, 0.14) 0%, transparent 28%, rgba(26, 20, 12, 0.34) 100%)',
                          }}
                        />
                      </div>

                      <div
                        className={cn(
                          'absolute inset-0 overflow-hidden',
                          activeTurn.kind === 'prev-spread'
                            ? 'journal-leaf journal-leaf-right'
                            : 'journal-leaf journal-leaf-left'
                        )}
                        style={{
                          width: BOOK_PAGE_W,
                          transform: 'rotateY(180deg)',
                          backfaceVisibility: 'hidden',
                          WebkitBackfaceVisibility: 'hidden',
                        }}
                      >
                        <div className="relative z-[1] w-full h-full">
                          {activeTurn.kind === 'open-cover'
                            ? renderPage(0, 'left')
                            : activeTurn.kind === 'close-cover'
                              ? renderPage(activeTurn.fromPageIndex, 'left')
                              : activeTurn.kind === 'next-spread'
                                ? renderPage(activeTurn.toIndex, 'left')
                                : activeTurn.toIndex + 1 < pageCount
                                  ? renderPage(activeTurn.toIndex + 1, 'right')
                                  : null}
                        </div>
                        <div
                          ref={backShadeRef}
                          className="absolute inset-0 pointer-events-none z-[5]"
                          style={{
                            opacity: 0,
                            background:
                              activeTurn.kind === 'prev-spread'
                                ? 'linear-gradient(270deg, rgba(26, 20, 12, 0.32) 0%, transparent 64%, rgba(255, 250, 238, 0.12) 100%)'
                                : 'linear-gradient(90deg, rgba(26, 20, 12, 0.32) 0%, transparent 64%, rgba(255, 250, 238, 0.12) 100%)',
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {!showClosedCoverOnly && !activeTurn && (
                    <>
                      {canTurnPrev && (
                        <button
                          type="button"
                          data-no-book-swipe="true"
                          data-testid="journal-corner-prev"
                          onClick={turnPrev}
                          aria-label={prevAriaLabel}
                          title={prevAriaLabel}
                          className="journal-corner journal-corner-prev"
                        />
                      )}
                      {canTurnNext && (
                        <button
                          type="button"
                          data-no-book-swipe="true"
                          data-testid="journal-corner-next"
                          onClick={turnNext}
                          aria-label={nextAriaLabel}
                          title={nextAriaLabel}
                          className="journal-corner journal-corner-next"
                        />
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div
        key="single-stage"
        ref={stageRef}
        className="relative flex-1 min-h-0 w-full flex items-center justify-center p-2.5 sm:p-4 overflow-hidden select-none"
        style={paperSurfaceVars}
        data-testid="journal-book-stage"
        data-book-preset={innerTheme.preset}
        data-paper-pattern={innerTheme.pattern}
      >
        <div
          ref={bookTrackRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={(e) => finishGesture(e, false)}
          onPointerCancel={(e) => finishGesture(e, true)}
          className="relative w-full h-full max-w-[460px] max-h-[680px] flex items-center justify-center"
          style={{ perspective: '2000px' }}
        >
          <div
            className="relative w-full h-full rounded-[12px] overflow-hidden"
            style={{
              aspectRatio: '480 / 640',
              maxHeight: '100%',
              maxWidth: '100%',
              boxShadow: 'var(--journal-book-shadow)',
              backgroundColor: 'var(--journal-cover)',
              padding: showClosedCoverOnly ? 0 : 6,
            }}
          >
            <div
              ref={spreadViewportRef}
              className="relative w-full h-full"
              style={{ perspective: '2000px' }}
            >
              {showClosedCoverOnly && renderCoverFront && (
                <div
                  role="button"
                  tabIndex={0}
                  aria-label={openCoverAriaLabel}
                  onClick={(e) => {
                    if (disableSwipeTurn) return;
                    if (isInteractiveClickTarget(e.target)) return;
                    openCover();
                  }}
                  onKeyDown={(e) => {
                    if (disableSwipeTurn) return;
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      openCover();
                    }
                  }}
                  className={cn(
                    'w-full h-full relative',
                    !disableSwipeTurn && 'cursor-pointer'
                  )}
                >
                  {renderCoverFront()}
                </div>
              )}

              {baseSingleIndex !== null && (
                <div className="journal-leaf journal-leaf-single">
                  <div className="relative z-[1] w-full h-full">
                    {renderPage(baseSingleIndex, 'single')}
                  </div>
                </div>
              )}

              {renderSpreadOverlay && !showClosedCoverOnly && !activeTurn && (
                <div className="absolute inset-0 pointer-events-none z-[25]">
                  {renderSpreadOverlay()}
                </div>
              )}

              {activeTurn && (
                <>
                  <div
                    ref={underCastRef}
                    className="absolute inset-0 pointer-events-none z-[4] rounded-[8px]"
                    style={{
                      opacity: 0,
                      background:
                        'linear-gradient(90deg, rgba(24, 18, 12, 0.30) 0%, rgba(24, 18, 12, 0.10) 48%, transparent 82%)',
                    }}
                  />
                  <div
                    ref={leafRef}
                    className="absolute inset-0 pointer-events-none z-[12]"
                    style={{
                      transformOrigin: 'left center',
                      transformStyle: 'preserve-3d',
                      willChange: 'transform',
                    }}
                  >
                    <div
                      className={cn(
                        'absolute inset-0 overflow-hidden',
                        activeTurn.kind === 'open-cover' ||
                          activeTurn.kind === 'close-cover'
                          ? 'rounded-[10px]'
                          : 'journal-leaf journal-leaf-single'
                      )}
                      style={{
                        backfaceVisibility: 'hidden',
                        WebkitBackfaceVisibility: 'hidden',
                      }}
                    >
                      <div className="relative z-[1] w-full h-full">
                        {activeTurn.kind === 'open-cover' ||
                        activeTurn.kind === 'close-cover'
                          ? renderCoverFront?.()
                          : activeTurn.kind === 'next-single'
                            ? renderPage(activeTurn.fromIndex, 'single')
                            : renderPage(activeTurn.toIndex, 'single')}
                      </div>
                      <div
                        ref={frontShadeRef}
                        className="absolute inset-0 pointer-events-none z-[5]"
                        style={{
                          opacity: 0,
                          background:
                            'linear-gradient(90deg, rgba(255, 250, 238, 0.14) 0%, transparent 32%, rgba(24, 18, 12, 0.34) 100%)',
                        }}
                      />
                    </div>
                  </div>
                </>
              )}

              {!showClosedCoverOnly && !activeTurn && ribbonConfig && (
                <button
                  type="button"
                  data-no-book-swipe="true"
                  onClick={onRibbonClick}
                  aria-label={ribbonAriaLabel}
                  title={ribbonAriaLabel}
                  className="journal-ribbon-single"
                  style={{
                    backgroundColor: ribbonConfig.base,
                    backgroundImage: `linear-gradient(180deg, ${ribbonConfig.top} 0%, ${ribbonConfig.mid} 72%, ${ribbonConfig.bottom} 100%)`,
                  }}
                />
              )}

              {!showClosedCoverOnly && !activeTurn && (
                <>
                  {canTurnPrev && (
                    <button
                      type="button"
                      data-no-book-swipe="true"
                      data-testid="journal-corner-prev"
                      onClick={turnPrev}
                      aria-label={prevAriaLabel}
                      className="journal-corner journal-corner-prev"
                    />
                  )}
                  {canTurnNext && (
                    <button
                      type="button"
                      data-no-book-swipe="true"
                      data-testid="journal-corner-next"
                      onClick={turnNext}
                      aria-label={nextAriaLabel}
                      className="journal-corner journal-corner-next"
                    />
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }
);
