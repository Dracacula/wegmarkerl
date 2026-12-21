import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { CONTENTS_STYLE } from '../../config/frontMatter';

export const FOCUS = 'outline-offset-2 focus-visible:outline-2 focus-visible:outline-[var(--book-focus)]';
export const TRUNCATE: CSSProperties = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };

/** A row's button reaches a little past the list, so its hover and focus read as a row and the text stays on the margin. */
export const rowBox = (height: number): CSSProperties => ({
  height,
  margin: `0 -${CONTENTS_STYLE.rowBleed}px`,
  width: `calc(100% + ${2 * CONTENTS_STYLE.rowBleed}px)`,
});

export function TodayBadge() {
  const { t } = useTranslation();
  return (
    <small className="font-numeric shrink-0 rounded-[3px] bg-[var(--book-brass-soft)] px-[7px] py-[2px] font-semibold text-[var(--book-brass-ink)]" style={{ fontSize: CONTENTS_STYLE.badgeSize }}>
      {t('book.ribbon.today')}
    </small>
  );
}

/** "+N more": opens the chapter whose days did not fit. */
export function MoreButton({ count, onPress, className = '', style }: { count: number; onPress(): void; className?: string; style?: CSSProperties }) {
  const { t } = useTranslation();
  return (
    <button type="button" data-testid="contents-more" onClick={onPress} className={`font-numeric border-0 bg-transparent p-0 text-left font-semibold text-[var(--book-brass-ink)] hover:underline ${FOCUS} ${className}`} style={style}>
      {t('book.contents.more', { count })}
    </button>
  );
}
