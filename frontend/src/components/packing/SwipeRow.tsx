import React, { useRef, useState } from 'react';
import { Briefcase, Check, Undo2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { swipeOutcome } from './packingModel';

const GESTURE_LOCK_PX = 10;
const MAX_SWIPE_PX = 144;

export interface SwipeRowProps {
  packed: boolean;
  onCommit: (outcome: 'pack' | 'unpack') => void;
  packLabel?: string;
  unpackLabel?: string;
  disabled?: boolean;
  tinted?: boolean;
  children: React.ReactNode;
}

interface GestureState {
  pointerId: number;
  startX: number;
  startY: number;
  lock: 'pending' | 'horizontal' | 'vertical';
  dx: number;
}

export function SwipeRow({
  packed,
  onCommit,
  packLabel = '',
  unpackLabel = '',
  disabled = false,
  tinted = false,
  children,
}: SwipeRowProps) {
  const [offsetX, setOffsetX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const gestureRef = useRef<GestureState | null>(null);
  const suppressClickRef = useRef(false);

  const outcome = swipeOutcome(offsetX, packed);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    gestureRef.current = {
      pointerId: e.pointerId ?? 0,
      startX: e.clientX,
      startY: e.clientY,
      lock: 'pending',
      dx: 0,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const gesture = gestureRef.current;
    if (!gesture) return;
    if (disabled) {
      finishGesture(false, e);
      return;
    }
    const pointerId = e.pointerId ?? 0;
    if (pointerId !== gesture.pointerId) return;
    if (gesture.lock === 'vertical') return;

    const rawDx = e.clientX - gesture.startX;
    const rawDy = e.clientY - gesture.startY;

    if (gesture.lock === 'pending') {
      if (Math.abs(rawDx) < GESTURE_LOCK_PX && Math.abs(rawDy) < GESTURE_LOCK_PX) {
        return;
      }
      if (Math.abs(rawDy) >= Math.abs(rawDx)) {
        gesture.lock = 'vertical';
        return;
      }
      gesture.lock = 'horizontal';
      setIsDragging(true);
      if (typeof e.currentTarget.setPointerCapture === 'function') {
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Synthetic pointer events in tests may not have an active pointer id.
        }
      }
    }

    const clampedDx = packed
      ? Math.min(0, Math.max(rawDx, -MAX_SWIPE_PX))
      : Math.max(0, Math.min(rawDx, MAX_SWIPE_PX));

    gesture.dx = clampedDx;
    setOffsetX(clampedDx);
  };

  const finishGesture = (commit: boolean, e?: React.PointerEvent<HTMLDivElement>) => {
    const gesture = gestureRef.current;
    if (!gesture) return;
    const pointerId = e ? (e.pointerId ?? 0) : gesture.pointerId;
    if (pointerId !== gesture.pointerId) return;

    gestureRef.current = null;

    if (e && typeof e.currentTarget.releasePointerCapture === 'function') {
      try {
        if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore when capture was not held.
      }
    }

    if (gesture.lock === 'horizontal') {
      suppressClickRef.current = true;
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 0);

      if (commit && !disabled) {
        const finalOutcome = swipeOutcome(gesture.dx, packed);
        if (finalOutcome !== 'none') {
          onCommit(finalOutcome);
        }
      }
    }

    setIsDragging(false);
    setOffsetX(0);
  };

  const handleClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (suppressClickRef.current) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  const revealingPack = !packed && offsetX > 0;
  const revealingUnpack = packed && offsetX < 0;

  return (
    <div
      data-swipe-row="true"
      style={{ touchAction: 'pan-y' }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(e) => finishGesture(true, e)}
      onPointerCancel={(e) => finishGesture(false, e)}
      onClickCapture={handleClickCapture}
      className="relative overflow-hidden select-none"
    >
      <div
        aria-hidden="true"
        className={cn(
          'absolute inset-0 flex items-center text-[13px] font-semibold transition-colors duration-150 ease-[var(--ease-out)] motion-reduce:transition-none',
          revealingPack &&
            (outcome === 'pack'
              ? 'justify-start ps-4 bg-[var(--route-primary)] text-[var(--ink-inverse)]'
              : 'justify-start ps-4 bg-[var(--route-primary-soft)] text-[var(--route-ink)]'),
          revealingUnpack &&
            (outcome === 'unpack'
              ? 'justify-end pe-4 bg-[var(--walk-accent-soft)] text-[var(--walk-ink)] shadow-[inset_-3px_0_0_0_var(--walk-accent)]'
              : 'justify-end pe-4 bg-[var(--walk-accent-soft)]/70 text-[var(--walk-ink)]')
        )}
      >
        {revealingPack && (
          <span className="inline-flex items-center gap-2 min-w-0 truncate">
            {outcome === 'pack' ? (
              <Check className="h-4 w-4 shrink-0" />
            ) : (
              <Briefcase className="h-4 w-4 shrink-0" />
            )}
            <span className="truncate">{packLabel}</span>
          </span>
        )}
        {revealingUnpack && (
          <span className="inline-flex items-center gap-2 min-w-0 truncate">
            <span className="truncate">{unpackLabel}</span>
            <Undo2 className="h-4 w-4 shrink-0" />
          </span>
        )}
      </div>

      <div
        style={{
          transform: offsetX === 0 ? undefined : `translate3d(${offsetX}px, 0, 0)`,
        }}
        className={cn(
          'relative',
          tinted && !isDragging && offsetX === 0
            ? 'bg-transparent'
            : 'bg-[var(--surface)]',
          !isDragging &&
            'transition-transform duration-200 ease-[var(--ease-out)] motion-reduce:transition-none'
        )}
      >
        {children}
      </div>
    </div>
  );
}
