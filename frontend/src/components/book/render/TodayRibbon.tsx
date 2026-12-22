import { useId, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { BOOK_FRAME, BOOK_LAYERS, BOOK_SCALE_VAR, FOCUS, RIBBON, RIBBON_STYLE } from '../config/shell';
import { PAGE_H, PAGE_W } from '../config/stage';
import { shownRibbonPct, type RibbonPlacement } from '../domain/ribbonPlacement';
import { PhoneRibbon } from './PhoneRibbon';
import { RibbonBand, RibbonFrame, RibbonTip, ribbonFade } from './ribbonParts';
import { useRibbonDrag } from './useRibbonDrag';

export interface RibbonDay {
  kind: 'today' | 'latest' | 'first';
  number?: number;
}

export interface TodayRibbonProps {
  placement: RibbonPlacement;
  /** The saved position; absent is the rest place. */
  x?: number;
  date: string;
  day: RibbonDay;
  design: boolean;
  selected: boolean;
  turning: boolean;
  onOpen(): void;
  onSelect(): void;
  onMove(x: number): void;
}

const NAME_KEY = { today: 'book.ribbon.goToToday', latest: 'book.ribbon.goToLatest', first: 'book.ribbon.goToFirst' } as const;

function tipOf(t: (key: string, values?: Record<string, number>) => string, day: RibbonDay): string {
  if (day.kind === 'first') return t('book.ribbon.tip.first');
  return day.number === undefined ? t(`book.ribbon.tip.${day.kind}`) : t(`book.ribbon.tip.${day.kind}Day`, { day: day.number });
}

/** The book's one ribbon. It always leads to today; while designing it is moved sideways instead. */
export function TodayRibbon({ placement, x, date, day, design, selected, turning, onOpen, onSelect, onMove }: TodayRibbonProps) {
  const { t } = useTranslation();
  const tipId = useId();
  const drag = useRibbonDrag({ design, selected, x, placement, onSelect, onMove });
  const pct = shownRibbonPct(drag.x, placement);
  const press = design ? onSelect : onOpen;
  const control = {
    type: 'button' as const,
    'data-today-ribbon': '',
    'aria-label': t(NAME_KEY[day.kind], { date }),
    'aria-describedby': design ? undefined : tipId,
    'aria-pressed': design ? selected : undefined,
    onClick: press,
    ...drag.handlers,
  };
  const cursor = design ? (selected ? 'ew-resize' : 'default') : 'pointer';
  const tip = design ? null : tipOf(t, day);

  if (placement === 'single') {
    return <PhoneRibbon pct={pct} control={control} cursor={cursor} selected={selected} turning={turning} tip={tip} tipId={tipId} />;
  }

  const spine = placement === 'cover' ? BOOK_FRAME.margin : BOOK_FRAME.margin + PAGE_W;
  const end: CSSProperties = { left: -RIBBON.hitPad, width: RIBBON.w + 2 * RIBBON.hitPad, cursor, pointerEvents: turning ? 'none' : 'auto', touchAction: design ? 'none' : undefined };
  const buttonClass = `absolute border-0 bg-transparent p-0 ${FOCUS}`;
  const unscaled = (origin: 'top' | 'bottom'): CSSProperties => ({ transform: `translateX(-50%) scale(calc(1 / var(${BOOK_SCALE_VAR}, 1)))`, transformOrigin: `50% ${origin}` });
  return (
    <div
      data-testid="today-ribbon-strip"
      data-design={design ? 'true' : undefined}
      className="pointer-events-none absolute transition-opacity motion-reduce:transition-none"
      style={{ left: spine + (pct / 100) * PAGE_W, top: BOOK_FRAME.margin - RIBBON.rise, width: RIBBON.w, height: RIBBON.rise + PAGE_H + RIBBON.drop, zIndex: BOOK_LAYERS.todayRibbon, ...ribbonFade(turning) }}
    >
      <RibbonBand style={{ inset: 0 }} />
      {design ? (
        <button {...control} data-testid="today-ribbon" className={buttonClass} style={{ ...end, top: 0, bottom: 0 }} />
      ) : (
        <>
          <span className="group">
            <button {...control} data-testid="today-ribbon-head" className={buttonClass} style={{ ...end, top: RIBBON.rise - RIBBON.headHit, height: RIBBON.headHit }} />
            <RibbonTip id={tipId} text={tip!} style={{ top: RIBBON.rise + RIBBON_STYLE.tipShift, ...unscaled('top') }} />
          </span>
          <span className="group">
            <button {...control} data-testid="today-ribbon" className={buttonClass} style={{ ...end, bottom: 0, height: RIBBON.tailHit }} />
            <RibbonTip id={`${tipId}-tail`} text={tip!} style={{ bottom: RIBBON.tailHit + RIBBON_STYLE.tipShift, ...unscaled('bottom') }} />
          </span>
        </>
      )}
      {selected && <RibbonFrame />}
    </div>
  );
}
