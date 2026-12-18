import { CONTENTS_STYLE } from '../config/frontMatter';
import { CONTENTS_ROWS_PER_PAGE, PAGE_H } from '../config/stage';

export interface DayFoldOut {
  /** Day rows to draw. */
  shown: number;
  /** Days left out, summed into the "+N more days" row; 0 draws no such row. */
  more: number;
}

function listRoom(pageIndex: number, hasDedication: boolean): number {
  const dedication = hasDedication ? CONTENTS_STYLE.dedicationGap + CONTENTS_STYLE.dedicationLine * CONTENTS_STYLE.dedicationLines : 0;
  const header = pageIndex === 0 ? CONTENTS_STYLE.headingSize + dedication + CONTENTS_STYLE.listTop : 0;
  return PAGE_H - CONTENTS_STYLE.top - CONTENTS_STYLE.listBottom - header;
}

/** Chapter rows that fit one contents page. */
export function rowCapacity(options: { pageIndex: number; hasDedication: boolean }): number {
  return Math.floor(listRoom(options.pageIndex, options.hasDedication) / CONTENTS_STYLE.chapterRowH);
}

export interface ContentsPaging {
  /** The dedication line is on the first page, taking room from its list. */
  hasDedication: boolean;
  /** Some chapter is hidden: designing may need a fold row, so both modes keep one row of room for it. */
  anyHidden: boolean;
}

/** Listed chapters on one contents page. Never more than the page holds, so a listed row is never clipped; one row of room is kept for the fold row while any chapter is hidden. */
export function listedPerPage(pageIndex: number, { hasDedication, anyHidden }: ContentsPaging): number {
  const room = rowCapacity({ pageIndex, hasDedication }) - (anyHidden ? 1 : 0);
  return Math.max(1, Math.min(CONTENTS_ROWS_PER_PAGE, room));
}

/** Which contents page the `listedIndex`-th listed chapter (from 0) is on. */
export function contentsPageOf(listedIndex: number, paging: ContentsPaging): number {
  const first = listedPerPage(0, paging);
  if (listedIndex < first) return 0;
  return 1 + Math.floor((listedIndex - first) / listedPerPage(1, paging));
}

/** Contents pages needed for `listed` chapters; there is always at least one. */
export function contentsPageCount(listed: number, paging: ContentsPaging): number {
  return listed === 0 ? 1 : contentsPageOf(listed - 1, paging) + 1;
}

/**
 * Designing keeps every hidden chapter reachable: those that fit stay as rows, the rest fold into one row (which takes a row itself),
 * so nothing is clipped and a hidden chapter can always be shown again.
 */
export function foldHiddenRows<T extends { hidden: boolean }>(rows: readonly T[], capacity: number): { rows: T[]; folded: T[] } {
  const hidden = rows.filter((row) => row.hidden).length;
  const room = capacity - (rows.length - hidden);
  if (hidden <= room) return { rows: [...rows], folded: [] };
  const allowed = Math.max(0, room - 1);
  let seen = 0;
  const kept: T[] = [];
  const folded: T[] = [];
  for (const row of rows) {
    if (row.hidden && seen++ >= allowed) folded.push(row);
    else kept.push(row);
  }
  return { rows: kept, folded };
}

/**
 * How much of an open chapter's days fit below its row on one contents page. Derived from the stage
 * geometry only, so the contents never grow a page or scroll with what is open.
 */
export function foldOutFit(options: { pageIndex: number; chapterRows: number; hasDedication: boolean; days: number }): DayFoldOut {
  const { pageIndex, chapterRows, hasDedication, days } = options;
  const room = listRoom(pageIndex, hasDedication) - chapterRows * CONTENTS_STYLE.chapterRowH;
  const slots = Math.max(0, Math.floor(room / CONTENTS_STYLE.dayRowH));
  if (days <= slots) return { shown: days, more: 0 };
  if (slots < 1) return { shown: 0, more: 0 };
  return { shown: slots - 1, more: days - (slots - 1) };
}
