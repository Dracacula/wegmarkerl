import { startTransition, useCallback, useEffect, useRef, useState, type MutableRefObject, type ReactNode } from 'react';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { REDUCED_FADE_MS, REDUCED_MOTION_QUERY, WARM_DELAY_MS } from '../config/motion';
import { canStep, normalizeIndex, stepIndex } from '../domain/bookNavigation';
import { spreadAt, type BookLeaf } from '../domain/bookSequence';
import type { BookMode } from '../domain/stageScale';
import { CoverBoardTurn } from './CoverBoard';
import { FadeLayer } from './FadeLayer';
import { LeafPool, LeafSlot, useLeafHosts } from './LeafPool';
import { PageMarkers } from './MarkerLayer';
import type { PlacedMarker } from '../domain/markerLooks';
import { TurnLayer, type SpreadView, type TurnDirection, type TurnDriver } from './TurnLayer';
import { newTurnDrive, type TurnDrive } from './turnDrive';
import { useTurnGesture, type GestureContext } from './useTurnGesture';
import { EDITABLE_TARGET } from '../selectors';

const NEXT_KEYS = ['ArrowRight', 'PageDown'];
const PREV_KEYS = ['ArrowLeft', 'PageUp'];

export interface MarkerTurn {
  to: number;
  pivot: 'left' | 'right';
}

interface LeafUse {
  leaf: BookLeaf;
  copy: boolean;
}
const poolId = ({ leaf, copy }: LeafUse) => (copy ? `${leaf.key}|lifted` : leaf.key);

interface ActiveTurn {
  id: number;
  to: number;
  dir: TurnDirection;
  driver: TurnDriver;
  grab: 'top' | 'bottom';
  board: boolean;
}

interface Options {
  sequence: readonly BookLeaf[];
  mode: BookMode;
  index: number;
  setLeafKey(key: string | null): void;
  paused: boolean;
  onKey?(event: KeyboardEvent): boolean;
  gestureContext?: MutableRefObject<GestureContext>;
}

export function useBookTurning({ sequence, mode, index, setLeafKey, paused, onKey, gestureContext }: Options) {
  const length = sequence.length;
  const reducedMotion = useMediaQuery(REDUCED_MOTION_QUERY, false);
  const drive = useRef<TurnDrive>(newTurnDrive());
  const readOnlyContext = useRef<GestureContext>({ hasSelection: false });
  const [turning, setTurning] = useState<ActiveTurn | null>(null);
  const running = useRef<{ id: number; landsOn: number | null } | null>(null);
  const turnCount = useRef(0);
  const [fadeFrom, setFadeFrom] = useState<SpreadView | null>(null);
  useEffect(() => {
    if (!fadeFrom) return;
    const timer = setTimeout(() => setFadeFrom(null), REDUCED_FADE_MS);
    return () => clearTimeout(timer);
  }, [fadeFrom]);

  const baseIndex = useCallback(() => (running.current ? running.current.landsOn : index), [index]);

  const requestTurn = useCallback(
    (target: number, driver: TurnDriver, grab: 'top' | 'bottom' = 'bottom') => {
      const to = normalizeIndex(target, mode, length);
      const base = baseIndex();
      if (base === null || to === base || to < 0 || to >= length) return;
      const jump = () => {
        running.current = null;
        setTurning(null);
        setLeafKey(sequence[to].key);
      };
      const from = spreadAt(sequence, base, mode);
      if (reducedMotion) {
        setFadeFrom(from);
        jump();
        return;
      }
      const board = base === 0 || to === 0;
      const dir: TurnDirection = to > base ? 'next' : 'prev';
      const carrier = board ? spreadAt(sequence, normalizeIndex(1, mode, length), mode).right : dir === 'next' || mode === 'single' ? from.right : from.left;
      if (!carrier) {
        jump();
        return;
      }
      if (driver === 'auto') drive.current = newTurnDrive();
      const id = ++turnCount.current;
      running.current = { id, landsOn: driver === 'auto' ? to : null };
      if (base !== index) setLeafKey(sequence[base].key);
      setTurning({ id, to, dir, driver, grab, board });
    },
    [baseIndex, index, length, mode, reducedMotion, sequence, setLeafKey]
  );
  const finishTurn = useCallback(
    (turn: ActiveTurn, completed: boolean) => {
      if (running.current?.id !== turn.id) return;
      running.current = null;
      if (completed) setLeafKey(sequence[turn.to]?.key ?? null);
      setTurning(null);
    },
    [sequence, setLeafKey]
  );

  const settleTurn = (turn: ActiveTurn, completes: boolean) => {
    if (running.current?.id === turn.id) running.current.landsOn = completes ? turn.to : index;
  };

  const goTo = useCallback((target: number) => requestTurn(target, 'auto'), [requestTurn]);
  const step = useCallback(
    (direction: 1 | -1) => {
      const base = baseIndex();
      if (base !== null) goTo(stepIndex(base, direction, mode, length));
    },
    [goTo, baseIndex, mode, length]
  );

  const gesture = useTurnGesture({
    enabled: () => baseIndex() !== null && !fadeFrom && !paused,
    canStep: (dir) => {
      const base = baseIndex();
      return base !== null && canStep(base, dir === 'next' ? 1 : -1, mode, length);
    },
    onStart: (dir, grab) => requestTurn(stepIndex(baseIndex() ?? index, dir === 'next' ? 1 : -1, mode, length), 'pointer', grab),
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
      const turnKey = NEXT_KEYS.includes(event.key) || PREV_KEYS.includes(event.key);
      if (turnKey && event.repeat && running.current) {
        event.preventDefault();
        return;
      }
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

  const shownIndex = turning?.board && turning.to !== 0 ? turning.to : index;

  const hosts = useLeafHosts();
  const [warmIndex, setWarmIndex] = useState<number | null>(null);
  useEffect(() => {
    if (turning || length === 0) return;
    const timer = setTimeout(() => startTransition(() => setWarmIndex(index)), WARM_DELAY_MS);
    return () => clearTimeout(timer);
  }, [turning, index, length]);

  const leavesOf = (view: SpreadView | null) => (view ? [view.left, view.right].filter((leaf) => leaf !== undefined) : []);
  const open = leavesOf(spreadAt(sequence, shownIndex, mode));
  const lifts = (leaf: BookLeaf) => turning !== null && !turning.board && open.some((other) => other.key === leaf.key);

  const usedLeaves = (warm: boolean): LeafUse[] => {
    const uses: LeafUse[] = open.map((leaf) => ({ leaf, copy: false }));
    if (turning) {
      for (const leaf of leavesOf(spreadAt(sequence, turning.to, mode))) uses.push({ leaf, copy: false });
      if (turning.board) uses.push({ leaf: sequence[0], copy: false });
      else for (const leaf of open) uses.push({ leaf, copy: true });
    }
    for (const leaf of leavesOf(fadeFrom)) uses.push({ leaf, copy: false });
    if (warm && !reducedMotion && warmIndex !== null && warmIndex < length) {
      for (const dir of [1, -1] as const) {
        if (canStep(warmIndex, dir, mode, length)) for (const leaf of leavesOf(spreadAt(sequence, stepIndex(warmIndex, dir, mode, length), mode))) uses.push({ leaf, copy: false });
      }
      if (warmIndex > 0) for (const leaf of leavesOf(spreadAt(sequence, warmIndex, mode))) uses.push({ leaf, copy: true });
    }
    return [...new Map(uses.map((use) => [poolId(use), use])).values()];
  };

  /** Warming while designing would render the neighbour pages on every edit. */
  const pool = (renderLeaf: (leaf: BookLeaf) => ReactNode, warm: boolean) => (
    <LeafPool hosts={hosts} leaves={usedLeaves(warm).map((use) => ({ id: poolId(use), node: renderLeaf(use.leaf) }))} frozen={turning !== null} />
  );
  const paper = (leaf: BookLeaf, lifted = false) => <LeafSlot hosts={hosts} id={poolId({ leaf, copy: lifted })} />;

  const overlays = (renderPaper: (leaf: BookLeaf | undefined, lifted?: boolean) => ReactNode) => {
    const renderLeaf = (leaf: BookLeaf | undefined) => renderPaper(leaf, leaf !== undefined && lifts(leaf));
    const turnSide = turning && !turning.board && mode === 'spread' && turning.dir === 'prev' ? 'left' : 'right';
    const turnNode = turning ? (
      turning.board ? (
        <CoverBoardTurn
          key={turning.id}
          dir={turning.to === 0 ? 'close' : 'open'}
          mode={mode}
          driver={turning.driver}
          drive={drive}
          front={renderLeaf(sequence[0])}
          back={mode === 'spread' ? renderLeaf(spreadAt(sequence, shownIndex, mode).left) : null}
          onSettle={(completes) => settleTurn(turning, completes)}
          onDone={(completed) => finishTurn(turning, completed)}
        />
      ) : (
        <TurnLayer
          key={turning.id}
          from={spreadAt(sequence, index, mode)}
          to={spreadAt(sequence, turning.to, mode)}
          dir={turning.dir}
          driver={turning.driver}
          mode={mode}
          grab={turning.grab}
          drive={drive}
          renderLeaf={renderLeaf}
          onSettle={(completes) => settleTurn(turning, completes)}
          onDone={(completed) => finishTurn(turning, completed)}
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

  const shellProps = (view: SpreadView, placed: readonly PlacedMarker[]) => {
    const paperWithMarkers = (leaf: BookLeaf | undefined, lifted?: boolean) =>
      leaf ? (
        <>
          {paper(leaf, lifted)}
          {turning !== null && <PageMarkers placed={placed} leafKey={leaf.key} />}
        </>
      ) : null;
    const { leftVoid, leftOverlay, rightOverlay } = overlays(paperWithMarkers);
    return {
      left: leftVoid ? null : paperWithMarkers(view.left),
      leftVoid,
      right: paperWithMarkers(view.right),
      canPrev: canStep(index, -1, mode, length),
      canNext: canStep(index, 1, mode, length),
      onPrev: () => step(-1),
      onNext: () => step(1),
      closed: view.right?.kind === 'cover',
      turning: turning !== null,
      leftOverlay,
      rightOverlay,
      gesture,
    };
  };

  return { turning: turning !== null, markerTurn, restIndex: index, shownIndex, goTo, step, shellProps, pool };
}
