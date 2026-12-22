import type { ButtonHTMLAttributes, CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { BOOK_FRAME, BOOK_LAYERS, BOOK_SCALE_VAR, FOCUS, RIBBON, RIBBON_STYLE } from '../config/shell';
import { PAGE_W } from '../config/stage';
import { RibbonBand, RibbonFrame, RibbonTip, ribbonFade } from './ribbonParts';

/** A zero-size anchor on the book frame that undoes the book's scale, so its children are laid out in screen px. */
function anchor(pct: number, top: string, turning: boolean): CSSProperties {
  const left = ((BOOK_FRAME.margin + (pct / 100) * PAGE_W) / (PAGE_W + 2 * BOOK_FRAME.margin)) * 100;
  return { left: `${left}%`, top, width: 0, height: 0, zIndex: BOOK_LAYERS.todayRibbon, transform: `scale(calc(1 / var(${BOOK_SCALE_VAR}, 1)))`, transformOrigin: '0 0', ...ribbonFade(turning) };
}

interface PhoneRibbonProps {
  /** Where on the page, in percent of its width. */
  pct: number;
  /** Name, state and handlers both ends share. */
  control: ButtonHTMLAttributes<HTMLButtonElement>;
  cursor: string;
  selected: boolean;
  turning: boolean;
  /** Absent while designing. */
  tip: string | null;
  tipId: string;
}

/** The phone's ribbon: a "Today" tab on the page's top edge and a tail below its bottom edge. The page content between them is never covered. */
export function PhoneRibbon({ pct, control, cursor, selected, turning, tip, tipId }: PhoneRibbonProps) {
  const { t } = useTranslation();
  const { phone } = RIBBON;
  const design = tip === null;
  const button: CSSProperties = { cursor, pointerEvents: turning ? 'none' : 'auto', touchAction: design ? 'none' : undefined };
  const shared = { ...control, 'data-turn-through': design ? undefined : 'true' };
  return (
    <>
      <div className="group pointer-events-none absolute transition-opacity motion-reduce:transition-none" style={anchor(pct, '0', turning)}>
        <button
          {...shared}
          data-testid="today-ribbon-head"
          className={`absolute flex -translate-x-1/2 items-end justify-center border-0 bg-transparent px-0 pt-0 ${FOCUS}`}
          style={{ ...button, top: -phone.headRise, height: phone.hit, minWidth: phone.hit, paddingBottom: `calc(${phone.hit - phone.headRise}px - ${BOOK_FRAME.margin}px * var(${BOOK_SCALE_VAR}, 1))` }}
        >
          <span
            className="relative block whitespace-nowrap rounded-t-md bg-[var(--book-tab-brass)] px-2 py-[5px] text-[var(--book-tab-sand-ink)]"
            style={{ font: RIBBON_STYLE.tabFont, boxShadow: RIBBON_STYLE.tabShadow }}
          >
            {t('book.ribbon.today')}
            {selected && <RibbonFrame />}
          </span>
        </button>
        {tip !== null && <RibbonTip id={tipId} text={tip} style={{ top: phone.hit - phone.headRise, transform: 'translateX(-50%)' }} />}
      </div>
      <div className="group pointer-events-none absolute transition-opacity motion-reduce:transition-none" style={anchor(pct, '100%', turning)}>
        <button {...shared} data-testid="today-ribbon" className={`absolute border-0 bg-transparent p-0 ${FOCUS}`} style={{ ...button, left: -phone.hit / 2, top: 0, width: phone.hit, height: phone.hit }}>
          <RibbonBand style={{ left: (phone.hit - RIBBON.w) / 2, top: 0, width: RIBBON.w, height: phone.tailBelow }} />
          {selected && <RibbonFrame />}
        </button>
      </div>
    </>
  );
}
