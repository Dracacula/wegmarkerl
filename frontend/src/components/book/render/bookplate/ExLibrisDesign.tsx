import { useTranslation } from 'react-i18next';
import { EX_LIBRIS_STYLE as S } from '../../config/bookplateDesigns';
import { CoverEmblem } from '../CoverEmblem';
import { handLine } from './parts';
import type { BookplateDesignProps } from './types';

/** A double-ruled paper plate with the compass. */
export function ExLibrisDesign({ name }: BookplateDesignProps) {
  const { t } = useTranslation();
  return (
    <div
      className="relative text-center"
      style={{
        padding: `${S.padTop}px ${S.padSide}px ${S.padBottom}px`,
        background: 'var(--book-grain), var(--book-paper)',
        boxShadow: `${S.rules}, var(--book-shadow-photo)`,
        transform: `rotate(${S.rotationDeg}deg)`,
      }}
    >
      <span className="mx-auto block text-[var(--book-green-ink)]" style={{ width: S.emblem, marginBottom: S.emblemGap }}>
        <CoverEmblem name="compass" size={S.emblem} />
      </span>
      <span className="block italic text-[var(--book-ink-3)]" style={{ fontFamily: 'var(--font-serif)', fontSize: S.captionSize }}>
        {t('book.bookplate.belongsTo')}
      </span>
      <div className="mt-1 text-[var(--book-ink)]">{name(handLine(S.nameSize, S.nameMaxLines))}</div>
    </div>
  );
}
