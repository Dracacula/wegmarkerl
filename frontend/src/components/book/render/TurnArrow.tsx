import { useEffect, useRef, useState } from 'react';
import { FOCUS, BOOK_SCALE_VAR, TURN_BUTTON } from '../config/shell';
import { TURN_ARROW_MOTION } from '../config/motion';
import { turnArrowAllowed, turnArrowPlacement, type TurnArrowPlacement } from '../domain/turnArrow';
import { useIsCoarsePointer } from '@/lib/useBreakpoint';
import { NeedleIcon } from './NeedleIcon';
import { TEXT_FIELD } from './useTurnGesture';

interface TurnArrowProps {
  side: 'prev' | 'next';
  label: string;
  onClick(): void;
  /** An element is selected: the arrow stays away. */
  hasSelection: boolean;
}

const HIDDEN: TurnArrowPlacement = { near: false, left: 0, top: 0 };

/** The needle disc: drawn only when the pointer nears the outer edge of its leaf, or while it has keyboard focus. Fine pointers only. */
export function TurnArrow({ side, label, onClick, hasSelection }: TurnArrowProps) {
  const coarse = useIsCoarsePointer();
  const slot = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<TurnArrowPlacement>(HIDDEN);
  const [focused, setFocused] = useState(false);
  const [editing, setEditing] = useState(false);
  const allowed = turnArrowAllowed({ hasSelection, isEditingText: editing });

  useEffect(() => {
    const leaf = slot.current?.parentElement;
    if (!leaf || coarse) return;
    const measure = (pointer?: { x: number; y: number }) => {
      const rect = leaf.getBoundingClientRect();
      const box = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
      return turnArrowPlacement({ side, pointer: pointer ?? { x: box.left + box.width / 2, y: box.top + box.height / 2 }, box, ...TURN_BUTTON });
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      setPlace(measure({ x: e.clientX, y: e.clientY }));
    };
    const leave = () => setPlace((p) => (p.near ? { ...p, near: false } : p));
    const syncEditing = () => {
      const active = document.activeElement;
      setEditing(active instanceof Element && leaf.contains(active) && active.matches(TEXT_FIELD));
    };
    const restPlace = () => setPlace((p) => (p.near ? p : { ...measure(), near: false }));
    leaf.addEventListener('pointermove', move);
    leaf.addEventListener('pointerleave', leave);
    leaf.addEventListener('focusin', syncEditing);
    leaf.addEventListener('focusout', syncEditing);
    slot.current?.addEventListener('focusin', restPlace);
    return () => {
      leaf.removeEventListener('pointermove', move);
      leaf.removeEventListener('pointerleave', leave);
      leaf.removeEventListener('focusin', syncEditing);
      leaf.removeEventListener('focusout', syncEditing);
      slot.current?.removeEventListener('focusin', restPlace);
    };
  }, [side, coarse]);

  useEffect(() => {
    if (!allowed) setFocused(false);
  }, [allowed]);

  if (coarse) return null;
  const shown = place.near || focused;
  const dir = side === 'prev' ? -1 : 1;
  return (
    <div
      ref={slot}
      className="pointer-events-none absolute left-0 top-0 z-[6]"
      style={{ transformOrigin: '0 0', transform: `scale(calc(1 / var(${BOOK_SCALE_VAR}, 1)))` }}
    >
      {allowed && (
      <button
        type="button"
        data-testid={`book-turn-${side}`}
        data-turn-through="true"
        data-shown={shown ? 'true' : 'false'}
        aria-label={label}
        title={label}
        onClick={onClick}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        className={`absolute grid place-items-center rounded-full border-0 bg-[var(--book-pop)] p-0 text-[var(--book-ink)] shadow-[0_0_0_1px_var(--book-desk-line),0_2px_6px_rgb(40_30_10/.25)] transition-[opacity,translate] ease-out active:scale-[.96] active:bg-[var(--book-green)] active:text-white active:[--needle-hub:var(--book-green)] motion-reduce:transition-none ${shown ? 'pointer-events-auto' : 'pointer-events-none'} ${FOCUS}`}
        style={{
          left: place.left,
          top: place.top,
          width: TURN_BUTTON.size,
          height: TURN_BUTTON.size,
          opacity: shown ? 1 : 0,
          translate: shown ? '0 0' : `${dir * TURN_ARROW_MOTION.slidePx}px 0`,
          transitionDuration: `${TURN_ARROW_MOTION.fadeMs}ms`,
        }}
      >
        <NeedleIcon direction={side} size={TURN_BUTTON.icon} />
      </button>
      )}
    </div>
  );
}
