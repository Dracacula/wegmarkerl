import type { CSSProperties, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { CONTENTS_STYLE } from '../../config/frontMatter';
import { FOCUS } from '../../config/shell';
import type { ContentsDayEntry, ContentsEntry } from './types';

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

export const HIDDEN_TITLE = 'text-[var(--book-pencil)] line-through';

export const isPlanned = (entry: ContentsEntry) => entry.planned && !entry.hidden;

/** A chapter's row: a button, unless its title is being typed. */
export function ChapterPress({ typing, onPress, className, style, children }: { typing: boolean; onPress(): void; className: string; style: CSSProperties; children: ReactNode }) {
  return typing ? (
    <div className={className} style={style}>
      {children}
    </div>
  ) : (
    <button type="button" onClick={onPress} className={className} style={style}>
      {children}
    </button>
  );
}

export function DayItem({ day, onJump, className, style, children }: { day: ContentsDayEntry; onJump(leafKey: string): void; className: string; style: CSSProperties; children: ReactNode }) {
  return (
    <li data-testid="contents-day" data-today={day.isToday ? 'true' : undefined} data-upcoming={day.upcoming ? 'true' : undefined}>
      <button
        type="button"
        onClick={() => onJump(day.leafKey)}
        className={`flex w-full items-baseline rounded-md border-0 bg-transparent text-left hover:bg-[var(--book-brass-soft)] ${FOCUS} ${day.upcoming ? 'text-[var(--book-pencil)]' : ''} ${className}`}
        style={style}
      >
        {children}
      </button>
    </li>
  );
}

export function MoreItem({ entry, onJump, className, style }: { entry: ContentsEntry; onJump(leafKey: string): void; className: string; style: CSSProperties }) {
  return (
    <li data-testid="contents-more-days">
      <MoreButton count={entry.more} onPress={() => onJump(entry.leafKey)} className={`flex w-full rounded-md hover:bg-[var(--book-brass-soft)] ${className}`} style={style} />
    </li>
  );
}
