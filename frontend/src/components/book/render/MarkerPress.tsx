import { useEffect, type CSSProperties, type FocusEvent, type MouseEvent } from 'react';
import { MARKER_PRESS, MARKER_TIP } from '../config/markers';
import { BOOK_FRAME, BOOK_LAYERS, BOOK_SCALE_VAR, FOCUS, RIBBON } from '../config/shell';
import { PAGE_H, PAGE_W } from '../config/stage';
import { markerExtent, roomBesideRibbon, type MarkerLook, type PeekSide } from '../domain/markerLooks';
import type { BookMode } from '../domain/stageScale';
import { useYieldingPress } from '../yieldToItem';
import { focusBook } from '../selectors';
import { lineClamp } from './lineClamp';

interface TipTarget {
  look: MarkerLook;
  edge: PeekSide;
  label: string;
}

const screenPx = (px: number) => `${px}px / var(${BOOK_SCALE_VAR}, 1)`;
const UNSCALE = `scale(calc(1 / var(${BOOK_SCALE_VAR}, 1)))`;

function stretch(look: MarkerLook, edge: PeekSide): { centre: number; along: number; depth: number } {
  const { x, y, w, h } = markerExtent(look.marker);
  const upright = edge === 'left' || edge === 'right';
  const [from, to, limit] = upright ? [y, y + h, PAGE_H] : [x, x + w, PAGE_W];
  const [start, end] = [Math.max(0, from), Math.min(limit, to)];
  const depth = { top: -y, bottom: y + h - PAGE_H, left: -x, right: x + w - PAGE_W }[edge];
  return { centre: (start + end) / 2, along: end - start, depth };
}

function ribbonWidth(offset: number, neighbours: readonly number[]): number {
  const gaps = neighbours.map((other) => (Math.abs(other - offset) / 100) * PAGE_W).filter((gap) => gap > 0);
  return Math.min(RIBBON.w + 2 * RIBBON.hitPad, ...gaps);
}

/** How far a press reaches past the page edge. */
function outwards(edge: PeekSide, phone: boolean, depth: number): string {
  const upright = edge === 'left' || edge === 'right';
  // On the desk a press grows inwards only: outside it would cover the chapter tabs.
  if (upright && !phone) return `${depth}px`;
  const least = phone && edge === 'bottom' ? RIBBON.foot : phone && upright ? MARKER_PRESS.sideDesk : MARKER_PRESS.min;
  return `max(${depth}px, ${screenPx(least)})`;
}

/** How far it reaches onto the page; a side press stops short of today's ribbon. */
function inwards(edge: PeekSide, phone: boolean, depth: number, todayRibbon?: MarkerLook): string {
  if (edge === 'top' || edge === 'bottom') return '0px';
  const reach = phone ? screenPx(MARKER_PRESS.inset) : `max(0px, ${screenPx(MARKER_PRESS.min)} - ${depth}px)`;
  const room = roomBesideRibbon(todayRibbon, edge);
  return Number.isFinite(room) ? `min(${reach}, ${room}px)` : reach;
}

function pressBox(look: MarkerLook, edge: PeekSide, mode: BookMode, neighbours: readonly number[], todayRibbon?: MarkerLook): CSSProperties {
  const { centre, along, depth } = stretch(look, edge);
  const phone = mode === 'single';
  const upright = edge === 'left' || edge === 'right';
  const least = screenPx(phone && upright ? MARKER_PRESS.touch : MARKER_PRESS.min);
  const long = look.marker.kind === 'ribbon' ? `${ribbonWidth(look.marker.offset ?? 0, neighbours)}px` : `max(${along}px, ${least})`;
  const out = outwards(edge, phone, depth);
  const inside = inwards(edge, phone, depth, todayRibbon);
  const across = `calc(${out} + ${inside})`;
  const start = edge === 'top' || edge === 'left' ? `calc(-1 * ${out})` : `calc(${edge === 'right' ? PAGE_W : PAGE_H}px - ${inside})`;
  return upright ? { left: start, width: across, top: centre, height: long, transform: 'translateY(-50%)' } : { top: start, height: across, left: centre, width: long, transform: 'translateX(-50%)' };
}

interface MarkerPressProps {
  look: MarkerLook;
  neighbours: readonly number[];
  todayRibbon?: MarkerLook;
  mode: BookMode;
  label: string;
  /** The controls stay mounted while a page turns, so focus is not lost. */
  disabled: boolean;
  onOpen(): void;
  onTip(edge: PeekSide | null): void;
}

export function MarkerPress({ look, neighbours, todayRibbon, mode, label, disabled, onOpen, onTip }: MarkerPressProps) {
  const [main] = [...look.sides].reverse();
  const press = useYieldingPress();
  const open = (event: MouseEvent<HTMLButtonElement>) => {
    if (disabled || !press.keeps(event)) return;
    onTip(null);
    // The control goes once its page is open; focus stays in the book.
    focusBook(event.currentTarget);
    onOpen();
  };
  return (
    <>
      {look.sides.map((edge) => {
        const show = () => onTip(edge);
        const hide = () => onTip(null);
        return (
          <button
            key={edge}
            type="button"
            data-testid={look.marker.today ? (edge === main ? 'today-ribbon' : 'today-ribbon-head') : 'marker-press'}
            data-marker-opens={look.marker.today ? undefined : look.marker.id}
            data-turn-through="true"
            data-edge={edge}
            aria-label={edge === main ? label : undefined}
            aria-hidden={edge === main ? undefined : 'true'}
            tabIndex={edge === main ? undefined : -1}
            {...press.props}
            onClick={open}
            onPointerEnter={(event) => event.pointerType !== 'touch' && show()}
            onPointerLeave={hide}
            onFocus={(event: FocusEvent<HTMLButtonElement>) => event.currentTarget.matches(':focus-visible') && show()}
            onBlur={hide}
            className={`absolute border-0 bg-transparent p-0 ${FOCUS}`}
            style={{ ...pressBox(look, edge, mode, neighbours, todayRibbon), pointerEvents: disabled ? 'none' : 'auto', cursor: 'pointer', touchAction: 'pan-y' }}
          />
        );
      })}
    </>
  );
}

const TIP_PLACE: Record<PeekSide, (at: number) => { box: CSSProperties; shift: string; origin: string }> = {
  top: (at) => ({ box: { left: at, top: MARKER_TIP.gap }, shift: '-50%, 0', origin: 'top' }),
  bottom: (at) => ({ box: { left: at, bottom: MARKER_TIP.gap }, shift: '-50%, 0', origin: 'bottom' }),
  left: (at) => ({ box: { top: at, left: MARKER_TIP.gap }, shift: '0, -50%', origin: 'left' }),
  right: (at) => ({ box: { top: at, right: MARKER_TIP.gap }, shift: '0, -50%', origin: 'right' }),
};

export function MarkerTip({ look, edge, label, left, onDismiss }: TipTarget & { left: number; onDismiss(): void }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onDismiss();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onDismiss]);
  const upright = edge === 'left' || edge === 'right';
  const half = `calc(${screenPx(MARKER_TIP.maxWidth / 2)})`;
  const { centre } = stretch(look, edge);
  const { box, shift, origin } = TIP_PLACE[edge](centre);
  return (
    <div className="pointer-events-none absolute" style={{ left, top: BOOK_FRAME.margin, width: PAGE_W, height: PAGE_H, zIndex: BOOK_LAYERS.selection }}>
      <span
        aria-hidden="true"
        data-testid="marker-tip"
        className="absolute w-max rounded-[var(--radius-control)] bg-[var(--book-pop)] px-2 py-1.5 text-[var(--book-ink)] shadow-[var(--book-shadow-pop)]"
        style={{ ...box, ...(!upright && { left: `clamp(${half}, ${centre}px, calc(${PAGE_W}px - ${half}))` }), maxWidth: MARKER_TIP.maxWidth, font: MARKER_TIP.font, transform: `translate(${shift}) ${UNSCALE}`, transformOrigin: upright ? origin : `50% ${origin === 'top' ? '0' : '100%'}` }}
      >
        <span style={{ ...lineClamp(MARKER_TIP.lines), overflowWrap: 'anywhere' }}>{label}</span>
      </span>
    </div>
  );
}
