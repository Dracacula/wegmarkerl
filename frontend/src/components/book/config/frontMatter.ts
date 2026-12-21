/** Cover face, inside cover and contents page (sheets g and h of the design), in stage px. */
export const COVER_FACE = {
  inset: { top: 18, right: 18, bottom: 18, left: 40 },
  spineGrooveLeft: 20,
  spineGrooveW: 5,
  padTop: 43,
  padSide: 30,
  emblemSize: 86,
  titleSize: 29,
  titleMaxLines: 4,
  titleGap: 35,
  nameSize: 11.5,
  nameMaxLines: 2,
  nameGap: 9,
  labelPad: 14,
  labelSize: 22,
  labelMaxLines: 3,
  windowW: 224,
  windowBottom: 48,
  windowRatio: 4 / 3,
  windowIcon: 26,
} as const;

export const COVER_FOILS = {
  brass: {
    fill: 'linear-gradient(176deg,#F6E6B4,#D2AC57 55%,#B08A36)',
    flat: 'var(--book-foil-flat)',
    lift: 'drop-shadow(0 1px 0 rgb(0 0 0/.42))',
  },
  silver: {
    fill: 'linear-gradient(176deg,#FFFFFF,#C4CBD0 55%,#8D969C)',
    flat: '#C9D0D4',
    lift: 'drop-shadow(0 1px 0 rgb(0 0 0/.42))',
  },
  blind: {
    fill: 'linear-gradient(rgb(0 0 0/.34),rgb(0 0 0/.34))',
    flat: 'rgb(0 0 0/.38)',
    lift: 'drop-shadow(0 1px 0 rgb(255 255 255/.22))',
  },
} as const;

export const COVER_STYLE = {
  groove: 'linear-gradient(90deg,rgb(0 0 0/.3),rgb(255 255 255/.1))',
  rule: '1px solid rgb(0 0 0/.24)',
  ruleShadow: '0 1px 0 rgb(255 255 255/.1), inset 0 1px 0 rgb(255 255 255/.07)',
  windowShadow: '0 0 0 3px rgb(0 0 0/.14), 0 1px 0 3px rgb(255 255 255/.1)',
  windowInset: 'inset 0 3px 7px rgb(0 0 0/.6), inset 0 0 0 1px rgb(0 0 0/.3)',
  /** The label plate lies sunk in the board like the window, a little lighter. */
  labelInset: 'inset 0 3px 7px rgb(0 0 0/.45), inset 0 0 0 1px rgb(0 0 0/.3)',
  /** A window with no photo yet: the cut board shows dark, and the foil mark says a picture belongs here. */
  windowEmpty: 'rgb(0 0 0/.34)',
} as const;

export const ENDPAPER = {
  grid: 16,
  plate: { left: 126, top: 232, width: 240, padTop: 20, padSide: 16, padBottom: 18, rotationDeg: -1, emblem: 38, nameSize: 24, nameMaxLines: 3, captionSize: 12 },
} as const;

export const CONTENTS_STYLE = {
  left: 40,
  right: 40,
  top: 46,
  headingSize: 40,
  dedicationSize: 17,
  dedicationLine: 24,
  dedicationLines: 2,
  dedicationGap: 12,
  listTop: 22,
  chapterRowH: 38,
  dayRowH: 30,
  dayIndent: 34,
  rowBleed: 8,
  chapterSize: 17,
  chapterDateSize: 12,
  daySize: 15.5,
  dayLabelSize: 11.5,
  numberSize: 14,
  dayNumberSize: 13,
  badgeSize: 12,
  leaderTop: 9,
  /** The dotted leader never gets narrower than this: a long title is cut short before the leader goes. */
  leaderMinW: 36,
  chevron: 14,
  /** Rename and hide tools sit this far from the row's right edge, clear of the page number. */
  actionsRight: 36,
  /** Room the folio keeps clear at the bottom of the list. */
  listBottom: 56,
} as const;

/** The linen swatch tokens live in `theme/tokens.css` as `--book-linen-<name>`. */
export const coverLinenColor = (linen: string): string => `var(--book-linen-${linen})`;

/** Selected text on paper lies on a soft brass patch. */
export const PAPER_SELECTION = 'selection:bg-[var(--book-brass-soft)]';

/** Typed-on text in design mode: the stitched frame sits `frameInset` outside the text, the pins on three of its corners; an empty field keeps a dotted writing line `minWidth` wide. */
export const TEXT_EDIT = { commitMs: 600, frameInset: 7, minWidth: 96, cueLine: '1.5px dotted currentColor', cueOpacity: 0.55 } as const;

/** The cover toolbox's tabs, in order; the first is shown when the cover opens. */
export const COVER_TABS = ['material', 'label', 'photo'] as const;
export type CoverTab = (typeof COVER_TABS)[number];

/** The cover toolbox (sheet e5): the foil disc and emblem die beside a chip's text, and the photo tile. */
export const COVER_TOOLBOX = {
  foilDotPx: 14,
  dieDotPx: 20,
  emblemPx: 14,
  photoTile: { w: 72, h: 54, empty: '#10261F' },
  nameFieldPx: 200,
} as const;

/** The bookplate tags (sheet h): a kraft tag under the plate and the pill that hands the wording back to the cover. */
export const PLATE_TAG = { top: 'calc(100% + 10px)', resetGap: 14 } as const;
