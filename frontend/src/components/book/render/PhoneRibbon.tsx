import type { ButtonHTMLAttributes, CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { BOOK_FRAME, BOOK_LAYERS, BOOK_SCALE_VAR, FOCUS, RIBBON, RIBBON_STYLE } from '../config/shell';
import { PAGE_W } from '../config/stage';
import { RibbonBand, RibbonFrame, RibbonTip, ribbonFade } from './ribbonParts';

/** A zero-size anchor on the book frame that undoes the book's scale, so its children are laid out in screen px. */
function anchor(pct: number, top: string): CSSProperties {
  const left = ((BOOK_FRAME.margin + (pct / 100) * PAGE_W) / (PAGE_W + 2 * BOOK_FRAME.margin)) * 100;
  return { left: `${left}%`, top, width: 0, height: 0, zIndex: BOOK_LAYERS.todayRibbon, transform: `scale(calc(1 / var(${BOOK_SCALE_VAR}, 1)))`, transformOrigin: '0 0' };
}

interface PhoneRibbonProps {
  /** Where on the page, in percent of its width. */
  pct: number;
  label: string;
  /** While designing: what both ends share as buttons. Absent in read mode, where they take no press. */
  control: ButtonHTMLAttributes<HTMLButtonElement> | null;
  cursor: string;
  selected: boolean;
  turning: boolean;
}

/** The phone's ribbon: a "Today" tab on the page's top edge and a tail below its bottom edge. The page content between them is never covered. */
export function PhoneRibbon({ pct, label, control, cursor, selected, turning }: PhoneRibbonProps) {
  const { t } = useTranslation();
  const { phone } = RIBBON;
  const fade = ribbonFade(turning);
  const group = { className: `group pointer-events-none absolute ${fade.className}` };
  const button: CSSProperties = { cursor, pointerEvents: turning ? 'none' : 'auto', touchAction: 'none' };
  const tabBottom = `calc(${BOOK_FRAME.margin}px * var(${BOOK_SCALE_VAR}, 1))`;
  const tab = (
    <span
      className="relative block whitespace-nowrap rounded-t-md bg-[var(--book-tab-brass)] px-2 py-[5px] text-[var(--book-tab-sand-ink)]"
      style={{ font: RIBBON_STYLE.tabFont, boxShadow: RIBBON_STYLE.tabShadow }}
    >
      {t('book.ribbon.today')}
      {selected && <RibbonFrame />}
    </span>
  );
  const band = <RibbonBand style={{ left: control ? (phone.hit - RIBBON.w) / 2 : 0, top: 0, width: RIBBON.w, height: phone.tailBelow }} />;
  const tip = !control && <RibbonTip text={label} style={{ top: phone.hit - phone.headRise, transform: 'translateX(-50%)' }} />;
  return (
    <>
      <div {...group} style={{ ...anchor(pct, '0'), ...fade.style }}>
        {control ? (
          <button
            {...control}
            data-testid="today-ribbon-head"
            className={`absolute flex -translate-x-1/2 items-end justify-center border-0 bg-transparent px-0 pt-0 ${FOCUS}`}
            style={{ ...button, top: -phone.headRise, height: phone.hit, minWidth: phone.hit, paddingBottom: `calc(${phone.hit - phone.headRise}px - ${tabBottom})` }}
          >
            {tab}
          </button>
        ) : (
          <span data-testid="today-ribbon-head" data-turn-through="true" aria-hidden="true" className="pointer-events-auto absolute -translate-x-1/2" style={{ bottom: `calc(-1 * ${tabBottom})` }}>
            {tab}
          </span>
        )}
        {tip}
      </div>
      <div {...group} style={{ ...anchor(pct, '100%'), ...fade.style }}>
        {control ? (
          <button {...control} data-testid="today-ribbon" className={`absolute border-0 bg-transparent p-0 ${FOCUS}`} style={{ ...button, left: -phone.hit / 2, top: 0, width: phone.hit, height: phone.hit }}>
            {band}
            {selected && <RibbonFrame />}
          </button>
        ) : (
          <>
            <span data-testid="today-ribbon-label" className="sr-only">
              {label}
            </span>
            <span data-testid="today-ribbon" data-turn-through="true" className="pointer-events-auto absolute" style={{ left: -RIBBON.w / 2, top: 0, width: RIBBON.w, height: phone.tailBelow }}>
              {band}
            </span>
          </>
        )}
      </div>
    </>
  );
}
