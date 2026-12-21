import { useTranslation } from 'react-i18next';
import { LIBRARY_CARD_STYLE as S } from '../../config/bookplateDesigns';
import { handLine } from './parts';
import type { BookplateDesignProps } from './types';

const LINE = 'color-mix(in srgb, var(--book-ink-3) 55%, transparent)';

/** An index card: OWNER under a red head rule, then ruled lines for the name and the note. */
export function LibraryCardDesign({ name, note }: BookplateDesignProps) {
  const { t } = useTranslation();
  return (
    <div
      className="relative"
      style={{
        padding: `${S.headRuleTop + S.headRuleWidth}px ${S.padSide}px ${S.padBottom}px`,
        background: `linear-gradient(var(--book-paper) ${S.headRuleTop - S.edgeBlur}px, var(--book-chalk) ${S.headRuleTop}px ${S.headRuleTop + S.headRuleWidth}px, var(--book-paper) ${S.headRuleTop + S.headRuleWidth + S.edgeBlur}px)`,
        boxShadow: 'var(--book-shadow-photo)',
        transform: `rotate(${S.rotationDeg}deg)`,
      }}
    >
      <span className="font-numeric absolute font-semibold uppercase text-[var(--book-ink-2)]" style={{ left: S.padSide, top: S.padTop, fontSize: S.captionSize, letterSpacing: '0.1em' }}>
        {t('book.bookplate.owner')}
      </span>
      <div
        className="text-[var(--book-ink)]"
        style={{
          minHeight: S.lines * S.lineH,
          backgroundImage: `repeating-linear-gradient(transparent 0 ${S.lineH - S.lineWidth - 2 * S.edgeBlur}px, ${LINE} ${S.lineH - S.lineWidth - S.edgeBlur}px ${S.lineH - S.edgeBlur}px, transparent ${S.lineH}px)`,
        }}
      >
        {name(handLine(S.nameSize, S.nameMaxLines, `${S.lineH}px`))}
        <div className="text-[var(--book-ink-3)]">{note(handLine(S.noteSize, S.noteMaxLines, `${S.lineH}px`))}</div>
      </div>
    </div>
  );
}
