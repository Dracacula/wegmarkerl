export const PAGE_W = 492;
export const PAGE_H = 664;
export const PAGE_RATIO = PAGE_W / PAGE_H;
export const PAGE_MARGIN_PCT = 6;
export const MIN_VISIBLE_FRACTION = 0.12;
// The spine is shading over the two pages, not a gap between them.
export const SPINE_W = 0;
export const BOOK_SCALE_MIN = 0.3;
export const BOOK_SCALE_MAX = 1.25;

export const CHAPTER_LIMITS = {
  bytes: 512 * 1024,
  pages: 120,
  elementsPerPage: 40,
  noteChars: 4000,
} as const;

export const BOOK_LIMITS = {
  bytes: 64 * 1024,
  textChars: 80,
  dedicationChars: 160,
  chapterEntries: 500,
  decorElements: 40,
} as const;

export const ELEMENT_LIMITS = {
  minSize: 2,
  maxWidth: 196,
  maxHeight: 110,
  idChars: 64,
  noteTitleChars: 120,
  captionChars: 240,
  quoteChars: 420,
  quoteAttributionChars: 90,
  titleChars: 80,
  shortLabelChars: 60,
  checklistItems: 12,
  checklistItemChars: 120,
  fontScaleMin: 0.65,
  fontScaleMax: 1.85,
} as const;

export const CONTENTS_ROWS_PER_PAGE = 12;

/** One legacy `cqw` at the fixed stage width, so type sized in those units keeps its proportions. */
export const STAGE_UNIT_PX = PAGE_W / 100;

/** Day header width: arrived days stop short of the weather slot beside it, upcoming days leave room for the pencil mark. */
export const PAGE_HEADER_W = { arrived: 300, upcoming: 412 } as const;
