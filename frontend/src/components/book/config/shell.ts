/** Desk, book frame, tabs and ribbon of the reading shell (sheets a and f of the design). */
export const SPREAD_MEDIA_QUERY = '(min-width: 1024px)';

/** Viewport used until the desk has been measured. */
export const FALLBACK_VIEWPORT = { w: 1280, h: 744 } as const;

/** Space the scaled book leaves around its pages: the desk bar above, the pager below, the tabs and margin beside. */
export const BOOK_CHROME = {
  spread: { top: 64, bottom: 104, side: 64 },
  single: { top: 76, bottom: 108, side: 20 },
} as const;

export const BOOK_FRAME = {
  spread: { top: 12, right: 16, bottom: 12, left: 16 },
  single: { top: 9, right: 15, bottom: 9, left: 7 },
  radius: 8,
  /** Right half of the case while the cover board swings. */
  halfRadius: '3px 8px 8px 3px',
} as const;

export const DESK_BAR_H = 56;
/** Design mode lays a page flag above each page; the book leaves room for it under the desk bar. */
export const PAGE_FLAG = { h: 34, overlap: 2, inset: 16, designTopSpace: 24 } as const;
export const PAGER_GAP = 16;

/** Page-stack edges, as many steps as the pages on that side justify. */
export const PAGE_STACK = { maxSteps: 8 } as const;

export const EDGE_STRIP_W = 26;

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
  shadow:
    '0 0 0 1px var(--book-linen-edge), 0 1px 2px rgb(16 26 32/.18), 0 8px 18px -4px rgb(16 26 32/.22), 0 22px 44px -12px rgb(16 26 32/.3), 0 36px 68px -20px rgb(16 26 32/.2), inset 0 1px 0 rgb(255 255 255/.16)',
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

/** Brass "+" on the spine and on the fore-edge (sheet b). */
export const ADD_PAGE_BUTTON = {
  size: 28,
  spine: { left: 'calc(50% - 14px)', top: 'calc(100% - 13px)' },
  foreEdge: { left: 'calc(100% + 30px)', top: 'calc(100% - 40px)' },
  shadow:
    'inset 0 1px 0 rgb(255 255 255/.45), 0 0 0 1px #7A5514, 0 2px 3px rgb(30 20 0/.4), 2px 5px 6px -2px rgb(30 20 0/.35)',
} as const;

/** Phone page strip (sheet f): a numbered box per page, the current one raised. */
export const PAGE_STRIP = { boxW: 27, boxH: 36, gap: 7, raise: 3 } as const;
