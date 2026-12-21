/** Books with more chapters than this list no days under their chapters until the setting says so. */
export const CONTENTS_AUTO_DAYS_MAX_CHAPTERS = 6;

/** With Days on All, one chapter lists at most this many days, so later chapters get theirs too; the rest is "+N more". */
export const CONTENTS_ALL_DAYS_PER_CHAPTER = 3;

/** A chapter's tab colour id, as a token. The linens carry the tab colours; brass is the book's own. */
export const CHAPTER_COLOUR_TOKENS: Readonly<Record<string, string>> = {
  forest: 'var(--book-linen-forest)',
  navy: 'var(--book-linen-navy)',
  oxblood: 'var(--book-linen-oxblood)',
  sand: 'var(--book-linen-sand)',
  charcoal: 'var(--book-linen-charcoal)',
  brass: 'var(--book-brass)',
};

/** Coloured text (a folio) is mixed with the ink so it reads on light and dark paper alike. */
export const CHAPTER_INK_MIX = 62;

export const ROUTE_STYLE = {
  /** Left edge of the dashed line; the waypoints sit centred on it. */
  lineLeft: 6,
  lineWidth: 1.5,
  waypoint: 13,
  /** Text starts this far from the left edge of the list. */
  indent: 32,
  titleSize: 18,
  subSize: 12.5,
  stopSize: 15.5,
  stopNumberW: 18,
} as const;

export const INDEX_STYLE = {
  folioSize: 30,
  folioW: 52,
  titleSize: 18,
  subSize: 12.5,
  /** The colour key on the fore-edge: it reaches the page edge, so it bleeds over the page's side margin. */
  keyW: 12,
  keyH: 28,
  keyRadius: 3,
  /** How many days the range names before "+N more". */
  rangeDays: 3,
} as const;
