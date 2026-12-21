import { useTranslation } from 'react-i18next';
import { LUGGAGE_TAG_STYLE as S } from '../../config/bookplateDesigns';
import { handLine } from './parts';
import type { BookplateDesignProps } from './types';

/** A kraft tag with a brass eyelet and thread, and a second line for where to return the book. */
export function LuggageTagDesign({ name, note }: BookplateDesignProps) {
  const { t } = useTranslation();
  const eyeletX = S.box.width / 2;
  const reach = S.box.top + S.eyelet.top + S.eyelet.size / 2;
  const C = S.thread.curve;
  const threadStartX = eyeletX + S.box.width * S.thread.bend;
  return (
    <div className="relative" style={{ height: S.height }}>
      <svg aria-hidden="true" width={S.box.width + S.box.left} height={reach} className="pointer-events-none absolute overflow-visible" style={{ left: -S.box.left, top: -S.box.top }}>
        <path
          data-testid="bookplate-thread"
          d={`M${S.box.left + threadStartX} 0C${S.box.left + threadStartX + C.startDx} ${reach * C.startY} ${S.box.left + eyeletX + C.endDx} ${reach * C.endY} ${S.box.left + eyeletX} ${reach}`}
          fill="none"
          stroke="var(--book-thread)"
          strokeWidth={S.thread.width}
        />
      </svg>
      <div
        className="absolute inset-0 text-center"
        style={{
          padding: `${S.padTop}px ${S.padSide}px 0`,
          background: 'var(--book-kraft)',
          clipPath: S.clip,
          transform: `rotate(${S.rotationDeg}deg)`,
          filter: 'drop-shadow(0 2px 4px rgb(40 30 10/.3))',
        }}
      >
        <i
          aria-hidden="true"
          className="absolute rounded-full"
          style={{ left: '50%', top: S.eyelet.top, width: S.eyelet.size, height: S.eyelet.size, marginLeft: -S.eyelet.size / 2, background: 'var(--book-ep-bg)', boxShadow: `0 0 0 ${S.eyelet.ring}px var(--book-brass)` }}
        />
        <span className="font-numeric block font-semibold uppercase text-[var(--book-brass-ink)]" style={{ fontSize: S.captionSize, letterSpacing: '0.12em' }}>
          {t('book.bookplate.belongsTo')}
        </span>
        <div className="text-[var(--book-ink)]" style={{ marginTop: S.nameGap }}>
          {name(handLine(S.nameSize, S.nameMaxLines))}
        </div>
        <i aria-hidden="true" className="block bg-[var(--book-brass-ink)]" style={{ height: 1, margin: `${S.ruleGap}px 0`, opacity: S.ruleOpacity }} />
        <div className="italic text-[var(--book-ink-2)]">{note({ ...handLine(S.noteSize, S.noteMaxLines), fontFamily: 'var(--font-serif)' })}</div>
      </div>
    </div>
  );
}
