import { CONTENTS_STYLE } from '../config/frontMatter';
import { PAGE_H } from '../config/stage';

export interface DayFoldOut {
  /** Day rows to draw. */
  shown: number;
  /** Days left out, summed into the "+N more days" row; 0 draws no such row. */
  more: number;
}

/**
 * How much of an open chapter's days fit below its row on one contents page. Derived from the stage
 * geometry only, so the contents never grow a page or scroll with what is open.
 */
export function foldOutFit(options: { pageIndex: number; chapterRows: number; hasDedication: boolean; days: number }): DayFoldOut {
  const { pageIndex, chapterRows, hasDedication, days } = options;
  const dedication = hasDedication ? CONTENTS_STYLE.dedicationGap + CONTENTS_STYLE.dedicationLine * CONTENTS_STYLE.dedicationLines : 0;
  const header = pageIndex === 0 ? CONTENTS_STYLE.headingSize + dedication + CONTENTS_STYLE.listTop : 0;
  const room = PAGE_H - CONTENTS_STYLE.top - CONTENTS_STYLE.listBottom - header - chapterRows * CONTENTS_STYLE.chapterRowH;
  const slots = Math.max(0, Math.floor(room / CONTENTS_STYLE.dayRowH));
  if (days <= slots) return { shown: days, more: 0 };
  if (slots < 1) return { shown: 0, more: 0 };
  return { shown: slots - 1, more: days - (slots - 1) };
}
