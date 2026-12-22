import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { ROUTE_STYLE } from '../../config/contentsDesigns';
import { CONTENTS_STYLE } from '../../config/frontMatter';
import { MoreButton, rowBox, TodayBadge, TRUNCATE } from './parts';
import type { ContentsDesignProps, ContentsEntry } from './types';
import { FOCUS } from '../../config/shell';

const entryHeight = (entry: ContentsEntry) => CONTENTS_STYLE.chapterRowH + (entry.days.length + (entry.more > 0 ? 1 : 0)) * CONTENTS_STYLE.dayRowH;
const textPad = ROUTE_STYLE.indent + CONTENTS_STYLE.rowBleed;
const pointAt = (size: number): CSSProperties => ({ position: 'absolute', left: CONTENTS_STYLE.rowBleed + ROUTE_STYLE.lineLeft - size / 2, width: size, height: size, borderRadius: '50%' });

/** A dashed travel line with a waypoint per chapter in its tab colour; the days are numbered stops along it. */
export function RouteDesign({ entries, item, title, editing, onPress, onJump }: ContentsDesignProps) {
  const { t } = useTranslation();
  if (entries.length === 0) return null;
  const last = entries[entries.length - 1];
  const lastHalf = last.days.length + last.more > 0 ? CONTENTS_STYLE.dayRowH / 2 : CONTENTS_STYLE.chapterRowH / 2;
  const lineTop = CONTENTS_STYLE.chapterRowH / 2;
  const lineHeight = entries.reduce((sum, entry) => sum + entryHeight(entry), 0) - lineTop - lastHalf;

  const chapter = (entry: ContentsEntry) => {
    const typing = editing(entry);
    const planned = entry.planned && !entry.hidden;
    const className = `relative flex w-full flex-col justify-center rounded-md border-0 bg-transparent text-left hover:bg-[var(--book-brass-soft)] ${FOCUS} ${planned ? 'text-[var(--book-pencil)]' : ''}`;
    const style: CSSProperties = { ...rowBox(CONTENTS_STYLE.chapterRowH), paddingLeft: textPad, paddingRight: CONTENTS_STYLE.rowBleed };
    const content = (
      <>
        <i aria-hidden="true" data-testid="route-waypoint" style={{ ...pointAt(ROUTE_STYLE.waypoint), background: entry.colour, boxShadow: '0 0 0 2px var(--book-paper)' }} />
        <b className={`min-w-0 font-medium ${planned ? 'italic' : ''} ${entry.hidden ? 'text-[var(--book-pencil)] line-through' : ''}`} style={{ ...(typing ? {} : TRUNCATE), fontSize: ROUTE_STYLE.titleSize, lineHeight: '20px' }}>
          {title(entry)}
        </b>
        <small className="font-numeric text-[var(--book-ink-3)]" style={{ ...TRUNCATE, fontSize: ROUTE_STYLE.subSize, lineHeight: '15px', letterSpacing: '0.03em' }}>
          {entry.hidden ? t('book.contents.hidden') : t('book.contents.route.dateAndPage', { date: entry.date, page: entry.pageNumber })}
        </small>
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

  return (
    <>
      <li aria-hidden="true" data-testid="route-line" className="pointer-events-none absolute" style={{ left: ROUTE_STYLE.lineLeft - ROUTE_STYLE.lineWidth / 2, top: lineTop, height: lineHeight, borderLeft: `${ROUTE_STYLE.lineWidth}px dashed var(--book-pencil)` }} />
      {entries.flatMap((entry) => [
        item(entry, chapter(entry)),
        ...entry.days.map((d) => (
          <li key={d.leafKey} data-testid="contents-day" data-today={d.isToday ? 'true' : undefined} data-upcoming={d.upcoming ? 'true' : undefined}>
            <button
              type="button"
              onClick={() => onJump(d.leafKey)}
              className={`relative flex w-full items-baseline gap-2 rounded-md border-0 bg-transparent text-left hover:bg-[var(--book-brass-soft)] ${FOCUS} ${d.upcoming ? 'text-[var(--book-pencil)]' : ''}`}
              style={{ ...rowBox(CONTENTS_STYLE.dayRowH), paddingLeft: textPad, paddingRight: CONTENTS_STYLE.rowBleed, fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: ROUTE_STYLE.stopSize }}
            >
              <i aria-hidden="true" style={{ ...pointAt(6), top: '50%', marginTop: -3, background: 'var(--book-ink-3)' }} />
              <span data-testid="route-stop-number" className="font-numeric shrink-0 not-italic font-semibold tabular-nums text-[var(--book-ink-3)]" style={{ minWidth: ROUTE_STYLE.stopNumberW, fontSize: CONTENTS_STYLE.dayLabelSize + 1 }}>
                {d.dayNumber}
              </span>
              <b className="min-w-0 font-normal" style={TRUNCATE}>
                {d.title}
              </b>
              {d.isToday && <TodayBadge />}
            </button>
          </li>
        )),
        ...(entry.more > 0
          ? [
              <li key={`${entry.leafKey}:more`} data-testid="contents-more-days">
                <MoreButton
                  count={entry.more}
                  onPress={() => onJump(entry.leafKey)}
                  className="flex w-full items-center rounded-md hover:bg-[var(--book-brass-soft)]"
                  style={{ ...rowBox(CONTENTS_STYLE.dayRowH), paddingLeft: textPad + ROUTE_STYLE.stopNumberW + 8, fontSize: CONTENTS_STYLE.dayLabelSize + 1 }}
                />
              </li>,
            ]
          : []),
      ])}
    </>
  );
}
