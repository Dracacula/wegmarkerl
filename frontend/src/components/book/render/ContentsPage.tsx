import { useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ChevronDown, ChevronRight, EyeOff, Undo2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger, MenuItem } from '@/components/ui/dropdown-menu';
import type { JournalTripDto } from '@/lib/types';
import { CONTENTS_STYLE, PAPER_SELECTION } from '../config/frontMatter';
import { BOOK_LIMITS } from '../config/stage';
import type { JournalBookDocument } from '../domain/bookDocument';
import { contentsPageRows, hasDedication as bookHasDedication, type ContentsDayRow, type ContentsRow } from '../domain/bookSequence';
import { parseChapterDocument } from '../domain/chapterDocument';
import { foldHiddenRows, foldOutFit, rowCapacity } from '../domain/contentsFit';
import { findDay } from '../domain/dayScope';
import { ContentsHeader, RowActions } from '../edit/ContentsEditor';
import { EditableText } from '../edit/EditableText';
import type { BookEdits } from '../edit/useBookEdits';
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
  /** Present while designing: the heading, the dedication and the rows take edits. */
  edits?: BookEdits;
  onJump(leafKey: string): void;
}

const TRUNCATE: CSSProperties = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };
const MONTH_YEAR: Intl.DateTimeFormatOptions = { month: 'long', year: 'numeric' };
const CLAMP2: CSSProperties = { display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: CONTENTS_STYLE.dedicationLines, overflow: 'hidden' };
const FOCUS = 'outline-offset-2 focus-visible:outline-2 focus-visible:outline-[var(--book-focus)]';

function Leader() {
  return <i aria-hidden="true" className="min-w-4 flex-1 self-center border-b-[1.5px] border-dotted border-[var(--book-rule-strong)]" style={{ marginTop: CONTENTS_STYLE.leaderTop }} />;
}

function TodayBadge({ label }: { label: string }) {
  return (
    <small className="font-numeric shrink-0 rounded-[3px] bg-[var(--book-brass-soft)] px-[7px] py-[2px] font-semibold text-[var(--book-brass-ink)]" style={{ fontSize: CONTENTS_STYLE.badgeSize }}>
      {label}
    </small>
  );
}

/** Chapters only, in book order; the open chapter folds out its days. Planned ones are written in pencil. */
export function ContentsPage({ rows, trips, book, today, pageIndex, mode, edits, onJump }: ContentsPageProps) {
  const { t, i18n } = useTranslation();
  const tripById = useMemo(() => new Map(trips.map((trip) => [trip.tripId, trip])), [trips]);
  const hasDedication = bookHasDedication(book);
  const pageSlice = contentsPageRows(rows, pageIndex, hasDedication);
  const heading = book.contents.heading?.trim() || t('book.tabs.contents');
  const dedication = book.contents.dedication?.trim();
  const todayLabel = t('book.ribbon.today');
  const design = mode === 'design' && edits !== undefined;
  const { rows: pageRows, folded } = mode === 'design' ? foldHiddenRows(pageSlice, rowCapacity({ pageIndex, hasDedication })) : { rows: pageSlice.filter((row) => !row.hidden), folded: [] };
  const drawnRows = pageRows.length + (folded.length > 0 ? 1 : 0);
  const list = useRef<HTMLOListElement>(null);
  const shownAgain = useRef<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);

  const dayLabels = (trip: JournalTripDto, day: ContentsDayRow) => {
    const dayId = parseChapterDocument(trip.activeChapter?.documentJson).pages[day.pageIndex]?.dayId;
    const found = findDay(trip, dayId);
    return {
      title: found?.title.trim() || formatPageDate(found?.date, i18n.language, LONG_DAY_FORMAT),
      number: found?.dayNumber ?? null,
      isToday: found?.date === today,
    };
  };

  const chapterRow = (
    heading: ReactNode,
    r: { open: boolean; planned: boolean; hidden: boolean; now: boolean; date: string; number: number | null; onPress(): void; editing: boolean }
  ) => {
    const className = `flex w-full items-baseline gap-[9px] rounded-md border-0 bg-transparent px-2 text-left hover:bg-[var(--book-brass-soft)] ${FOCUS} ${r.planned ? 'italic text-[var(--book-pencil)]' : ''}`;
    const style: CSSProperties = { height: CONTENTS_STYLE.chapterRowH, margin: `0 -${CONTENTS_STYLE.rowBleed}px`, width: `calc(100% + ${2 * CONTENTS_STYLE.rowBleed}px)`, fontSize: CONTENTS_STYLE.chapterSize };
    const content = (
      <>
        <span aria-hidden="true" className="flex shrink-0 items-center self-center text-[var(--book-ink-3)]">
          {r.open ? <ChevronDown width={CONTENTS_STYLE.chevron} height={CONTENTS_STYLE.chevron} /> : <ChevronRight width={CONTENTS_STYLE.chevron} height={CONTENTS_STYLE.chevron} />}
        </span>
        <b className={`min-w-0 ${r.editing ? 'flex-1' : ''} ${r.open ? 'font-semibold' : 'font-medium'} ${r.planned ? 'font-normal' : ''} ${r.hidden ? 'text-[var(--book-pencil)] line-through' : ''}`} style={r.editing ? undefined : TRUNCATE}>
          {heading}
        </b>
        <small className="font-numeric shrink-0 text-[var(--book-ink-3)]" style={{ fontSize: CONTENTS_STYLE.chapterDateSize, letterSpacing: '0.04em', whiteSpace: 'nowrap' }}>
          {r.hidden ? t('book.contents.hidden') : r.date}
        </small>
        {r.now && <TodayBadge label={todayLabel} />}
        <Leader />
        <span data-testid="contents-page-number" className="font-numeric min-w-5 shrink-0 text-right font-semibold tabular-nums text-[var(--book-ink-2)]" style={{ fontSize: CONTENTS_STYLE.numberSize }}>
          {r.number}
        </span>
      </>
    );
    return r.editing ? (
      <div className={className} style={style}>
        {content}
      </div>
    ) : (
      <button type="button" onClick={r.onPress} className={className} style={style}>
        {content}
      </button>
    );
  };

  return (
    <div
      data-testid="book-contents"
      className="absolute flex flex-col text-[var(--book-ink)]"
      style={{ left: CONTENTS_STYLE.left, right: CONTENTS_STYLE.right, top: CONTENTS_STYLE.top, bottom: CONTENTS_STYLE.listBottom, fontFamily: 'var(--font-serif)' }}
    >
      {pageIndex === 0 &&
        (design ? (
          <ContentsHeader heading={book.contents.heading ?? ''} dedication={book.contents.dedication ?? ''} fallbackHeading={t('book.tabs.contents')} edits={edits} />
        ) : (
          <header className="shrink-0">
            <h3 className="font-medium" style={{ ...TRUNCATE, fontSize: CONTENTS_STYLE.headingSize, lineHeight: 1, letterSpacing: '-0.025em' }}>
              {heading}
            </h3>
            {dedication && (
              <p className="text-[var(--book-ink-2)]" style={{ ...CLAMP2, marginTop: CONTENTS_STYLE.dedicationGap, fontFamily: 'var(--font-hand)', fontSize: CONTENTS_STYLE.dedicationSize, lineHeight: `${CONTENTS_STYLE.dedicationLine}px` }}>
                {dedication}
              </p>
            )}
          </header>
        ))}
      <ol ref={list} tabIndex={-1} data-testid="contents-list" className="min-h-0 flex-1 overflow-hidden outline-none" style={{ marginTop: pageIndex === 0 ? CONTENTS_STYLE.listTop : 0 }}>
        {pageRows.flatMap((row) => {
          const trip = tripById.get(row.tripId);
          if (!trip) return [];
          const open = row.days.length > 0;
          const fit = foldOutFit({ pageIndex, chapterRows: drawnRows, hasDedication, days: row.days.length });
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
              data-picked={design && picked === row.tripId ? 'true' : undefined}
              data-trip-id={row.tripId}
              className="group relative"
            >
              {chapterRow(
                renaming === row.tripId ? (
                  <EditableText
                    autoFocus
                    testId="contents-row-title"
                    label={t('book.contents.rename')}
                    value={book.contents.chapters[row.tripId]?.title ?? ''}
                    fallback={trip.title}
                    max={BOOK_LIMITS.textChars}
                    className={PAPER_SELECTION}
                    onChange={(text) => edits?.contents.renameChapter(row.tripId, text)}
                    onBegin={edits?.begin}
                    onCancel={edits?.cancel}
                    onCommit={() => {
                      edits?.settle();
                      setRenaming(null);
                    }}
                  />
                ) : (
                  title
                ),
                { open, planned, hidden: row.hidden, now, date, number: row.number, onPress: () => (design ? setPicked(row.tripId) : onJump(row.leafKey)), editing: renaming === row.tripId }
              )}
              {design && edits && (
                <RowActions
                  hidden={row.hidden}
                  shown={picked === row.tripId}
                  onRename={() => setRenaming(row.tripId)}
                  onHide={() => edits.contents.setHidden(row.tripId, true)}
                  onShow={() => edits.contents.setHidden(row.tripId, false)}
                />
              )}
            </li>,
            ...row.days.slice(0, fit.shown).map((day) => {
              const label = dayLabels(trip, day);
              return (
                <li key={day.leafKey} data-testid="contents-day" data-today={label.isToday ? 'true' : undefined} data-upcoming={day.upcoming ? 'true' : undefined}>
                  <button
                    type="button"
                    onClick={() => onJump(day.leafKey)}
                    className={`flex w-full items-baseline gap-[9px] rounded-md border-0 bg-transparent text-left hover:bg-[var(--book-brass-soft)] ${FOCUS} ${day.upcoming ? 'text-[var(--book-pencil)]' : ''}`}
                    style={{ height: CONTENTS_STYLE.dayRowH, margin: `0 -${CONTENTS_STYLE.rowBleed}px`, padding: `0 ${CONTENTS_STYLE.rowBleed}px 0 ${CONTENTS_STYLE.dayIndent}px`, width: `calc(100% + ${2 * CONTENTS_STYLE.rowBleed}px)`, fontFamily: 'var(--font-hand)', fontSize: CONTENTS_STYLE.daySize }}
                  >
                    <b className="min-w-0 font-normal" style={TRUNCATE}>
                      {label.title}
                    </b>
                    {label.number !== null && (
                      <small className="font-numeric shrink-0 text-[var(--book-ink-3)]" style={{ fontSize: CONTENTS_STYLE.dayLabelSize, whiteSpace: 'nowrap' }}>
                        {t('book.page.day', { number: label.number })}
                      </small>
                    )}
                    {label.isToday && <TodayBadge label={todayLabel} />}
                    <Leader />
                    <span data-testid="contents-day-number" className="font-numeric shrink-0 text-right font-semibold tabular-nums text-[var(--book-ink-2)]" style={{ fontSize: CONTENTS_STYLE.dayNumberSize }}>
                      {day.number}
                    </span>
                  </button>
                </li>
              );
            }),
            ...(fit.more > 0
              ? [
                  <li key={`${row.leafKey}:more`} data-testid="contents-more-days">
                    <button
                      type="button"
                      onClick={() => onJump(row.leafKey)}
                      className={`flex w-full items-baseline rounded-md border-0 bg-transparent text-left text-[var(--book-ink-3)] hover:bg-[var(--book-brass-soft)] ${FOCUS}`}
                      style={{ height: CONTENTS_STYLE.dayRowH, margin: `0 -${CONTENTS_STYLE.rowBleed}px`, padding: `0 ${CONTENTS_STYLE.rowBleed}px 0 ${CONTENTS_STYLE.dayIndent}px`, width: `calc(100% + ${2 * CONTENTS_STYLE.rowBleed}px)`, fontFamily: 'var(--font-hand)', fontSize: CONTENTS_STYLE.daySize, ...TRUNCATE }}
                    >
                      {t('book.contents.moreDays', { count: fit.more })}
                    </button>
                  </li>,
                ]
              : []),
          ];
        })}
        {design && edits && folded.length > 0 && (
          <li data-testid="contents-hidden-more">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className={`flex w-full items-center gap-[9px] rounded-md border-0 bg-transparent px-2 text-left text-[var(--book-pencil)] hover:bg-[var(--book-brass-soft)] ${FOCUS}`}
                  style={{ height: CONTENTS_STYLE.chapterRowH, margin: `0 -${CONTENTS_STYLE.rowBleed}px`, width: `calc(100% + ${2 * CONTENTS_STYLE.rowBleed}px)`, fontSize: CONTENTS_STYLE.chapterDateSize + 3 }}
                >
                  <EyeOff aria-hidden="true" width={CONTENTS_STYLE.chevron} height={CONTENTS_STYLE.chevron} className="shrink-0" />
                  <span style={TRUNCATE}>{t('book.contents.moreHidden', { count: folded.length })}</span>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                onCloseAutoFocus={(event) => {
                  // The fold row may be gone by now; the focus goes to what the person just brought back, never to the body.
                  if (shownAgain.current === null) return;
                  event.preventDefault();
                  const id = shownAgain.current;
                  shownAgain.current = null;
                  const row = list.current?.querySelector<HTMLElement>(`[data-trip-id="${id}"] button`);
                  (row ?? list.current)?.focus();
                }}
              >
                {folded.map((row) => (
                  <MenuItem
                    key={row.tripId}
                    onSelect={() => {
                      shownAgain.current = row.tripId;
                      edits.contents.setHidden(row.tripId, false);
                    }}
                  >
                    <Undo2 aria-hidden="true" width={15} height={15} className="shrink-0 text-[var(--ink-muted)]" />
                    <span className="min-w-0 truncate">{row.titleOverride?.trim() || tripById.get(row.tripId)?.title}</span>
                    <small className="ml-auto shrink-0 pl-3.5 text-[11.5px] text-[var(--ink-muted)]">{t('book.contents.showAgain')}</small>
                  </MenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </li>
        )}
      </ol>
    </div>
  );
}
