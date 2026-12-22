import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { BOOK_FRAME, BOOK_LAYERS, BOOK_SCALE_VAR, FOCUS, RIBBON, RIBBON_STYLE } from '../config/shell';
import { PAGE_H, PAGE_W } from '../config/stage';
import { shownRibbonPct, type RibbonPlacement } from '../domain/ribbonPlacement';
import { PhoneRibbon } from './PhoneRibbon';
import { RibbonBand, RibbonFrame, RibbonTip, ribbonFade } from './ribbonParts';
import { useRibbonDrag } from './useRibbonDrag';

export interface TodayRibbonProps {
  placement: RibbonPlacement;
  /** The saved position; absent is the rest place. */
  x?: number;
  dayNumber?: number;
  design: boolean;
  selected: boolean;
  turning: boolean;
  onSelect(): void;
  onMove(x: number): void;
}

/** The book's one ribbon, lying on today's page. It only says which day that is; while designing it is selected and moved sideways. */
export function TodayRibbon({ placement, x, dayNumber, design, selected, turning, onSelect, onMove }: TodayRibbonProps) {
  const { t } = useTranslation();
  const drag = useRibbonDrag({ design, selected, x, placement, onSelect, onMove });
  const pct = shownRibbonPct(drag.x, placement);
  const label = dayNumber === undefined ? t('book.ribbon.tip.today') : t('book.ribbon.tip.todayDay', { day: dayNumber });
  const control = design
    ? { type: 'button' as const, 'data-today-ribbon': '', 'aria-label': label, 'aria-pressed': selected, onClick: onSelect, ...drag.handlers }
    : null;
  const cursor = selected ? 'ew-resize' : 'default';

  if (placement === 'single') {
    return <PhoneRibbon pct={pct} label={label} control={control} cursor={cursor} selected={selected} turning={turning} />;
  }

  const spine = BOOK_FRAME.margin + PAGE_W;
  const end: CSSProperties = { left: -RIBBON.hitPad, width: RIBBON.w + 2 * RIBBON.hitPad, pointerEvents: turning ? 'none' : 'auto' };
  const unscaled = (origin: 'top' | 'bottom'): CSSProperties => ({ transform: `translateX(-50%) scale(calc(1 / var(${BOOK_SCALE_VAR}, 1)))`, transformOrigin: `50% ${origin}` });
  const fade = ribbonFade(turning);
  return (
    <div
      data-testid="today-ribbon-strip"
      data-design={design ? 'true' : undefined}
      className={`pointer-events-none absolute ${fade.className}`}
      style={{ left: spine + (pct / 100) * PAGE_W, top: BOOK_FRAME.margin - RIBBON.rise, width: RIBBON.w, height: RIBBON.rise + PAGE_H + RIBBON.drop, zIndex: BOOK_LAYERS.todayRibbon, ...fade.style }}
    >
      <RibbonBand style={{ inset: 0 }} />
      {control ? (
        <button {...control} data-testid="today-ribbon" className={`absolute border-0 bg-transparent p-0 ${FOCUS}`} style={{ ...end, top: 0, bottom: 0, cursor, touchAction: 'none' }} />
      ) : (
        <>
          <span data-testid="today-ribbon-label" className="sr-only">
            {label}
          </span>
          <span className="group">
            <span data-testid="today-ribbon-head" data-turn-through="true" className="absolute" style={{ ...end, top: 0, height: RIBBON.rise }} />
            <RibbonTip text={label} style={{ top: RIBBON.rise + RIBBON_STYLE.tipShift, ...unscaled('top') }} />
          </span>
          <span className="group">
            <span data-testid="today-ribbon" data-turn-through="true" className="absolute" style={{ ...end, bottom: 0, height: RIBBON.drop }} />
            <RibbonTip text={label} style={{ bottom: RIBBON.drop + RIBBON_STYLE.tipShift, ...unscaled('bottom') }} />
          </span>
        </>
      )}
      {selected && <RibbonFrame />}
    </div>
  );
}
