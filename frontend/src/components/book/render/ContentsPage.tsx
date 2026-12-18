import { useMemo, type CSSProperties } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { JournalTripDto } from '@/lib/types';
import { CONTENTS_STYLE } from '../config/frontMatter';
import { CONTENTS_ROWS_PER_PAGE } from '../config/stage';
import type { JournalBookDocument } from '../domain/bookDocument';
import type { ContentsDayRow, ContentsRow } from '../domain/bookSequence';
import { parseChapterDocument } from '../domain/chapterDocument';
import { findDay } from '../domain/dayScope';
import { formatPageDate, LONG_DAY_FORMAT } from './pageDates';
import type { StageMode } from './PageRenderContext';

interface ContentsPageProps {
  rows: readonly ContentsRow[];
  trips: readonly JournalTripDto[];
  book: JournalBookDocument;
  /** The server's date; never the browser clock. */
  today: string;
  /** Which contents page this is; a long book continues the list on the next one. */
  pageIndex: number;
  mode: StageMode;
  onJump(leafKey: string): void;
}

const TRUNCATE: CSSProperties = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };
const MONTH_YEAR: Intl.DateTimeFormatOptions = { month: 'long', year: 'numeric' };
const FOCUS = 'outline-offset-2 focus-visible:outline-2 focus-visible:outline-[var(--book-focus)]';

function Leader() {
  return <i aria-hidden="true" className="min-w-4 flex-1 self-center border-b-[1.5px] border-dotted border-[var(--book-rule-strong)]" style={{ marginTop: 9 }} />;
}

function TodayBadge({ label }: { label: string }) {
  return (
    <small className="font-numeric shrink-0 rounded-[3px] bg-[var(--book-brass-soft)] px-[7px] py-[2px] font-semibold text-[var(--book-brass-ink)]" style={{ fontSize: 12 }}>
      {label}
    </small>
  );
}

/** Chapters only, in book order; the open chapter folds out its days. Planned ones are written in pencil. */
export function ContentsPage({ rows, trips, book, today, pageIndex, mode, onJump }: ContentsPageProps) {
  const { t, i18n } = useTranslation();
  const tripById = useMemo(() => new Map(trips.map((trip) => [trip.tripId, trip])), [trips]);
  const visible = rows.filter((row) => mode === 'design' || !row.hidden);
  const pageRows = visible.slice(pageIndex * CONTENTS_ROWS_PER_PAGE, (pageIndex + 1) * CONTENTS_ROWS_PER_PAGE);
  const heading = book.contents.heading?.trim() || t('book.tabs.contents');
  const dedication = book.contents.dedication?.trim();
  const todayLabel = t('book.ribbon.today');

  const dayLabels = (trip: JournalTripDto, day: ContentsDayRow) => {
    const dayId = parseChapterDocument(trip.activeChapter?.documentJson).pages[day.pageIndex]?.dayId;
    const found = findDay(trip, dayId);
    return {
      title: found?.title.trim() || formatPageDate(found?.date, i18n.language, LONG_DAY_FORMAT),
      number: found?.dayNumber ?? null,
      isToday: found?.date === today,
    };
  };

  return (
    <div
      data-testid="book-contents"
      className="absolute flex flex-col text-[var(--book-ink)]"
      style={{ left: CONTENTS_STYLE.left, right: CONTENTS_STYLE.right, top: CONTENTS_STYLE.top, bottom: CONTENTS_STYLE.listBottom, fontFamily: 'var(--font-serif)' }}
    >
      {pageIndex === 0 && (
        <header className="shrink-0">
          <h3 className="font-medium" style={{ ...TRUNCATE, fontSize: CONTENTS_STYLE.headingSize, lineHeight: 1, letterSpacing: '-0.025em' }}>
            {heading}
          </h3>
          {dedication && (
            <p className="mt-3 line-clamp-2 text-[var(--book-ink-2)]" style={{ fontFamily: 'var(--font-hand)', fontSize: CONTENTS_STYLE.dedicationSize, lineHeight: `${CONTENTS_STYLE.dedicationLine}px` }}>
              {dedication}
            </p>
          )}
        </header>
      )}
      <ol className="min-h-0 flex-1 overflow-y-auto" style={{ marginTop: pageIndex === 0 ? CONTENTS_STYLE.listTop : 0 }}>
        {pageRows.flatMap((row) => {
          const trip = tripById.get(row.tripId);
          if (!trip) return [];
          const open = row.days.length > 0;
          const now = trip.days?.some((d) => d.date === today) ?? false;
          const planned = row.planned && !row.hidden;
          const title = row.titleOverride?.trim() || trip.title;
          const date = formatPageDate(trip.startDate, i18n.language, MONTH_YEAR);
          return [
            <li
              key={row.leafKey}
              data-testid="contents-row"
              data-open={open ? 'true' : undefined}
              data-planned={planned ? 'true' : undefined}
              data-hidden={row.hidden ? 'true' : undefined}
              data-now={now ? 'true' : undefined}
            >
              <button
                type="button"
                onClick={() => onJump(row.leafKey)}
                className={`flex w-full items-baseline gap-[9px] rounded-md border-0 bg-transparent px-2 text-left hover:bg-[var(--book-brass-soft)] ${FOCUS} ${planned ? 'italic text-[var(--book-pencil)]' : ''}`}
                style={{ height: CONTENTS_STYLE.chapterRowH, margin: '0 -8px', width: 'calc(100% + 16px)', fontSize: 17 }}
              >
                <span aria-hidden="true" className="flex shrink-0 items-center self-center text-[var(--book-ink-3)]">
                  {open ? <ChevronDown width={14} height={14} /> : <ChevronRight width={14} height={14} />}
                </span>
                <b
                  className={`min-w-0 ${open ? 'font-semibold' : 'font-medium'} ${planned ? 'font-normal' : ''} ${row.hidden ? 'text-[var(--book-pencil)] line-through' : ''}`}
                  style={TRUNCATE}
                >
                  {title}
                </b>
                <small className="font-numeric shrink-0 text-[var(--book-ink-3)]" style={{ fontSize: 12, letterSpacing: '0.04em', whiteSpace: 'nowrap' }}>
                  {row.hidden ? t('book.contents.hidden') : date}
                </small>
                {now && <TodayBadge label={todayLabel} />}
                <Leader />
                <span data-testid="contents-page-number" className="font-numeric min-w-5 shrink-0 text-right font-semibold tabular-nums text-[var(--book-ink-2)]" style={{ fontSize: 14 }}>
                  {row.number}
                </span>
              </button>
            </li>,
            ...row.days.map((day) => {
              const label = dayLabels(trip, day);
              return (
                <li key={day.leafKey} data-testid="contents-day" data-today={label.isToday ? 'true' : undefined} data-upcoming={day.upcoming ? 'true' : undefined}>
                  <button
                    type="button"
                    onClick={() => onJump(day.leafKey)}
                    className={`flex w-full items-baseline gap-[9px] rounded-md border-0 bg-transparent text-left hover:bg-[var(--book-brass-soft)] ${FOCUS} ${day.upcoming ? 'text-[var(--book-pencil)]' : ''}`}
                    style={{ height: CONTENTS_STYLE.dayRowH, margin: '0 -8px', padding: `0 8px 0 ${CONTENTS_STYLE.dayIndent}px`, width: 'calc(100% + 16px)', fontFamily: 'var(--font-hand)', fontSize: 15.5 }}
                  >
                    <b className="min-w-0 font-normal" style={TRUNCATE}>
                      {label.title}
                    </b>
                    {label.number !== null && (
                      <small className="font-numeric shrink-0 text-[var(--book-ink-3)]" style={{ fontSize: 11.5, whiteSpace: 'nowrap' }}>
                        {t('book.page.day', { number: label.number })}
                      </small>
                    )}
                    {label.isToday && <TodayBadge label={todayLabel} />}
                    <Leader />
                    <span data-testid="contents-day-number" className="font-numeric shrink-0 text-right font-semibold tabular-nums text-[var(--book-ink-2)]" style={{ fontSize: 13 }}>
                      {day.number}
                    </span>
                  </button>
                </li>
              );
            }),
          ];
        })}
      </ol>
    </div>
  );
}
