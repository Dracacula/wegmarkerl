export const FOCUS = 'outline-offset-2 focus-visible:outline-2 focus-visible:outline-[var(--book-focus)]';

/** Desk, book frame, tabs and ribbon of the reading shell (sheets a and f of the design). */
export const SPREAD_MEDIA_QUERY = '(min-width: 1024px)';

/** Viewport used until the desk has been measured. */
export const FALLBACK_VIEWPORT = { w: 1280, h: 744 } as const;

/** Space the scaled book leaves around its pages, besides the header, strip and bars the shell measures. */
export const BOOK_CHROME = {
  spread: { top: 30, bottom: 36, side: 64 },
  single: { top: 20, bottom: 20, side: 20 },
} as const;

/** The boards (case and front cover) share one outline: the page block sits `margin` inside them on every side. */
export const BOOK_FRAME = {
  margin: 4,
  /** Fore-edge corners of every board. */
  radius: 8,
  /** Spine-side corners of a single board (closed cover, right half of the case while the cover swings). */
  spineRadius: 3,
} as const;

export const BOARD_RADIUS = {
  open: `${BOOK_FRAME.radius}px`,
  single: `${BOOK_FRAME.spineRadius}px ${BOOK_FRAME.radius}px ${BOOK_FRAME.radius}px ${BOOK_FRAME.spineRadius}px`,
  singleBack: `${BOOK_FRAME.radius}px ${BOOK_FRAME.spineRadius}px ${BOOK_FRAME.spineRadius}px ${BOOK_FRAME.radius}px`,
} as const;

export const DESK_BAR_H = 56;
/** The flag on a page's top edge keeps this size on screen however far the book is scaled down. */
export const PAGE_FLAG = { h: 32, overlap: 2, inset: 16, designTopSpace: 14 } as const;

export const SLIPS = {
  h: 38,
  tuck: 3,
  inset: { read: { left: 28, right: 20 }, design: 16 },
  singleSpace: 26,
  tilt: { left: -0.5, right: 0.4 },
  tooltip: { gap: 8, margin: 8, maxWidth: 320 },
} as const;
export const STRIP_GAP = 8;

export const TURN_BUTTON = { size: 40, prev: { left: 10, bottom: 10 }, next: { right: 8, bottom: 8 } } as const;

/** Page-stack edges, as many steps as the pages on that side justify. */
export const PAGE_STACK = { maxSteps: 8 } as const;


export const TABS = {
  top: 34,
  overlap: 9,
  gap: 5,
  minHeight: 74,
  maxHeight: 92,
  maxVisible: 6,
} as const;

export const RIBBON = {
  w: 13,
  tailTopInset: 14,
  tailH: 40,
  spreadLeft: 'calc(50% + 52px)',
  coverLeft: '58%',
  singleLeft: 11,
  singleOverhang: 26,
} as const;

export const CORNER_CURL_PX = 58;

export const LIGHTBOX = { maxImageVh: 82 } as const;

export const TAB_STYLE = {
  paddingIdle: '12px 6px 12px 7px',
  paddingActive: '12px 11px 12px 7px',
  radius: '0 7px 7px 0',
  font: '600 11.5px var(--font-label)',
  moreFont: '500 11.5px var(--font-label)',
  shadowIdle: '1px 1px 0 var(--book-deck), 2px 2px 5px rgb(20 16 8/.18)',
  shadowActive: 'inset -3px 0 0 var(--book-green), 1px 1px 0 var(--book-deck), 2px 2px 6px rgb(20 16 8/.22)',
} as const;

export const RIBBON_STYLE = {
  shadow: '1px 0 2px rgb(0 0 0/.25)',
  clip: 'polygon(0 0, 100% 0, 100% 100%, 50% calc(100% - 7px), 0 100%)',
} as const;

export const BOOK_FRAME_STYLE = {
  background:
    'var(--book-weave), linear-gradient(155deg, rgb(255 255 255/.09), transparent 42%, rgb(0 0 0/.22)), var(--book-linen)',
  /** Top highlight and inner hairline: the part of the edge a board carries itself. */
  edge: 'inset 0 1px 0 rgb(255 255 255/.12), inset 0 0 0 1px rgb(0 0 0/.28)',
  /** Stepped lower edge (1 px + 3 px) under one drop shadow: drawn once, by the case. */
  drop: '0 1px 0 var(--book-linen-edge), 0 3px 0 color-mix(in srgb, var(--book-linen-edge) 70%, #000), 0 14px 24px -8px rgb(16 12 4/.5)',
  leftShade:
    'linear-gradient(90deg, var(--book-edge-shade), transparent 6%, transparent 80%, var(--book-page-hi) 90%, var(--book-gutter-mid) 96%, var(--book-gutter-deep))',
  rightShade:
    'linear-gradient(270deg, var(--book-edge-shade), transparent 6%, transparent 80%, var(--book-page-hi) 90%, var(--book-gutter-mid) 96%, var(--book-gutter-deep))',
} as const;

export const CORNER_CURL_STYLE = {
  under: 'linear-gradient(135deg, rgb(20 16 8/.34) 50%, var(--book-corner-under) 60%)',
  fold: 'linear-gradient(135deg, var(--book-paper) 0, var(--book-corner-fold) 34%, var(--book-paper) 44%, var(--book-corner-fold) 50%)',
  shadow: 'drop-shadow(-2px -2px 3px rgb(20 16 8/.22))',
} as const;

/** Brass "+" on the spine and on the fore-edge (sheet b). It keeps `size` on screen; on touch the hit area reaches `touchHit`. Centres are in page units. */
export const ADD_PAGE_BUTTON = {
  size: 30,
  touchHit: 44,
  spine: { left: '50%', top: 'calc(100% + 1px)' },
  foreEdge: { left: 'calc(100% + 44px)', top: 'calc(100% - 26px)' },
  shadow:
    'inset 0 1px 0 rgb(255 255 255/.45), 0 0 0 1px #7A5514, 0 2px 3px rgb(30 20 0/.4), 2px 5px 6px -2px rgb(30 20 0/.35)',
} as const;

/** CSS variable that carries the book's scale down to the parts that must not shrink with it. */
export const BOOK_SCALE_VAR = '--book-scale';

/** The page-limit note sits this far above the page's bottom edge. */
export const LIMIT_NOTE_BOTTOM = 44;

/** Phone page strip (sheet f): a numbered box per page, the current one raised. */
export const PAGE_STRIP = { boxW: 27, boxH: 36, gap: 7, raise: 3 } as const;
