import { useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { EyeOff, Undo2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger, MenuItem } from '@/components/ui/dropdown-menu';
import type { JournalTripDto } from '@/lib/types';
import { CHAPTER_COLOUR_TOKENS } from '../config/contentsDesigns';
import { CONTENTS_STYLE, PAPER_SELECTION } from '../config/frontMatter';
import { BOOK_LIMITS } from '../config/stage';
import type { JournalBookDocument } from '../domain/bookDocument';
import { contentsPageRows, hasDedication as bookHasDedication, type ContentsDayRow, type ContentsRow } from '../domain/bookSequence';
import { parseChapterDocument } from '../domain/chapterDocument';
import { resolveChapterTab } from '../domain/chapterTabs';
import { resolveContentsDays } from '../domain/contentsDays';
import { foldHiddenRows, rowCapacity } from '../domain/contentsFit';
import { findDay } from '../domain/dayScope';
import { ContentsHeader, RowActions } from '../controls/ContentsEditor';
import { EditableText } from '../controls/EditableText';
import type { BookEdits } from '../state/editingApi';
import { formatPageDate, LONG_DAY_FORMAT } from './pageDates';
import { contentsDesignOf } from './contents';
import { TRUNCATE } from './contents/parts';
import type { ContentsDayEntry, ContentsEntry } from './contents/types';
import type { StageMode } from './PageRenderContext';
import { FOCUS } from '../config/shell';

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

const MONTH_YEAR: Intl.DateTimeFormatOptions = { month: 'long', year: 'numeric' };
const CLAMP2: CSSProperties = { display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: CONTENTS_STYLE.dedicationLines, overflow: 'hidden' };

/** Chapters only, in book order; the open chapter folds out its days. Planned ones are written in pencil. */
export function ContentsPage({ rows, trips, book, today, pageIndex, mode, edits, onJump }: ContentsPageProps) {
  const { t, i18n } = useTranslation();
  const tripById = useMemo(() => new Map(trips.map((trip) => [trip.tripId, trip])), [trips]);
  const hasDedication = bookHasDedication(book);
  const pageSlice = contentsPageRows(rows, pageIndex, hasDedication);
  const heading = book.contents.heading?.trim() || t('book.tabs.contents');
  const dedication = book.contents.dedication?.trim();
  const design = mode === 'design' && edits !== undefined;
  const { rows: pageRows, folded } = mode === 'design' ? foldHiddenRows(pageSlice, rowCapacity({ pageIndex, hasDedication })) : { rows: pageSlice.filter((row) => !row.hidden), folded: [] };
  const drawnRows = pageRows.length + (folded.length > 0 ? 1 : 0);
  const list = useRef<HTMLOListElement>(null);
  const shownAgain = useRef<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);

  const dayLabels = (trip: JournalTripDto, day: ContentsDayRow): ContentsDayEntry => {
    const dayId = parseChapterDocument(trip.activeChapter?.documentJson).pages[day.pageIndex]?.dayId;
    const found = findDay(trip, dayId);
    return {
      leafKey: day.leafKey,
      title: found?.title.trim() || formatPageDate(found?.date, i18n.language, LONG_DAY_FORMAT),
      dayNumber: found?.dayNumber ?? null,
      pageNumber: day.number,
      isToday: found?.date === today,
      upcoming: day.upcoming,
    };
  };

  const listed = rows.filter((row) => !row.hidden);
  const tripIds = rows.map((row) => row.tripId);
  const daysMode = resolveContentsDays(book.contents.days, listed.length);
  const contentsDesign = contentsDesignOf(book.contents.design);
  const drawn = pageRows.filter((row) => tripById.has(row.tripId));
  const folds = contentsDesign.fold({
    counts: drawn.map((row) => row.days.length),
    mode: daysMode === 'all' ? 'all' : 'current',
    pageIndex,
    chapterRows: drawnRows,
    hasDedication,
  });
  const entries: ContentsEntry[] = drawn.map((row, i) => {
    const trip = tripById.get(row.tripId)!;
    const fit = folds[i];
    const colourId = resolveChapterTab(book, row.tripId, tripIds).colour;
    return {
      leafKey: row.leafKey,
      tripId: row.tripId,
      title: row.titleOverride?.trim() || trip.title,
      date: formatPageDate(trip.startDate, i18n.language, MONTH_YEAR),
      pageNumber: row.number,
      planned: row.planned,
      hidden: row.hidden,
      open: row.days.length > 0,
      colour: CHAPTER_COLOUR_TOKENS[colourId],
      dayTotal: row.dayCount,
      days: row.days.slice(0, fit.shown).map((day) => dayLabels(trip, day)),
      more: fit.more,
    };
  });
  const entryOf = new Map(drawn.map((row) => [row.tripId, row]));

  const item = (entry: ContentsEntry, body: ReactNode) => {
    const row = entryOf.get(entry.tripId)!;
    const now = tripById.get(row.tripId)?.days?.some((d) => d.date === today) ?? false;
    return (
      <li
        key={entry.leafKey}
        data-testid="contents-row"
        data-turn-through="true"
        data-open={entry.open ? 'true' : undefined}
        data-planned={entry.planned && !entry.hidden ? 'true' : undefined}
        data-hidden={entry.hidden ? 'true' : undefined}
        data-now={now ? 'true' : undefined}
        data-picked={design && picked === entry.tripId ? 'true' : undefined}
        data-trip-id={entry.tripId}
        className="group relative"
      >
        {body}
        {design && edits && (
          <RowActions
            hidden={entry.hidden}
            shown={picked === entry.tripId}
            onRename={() => setRenaming(entry.tripId)}
            onHide={() => edits.contents.setHidden(entry.tripId, true)}
            onShow={() => edits.contents.setHidden(entry.tripId, false)}
          />
        )}
      </li>
    );
  };

  const title = (entry: ContentsEntry): ReactNode =>
    renaming === entry.tripId ? (
      <EditableText
        autoFocus
        testId="contents-row-title"
        label={t('book.contents.rename')}
        value={book.contents.chapters[entry.tripId]?.title ?? ''}
        fallback={tripById.get(entry.tripId)?.title ?? ''}
        max={BOOK_LIMITS.textChars}
        className={PAPER_SELECTION}
        onChange={(text) => edits?.contents.renameChapter(entry.tripId, text)}
        onBegin={edits?.begin}
        onCancel={edits?.cancel}
        onCommit={() => {
          edits?.settle();
          setRenaming(null);
        }}
      />
    ) : (
      entry.title
    );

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
      <ol
        ref={list}
        tabIndex={-1}
        data-testid="contents-list"
        data-design={book.contents.design}
        className="relative min-h-0 flex-1 overflow-hidden outline-none"
        style={{ marginTop: pageIndex === 0 ? CONTENTS_STYLE.listTop : 0, marginRight: -(contentsDesign.bleedRight ?? 0), paddingRight: contentsDesign.bleedRight ?? 0 }}
      >
        <contentsDesign.Render
          entries={entries}
          item={item}
          title={title}
          editing={(entry) => renaming === entry.tripId}
          onPress={(entry) => (design ? setPicked(entry.tripId) : onJump(entry.leafKey))}
          onJump={onJump}
        />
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
