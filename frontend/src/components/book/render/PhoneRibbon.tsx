import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { BOOK_SCALE_VAR, FOCUS, RIBBON, RIBBON_STYLE, BOOK_FRAME } from '../config/shell';

/** A zero-size anchor on the book frame that undoes the book's scale, so its children are laid out in screen px. */
function anchor(top: string): CSSProperties {
  return { left: `${RIBBON.phone.x * 100}%`, top, width: 0, height: 0, transform: `scale(calc(1 / var(${BOOK_SCALE_VAR}, 1)))`, transformOrigin: '0 0' };
}

interface PhoneRibbonProps {
  date: string;
  latest: boolean;
  onOpen(): void;
}

/** Today's ribbon on the phone: a head tab peeking over the page's top edge and a foot tail below its bottom edge. The page content between them is never covered. */
export function PhoneRibbon({ date, latest, onOpen }: PhoneRibbonProps) {
  const { t } = useTranslation();
  const { phone } = RIBBON;
  return (
    <>
      <div className="pointer-events-none absolute z-[4]" style={anchor('0')}>
        <span
          aria-hidden="true"
          data-testid="today-ribbon-head"
          className="pointer-events-none absolute block"
          style={{
            left: -RIBBON.w / 2,
            top: -phone.headRise,
            width: RIBBON.w,
            height: `calc(${phone.headRise + phone.headDepth}px + ${BOOK_FRAME.margin}px * var(${BOOK_SCALE_VAR}, 1))`,
            background: 'var(--book-ribbon)',
            boxShadow: RIBBON_STYLE.shadow,
            borderRadius: '0 0 2px 2px',
          }}
        />
      </div>
      <div className="absolute z-[4]" style={anchor('100%')}>
        <button
          type="button"
          data-testid="today-ribbon"
          data-turn-through="true"
          aria-label={t(latest ? 'book.ribbon.goToLatest' : 'book.ribbon.goToToday', { date })}
          onClick={onOpen}
          className={`absolute border-0 bg-transparent p-0 ${FOCUS}`}
          style={{ left: -phone.hit / 2, top: 0, width: phone.hit, height: phone.hit, cursor: 'pointer' }}
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute block"
            style={{
              left: (phone.hit - RIBBON.w) / 2,
              top: 0,
              width: RIBBON.w,
              height: phone.tailBelow,
              background: 'var(--book-ribbon)',
              boxShadow: RIBBON_STYLE.shadow,
              clipPath: RIBBON_STYLE.clip,
            }}
          />
        </button>
      </div>
    </>
  );
}
