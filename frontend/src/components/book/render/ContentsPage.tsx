import { useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { JournalTripDto } from '@/lib/types';
import { CONTENTS_STYLE, PAPER_SELECTION } from '../config/frontMatter';
import { BOOK_LIMITS } from '../config/stage';
import type { JournalBookDocument } from '../domain/bookDocument';
import { contentsPageRows, hasDedication as bookHasDedication, type ContentsRow } from '../domain/bookSequence';
import { resolveContentsDays } from '../domain/contentsDays';
import { contentsPageCount, foldHiddenRows, rowCapacity } from '../domain/contentsFit';
import { ContentsHeader, RowActions } from '../controls/ContentsEditor';
import { EditableText } from '../controls/EditableText';
import type { BookEdits } from '../state/editingApi';
import { ARCHIVE_ENTRY_ID, archiveEntry, contentsEntry } from './contentsEntries';
import { contentsDesignOf } from './contents';
import { TRUNCATE } from './contents/parts';
import type { ContentsEntry } from './contents/types';
import type { StageMode } from './PageRenderContext';
import { HiddenRowsMenu } from './HiddenRowsMenu';
import type { ArchiveInBook } from './archive/ArchivePageView';
import { lineClamp } from './lineClamp';

interface ContentsPageProps {
  rows: readonly ContentsRow[];
  trips: readonly JournalTripDto[];
  book: JournalBookDocument;
  /** The server's date; never the browser clock. */
  today: string;
  pageIndex: number;
  mode: StageMode;
  edits?: BookEdits;
  onJump(leafKey: string): void;
  archive?: ArchiveInBook;
}

/** A finger gets 44 screen pixels, reaching down into the free room below the last entry. */
const FINGER_ROW = "[&_button]:before:absolute [&_button]:before:inset-x-0 [&_button]:before:top-0 [&_button]:before:content-[''] pointer-coarse:[&_button]:before:h-[calc(44px/var(--book-scale,1))]";

const CLAMP2 = lineClamp(CONTENTS_STYLE.dedicationLines);

function ContentsHeading({ heading, dedication }: { heading: string; dedication: string | undefined }) {
  return (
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
  );
}

export function ContentsPage({ rows, trips, book, today, pageIndex, mode, edits, onJump, archive }: ContentsPageProps) {
  const { t, i18n } = useTranslation();
  const tripById = useMemo(() => new Map(trips.map((trip) => [trip.tripId, trip])), [trips]);
  const hasDedication = bookHasDedication(book);
  const pageSlice = contentsPageRows(rows, pageIndex, hasDedication);
  const heading = book.contents.heading?.trim() || t('book.tabs.contents');
  const dedication = book.contents.dedication?.trim();
  const design = mode === 'design' && edits !== undefined;
  const listed = rows.filter((row) => !row.hidden);
  const archiveLink = archive !== undefined && archive.count > 0;
  const lastPage = pageIndex === contentsPageCount(listed.length, { hasDedication, anyHidden: listed.length < rows.length, archiveLink }) - 1;
  const link = archiveLink && lastPage ? archive : undefined;
  const { rows: pageRows, folded } = mode === 'design' ? foldHiddenRows(pageSlice, rowCapacity({ pageIndex, hasDedication }) - (link ? 1 : 0)) : { rows: pageSlice.filter((row) => !row.hidden), folded: [] };
  const drawnRows = pageRows.length + (folded.length > 0 ? 1 : 0) + (link ? 1 : 0);
  const list = useRef<HTMLOListElement>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);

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
  const context = { book, tripIds, today, locale: i18n.language };
  const entries = drawn.map((row, i) => contentsEntry(row, tripById.get(row.tripId)!, folds[i], context));
  if (link) entries.push(archiveEntry({ title: t('book.archive.title'), detail: t('book.archive.chapters', { count: link.count }), pageNumber: link.pageNumber }));
  const entryOf = new Map(drawn.map((row) => [row.tripId, row]));

  const item = (entry: ContentsEntry, body: ReactNode) => {
    if (entry.tripId === ARCHIVE_ENTRY_ID) {
      return (
        <li key={entry.leafKey} data-testid="contents-archive" data-turn-through="true" className={`relative ${FINGER_ROW}`}>
          {body}
        </li>
      );
    }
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
          <ContentsHeading heading={heading} dedication={dedication} />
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
          onPress={(entry) => {
            if (entry.tripId === ARCHIVE_ENTRY_ID) link?.onOpen();
            else if (design) setPicked(entry.tripId);
            else onJump(entry.leafKey);
          }}
          onJump={onJump}
        />
        {design && edits && folded.length > 0 && <HiddenRowsMenu rows={folded} tripById={tripById} list={list} onShow={(tripId) => edits.contents.setHidden(tripId, false)} />}
      </ol>
    </div>
  );
}
