import { CONTENTS_STYLE } from '../config/frontMatter';
import { CONTENTS_ROWS_PER_PAGE, PAGE_H } from '../config/stage';
import { clamp } from './values';

export interface DayFoldOut {
  shown: number;
  more: number;
}

function listRoom(pageIndex: number, hasDedication: boolean): number {
  const dedication = hasDedication ? CONTENTS_STYLE.dedicationGap + CONTENTS_STYLE.dedicationLine * CONTENTS_STYLE.dedicationLines : 0;
  const header = pageIndex === 0 ? CONTENTS_STYLE.headingSize + dedication + CONTENTS_STYLE.listTop : 0;
  return PAGE_H - CONTENTS_STYLE.top - CONTENTS_STYLE.listBottom - header;
}

export function rowCapacity(options: { pageIndex: number; hasDedication: boolean }): number {
  return Math.floor(listRoom(options.pageIndex, options.hasDedication) / CONTENTS_STYLE.chapterRowH);
}

export interface ContentsPaging {
  hasDedication: boolean;
  anyHidden: boolean;
  /** The link to the archive follows the last chapter. */
  archiveLink?: boolean;
}

export function listedPerPage(pageIndex: number, { hasDedication, anyHidden }: ContentsPaging): number {
  const room = rowCapacity({ pageIndex, hasDedication }) - (anyHidden ? 1 : 0);
  return clamp(room, 1, CONTENTS_ROWS_PER_PAGE);
}

export function contentsPageOf(listedIndex: number, paging: ContentsPaging): number {
  const first = listedPerPage(0, paging);
  if (listedIndex < first) return 0;
  return 1 + Math.floor((listedIndex - first) / listedPerPage(1, paging));
}

export function contentsPageCount(listed: number, paging: ContentsPaging): number {
  if (listed === 0) return 1;
  const last = contentsPageOf(listed - 1, paging);
  if (!paging.archiveLink) return last + 1;
  const before = last === 0 ? 0 : listedPerPage(0, paging) + (last - 1) * listedPerPage(1, paging);
  const rows = listed - before + (paging.anyHidden ? 1 : 0) + 1;
  return last + (rows <= rowCapacity({ pageIndex: last, hasDedication: paging.hasDedication }) ? 1 : 2);
}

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

export function foldOutDays(options: { pageIndex: number; chapterRows: number; hasDedication: boolean; days: readonly number[]; perChapter?: number }): DayFoldOut[] {
  const { pageIndex, chapterRows, hasDedication, days, perChapter = Infinity } = options;
  let slots = Math.max(0, Math.floor((listRoom(pageIndex, hasDedication) - chapterRows * CONTENTS_STYLE.chapterRowH) / CONTENTS_STYLE.dayRowH));
  return days.map((count) => {
    if (count === 0) return { shown: 0, more: 0 };
    const own = Math.min(slots, perChapter + 1);
    let fold: DayFoldOut;
    if (count <= own && count <= perChapter) fold = { shown: count, more: 0 };
    else if (own < 1) fold = { shown: 0, more: 0 };
    else {
      const shown = Math.min(own - 1, perChapter);
      fold = { shown, more: count - shown };
    }
    slots -= fold.shown + (fold.more > 0 ? 1 : 0);
    return fold;
  });
}
