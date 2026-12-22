import type { CSSProperties } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { CONTENTS_STYLE } from '../../config/frontMatter';
import { MoreButton, rowBox, TodayBadge, TRUNCATE } from './parts';
import type { ContentsDayEntry, ContentsDesignProps, ContentsEntry } from './types';
import { FOCUS } from '../../config/shell';

function Leader() {
  return <i aria-hidden="true" className="flex-1 self-center border-b-[1.5px] border-dotted border-[var(--book-rule-strong)]" style={{ minWidth: CONTENTS_STYLE.leaderMinW, marginTop: CONTENTS_STYLE.leaderTop }} />;
}

const FOLIO = 'font-numeric shrink-0 text-right font-semibold tabular-nums text-[var(--book-ink-2)]';

/** Dotted leaders to the folio; the open chapter's days fold out beneath it. */
export function LedgerDesign({ entries, item, title, editing, onPress, onJump }: ContentsDesignProps) {
  const { t } = useTranslation();

  const chapter = (entry: ContentsEntry) => {
    const className = `flex w-full items-baseline gap-[9px] rounded-md border-0 bg-transparent px-2 text-left hover:bg-[var(--book-brass-soft)] ${FOCUS} ${entry.planned && !entry.hidden ? 'italic text-[var(--book-pencil)]' : ''}`;
    const style: CSSProperties = { ...rowBox(CONTENTS_STYLE.chapterRowH), fontSize: CONTENTS_STYLE.chapterSize };
    const typing = editing(entry);
    const planned = entry.planned && !entry.hidden;
    const Chevron = entry.open ? ChevronDown : ChevronRight;
    const content = (
      <>
        <span aria-hidden="true" className="flex shrink-0 items-center self-center text-[var(--book-ink-3)]">
          <Chevron width={CONTENTS_STYLE.chevron} height={CONTENTS_STYLE.chevron} />
        </span>
        <b className={`min-w-0 ${typing ? 'flex-1' : ''} ${entry.open ? 'font-semibold' : 'font-medium'} ${planned ? 'font-normal' : ''} ${entry.hidden ? 'text-[var(--book-pencil)] line-through' : ''}`} style={typing ? undefined : TRUNCATE}>
          {title(entry)}
        </b>
        <small className="font-numeric shrink-0 text-[var(--book-ink-3)]" style={{ fontSize: CONTENTS_STYLE.chapterDateSize, letterSpacing: '0.04em', whiteSpace: 'nowrap' }}>
          {entry.hidden ? t('book.contents.hidden') : entry.date}
        </small>
        <Leader />
        <span data-testid="contents-page-number" className={FOLIO} style={{ minWidth: 20, fontSize: CONTENTS_STYLE.numberSize }}>
          {entry.pageNumber}
        </span>
      </>
    );
    return typing ? (
      <div className={className} style={style}>
        {content}
      </div>
    ) : (
      <button type="button" onClick={() => onPress(entry)} className={className} style={style}>
        {content}
      </button>
    );
  };

  const day = (d: ContentsDayEntry) => (
    <li key={d.leafKey} data-testid="contents-day" data-today={d.isToday ? 'true' : undefined} data-upcoming={d.upcoming ? 'true' : undefined}>
      <button
        type="button"
        onClick={() => onJump(d.leafKey)}
        className={`flex w-full items-baseline gap-[9px] rounded-md border-0 bg-transparent text-left hover:bg-[var(--book-brass-soft)] ${FOCUS} ${d.upcoming ? 'text-[var(--book-pencil)]' : ''}`}
        style={{ ...rowBox(CONTENTS_STYLE.dayRowH), padding: `0 ${CONTENTS_STYLE.rowBleed}px 0 ${CONTENTS_STYLE.dayIndent}px`, fontFamily: 'var(--font-hand)', fontSize: CONTENTS_STYLE.daySize }}
      >
        <b className="min-w-0 font-normal" style={TRUNCATE}>
          {d.title}
        </b>
        {d.dayNumber !== null && (
          <small className="font-numeric shrink-0 text-[var(--book-ink-3)]" style={{ fontSize: CONTENTS_STYLE.dayLabelSize, whiteSpace: 'nowrap' }}>
            {t('book.page.day', { number: d.dayNumber })}
          </small>
        )}
        {d.isToday && <TodayBadge />}
        <Leader />
        <span data-testid="contents-day-number" className={FOLIO} style={{ fontSize: CONTENTS_STYLE.dayNumberSize }}>
          {d.pageNumber}
        </span>
      </button>
    </li>
  );

  return entries.flatMap((entry) => [
    item(entry, chapter(entry)),
    ...entry.days.map(day),
    ...(entry.more > 0
      ? [
          <li key={`${entry.leafKey}:more`} data-testid="contents-more-days">
            <MoreButton
              count={entry.more}
              onPress={() => onJump(entry.leafKey)}
              className="flex w-full items-baseline rounded-md hover:bg-[var(--book-brass-soft)]"
              style={{ ...rowBox(CONTENTS_STYLE.dayRowH), padding: `0 ${CONTENTS_STYLE.rowBleed}px 0 ${CONTENTS_STYLE.dayIndent}px`, fontSize: CONTENTS_STYLE.dayLabelSize + 1, ...TRUNCATE }}
            />
          </li>,
        ]
      : []),
  ]);
}
