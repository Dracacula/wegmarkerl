import { CONTENTS_STYLE } from '../config/frontMatter';
import { PAGE_H } from '../config/stage';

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
