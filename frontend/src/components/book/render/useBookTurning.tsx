import { useCallback, useEffect, useRef, useState, type MutableRefObject, type ReactNode } from 'react';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { REDUCED_FADE_MS, REDUCED_MOTION_QUERY } from '../config/motion';
import { canStep, normalizeIndex, stepIndex } from '../domain/bookNavigation';
import { spreadAt, type BookLeaf } from '../domain/bookSequence';
import type { BookMode } from '../domain/stageScale';
import { CoverBoardTurn } from './CoverBoard';
import { FadeLayer } from './FadeLayer';
import { TurnLayer, type SpreadView, type TurnDirection, type TurnDriver } from './TurnLayer';
import { newTurnDrive, type TurnDrive } from './turnDrive';
import { useTurnGesture, type GestureContext } from './useTurnGesture';

export const EDITABLE_TARGET = 'input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="dialog"]';
const NEXT_KEYS = ['ArrowRight', 'PageDown'];
const PREV_KEYS = ['ArrowLeft', 'PageUp'];

/** What the marker layer needs to know of a running turn. */
export interface MarkerTurn {
  /** The leaf the book will be open at. */
  to: number;
  /** The side the turning sheet is drawn on. */
  pivot: 'left' | 'right';
}

interface ActiveTurn {
  to: number;
  dir: TurnDirection;
  driver: TurnDriver;
  grab: 'top' | 'bottom';
  /** The cover swings as a stiff board; every other turn peels. */
  board: boolean;
}

interface Options {
  sequence: readonly BookLeaf[];
  mode: BookMode;
  index: number;
  setLeafKey(key: string | null): void;
  /** A dialog is open over the book: neither a swipe nor a key turns the page. */
  paused: boolean;
  /** Runs before the arrow keys; true means the key was taken. */
  onKey?(event: KeyboardEvent): boolean;
  /** Design state the swipe must respect; a read-only book has none. */
  gestureContext?: MutableRefObject<GestureContext>;
}

/** Page turning shared by the owner's book and a share link: requests, the cover board, the peel, the reduced-motion fade, swipes and arrow keys. */
export function useBookTurning({ sequence, mode, index, setLeafKey, paused, onKey, gestureContext }: Options) {
  const length = sequence.length;
  const reducedMotion = useMediaQuery(REDUCED_MOTION_QUERY, false);
  const drive = useRef<TurnDrive>(newTurnDrive());
  const readOnlyContext = useRef<GestureContext>({ hasSelection: false });
  const [turning, setTurning] = useState<ActiveTurn | null>(null);
  const [fadeFrom, setFadeFrom] = useState<SpreadView | null>(null);
  useEffect(() => {
    if (!fadeFrom) return;
    const timer = setTimeout(() => setFadeFrom(null), REDUCED_FADE_MS);
    return () => clearTimeout(timer);
  }, [fadeFrom]);

  const requestTurn = useCallback(
    (target: number, driver: TurnDriver, grab: 'top' | 'bottom' = 'bottom') => {
      const to = normalizeIndex(target, mode, length);
      if (turning || to === index || to < 0 || to >= length) return;
      const jump = () => setLeafKey(sequence[to].key);
      const from = spreadAt(sequence, index, mode);
      if (reducedMotion) {
        setFadeFrom(from);
        jump();
        return;
      }
      const board = index === 0 || to === 0;
      const dir: TurnDirection = to > index ? 'next' : 'prev';
      const carrier = board ? spreadAt(sequence, normalizeIndex(1, mode, length), mode).right : dir === 'next' || mode === 'single' ? from.right : from.left;
      if (!carrier) {
        jump();
        return;
      }
      if (driver === 'auto') drive.current = newTurnDrive();
      setTurning({ to, dir, driver, grab, board });
    },
    [turning, index, length, mode, reducedMotion, sequence, setLeafKey]
  );
  const finishTurn = useCallback(
    (completed: boolean) => {
      if (completed && turning) setLeafKey(sequence[turning.to]?.key ?? null);
      setTurning(null);
    },
    [turning, sequence, setLeafKey]
  );

  const goTo = useCallback((target: number) => requestTurn(target, 'auto'), [requestTurn]);
  const step = useCallback((direction: 1 | -1) => goTo(stepIndex(index, direction, mode, length)), [goTo, index, mode, length]);

  const gesture = useTurnGesture({
    enabled: !turning && !fadeFrom && !paused,
    canStep: (dir) => canStep(index, dir === 'next' ? 1 : -1, mode, length),
    onStart: (dir, grab) => requestTurn(stepIndex(index, dir === 'next' ? 1 : -1, mode, length), 'pointer', grab),
    onEdgeTap: (dir) => step(dir === 'next' ? 1 : -1),
    context: gestureContext ?? readOnlyContext,
    drive,
  });

  const stepRef = useRef(step);
  stepRef.current = step;
  const onKeyRef = useRef(onKey);
  onKeyRef.current = onKey;
  useEffect(() => {
    if (paused) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.target instanceof Element && event.target.closest(EDITABLE_TARGET)) return;
      if (onKeyRef.current?.(event)) {
        event.preventDefault();
        return;
      }
      if (NEXT_KEYS.includes(event.key)) stepRef.current(1);
      else if (PREV_KEYS.includes(event.key)) stepRef.current(-1);
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [paused]);

  /** While the cover board swings, the pages it opens to, or closes over, lie behind it. */
  const shownIndex = turning?.board && turning.to !== 0 ? turning.to : index;

  const overlays = (renderLeaf: (leaf: BookLeaf | undefined) => ReactNode) => {
    const turnSide = turning && !turning.board && mode === 'spread' && turning.dir === 'prev' ? 'left' : 'right';
    const turnNode = turning ? (
      turning.board ? (
        <CoverBoardTurn
          dir={turning.to === 0 ? 'close' : 'open'}
          mode={mode}
          driver={turning.driver}
          drive={drive}
          front={renderLeaf(sequence[0])}
          back={mode === 'spread' ? renderLeaf(spreadAt(sequence, shownIndex, mode).left) : null}
          onDone={finishTurn}
        />
      ) : (
        <TurnLayer
          from={spreadAt(sequence, index, mode)}
          to={spreadAt(sequence, turning.to, mode)}
          dir={turning.dir}
          driver={turning.driver}
          mode={mode}
          grab={turning.grab}
          drive={drive}
          renderLeaf={renderLeaf}
          onDone={finishTurn}
        />
      )
    ) : null;
    const fadeNode = (leaf: BookLeaf | undefined) => (fadeFrom && leaf ? <FadeLayer>{renderLeaf(leaf)}</FadeLayer> : null);
    return {
      leftVoid: turning?.board === true && mode === 'spread',
      leftOverlay: turnSide === 'left' ? turnNode : fadeNode(fadeFrom?.left),
      rightOverlay: turnSide === 'right' ? turnNode : fadeNode(fadeFrom?.right),
    };
  };

  const markerTurn: MarkerTurn | null = turning && { to: turning.to, pivot: turning.board || mode === 'single' || turning.dir === 'next' ? 'right' : 'left' };

  return { turning: turning !== null, markerTurn, restIndex: index, shownIndex, goTo, step, gesture, overlays };
}
