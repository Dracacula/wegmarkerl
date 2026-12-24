import { FOCUS, FOCUS_TIGHT } from '@/lib/focusRing';
export { FOCUS, FOCUS_TIGHT };

export const SPREAD_MEDIA_QUERY = '(min-width: 1024px)';

export const LANDSCAPE_PHONE_MEDIA_QUERY = '(orientation: landscape) and (max-height: 500px)';
export const LANDSCAPE_PHONE = {
  headerH: 44,
  trayW: 280,
  chrome: { read: { top: 1, bottom: 1, side: 8 }, design: { top: 18, bottom: 16, side: 8 } },
} as const;

export const FALLBACK_VIEWPORT = { w: 1280, h: 744 } as const;

export const SLIPS = {
  h: 38,
  tuck: 3,
  headerGap: 12,
  inset: { read: { left: 28, right: 20 }, design: 16 },
  singleSpace: 26,
  tilt: { left: -0.5, right: 0.4 },
  tooltip: { gap: 8, margin: 8, maxWidth: 320 },
} as const;

export const BOOK_CHROME = {
  spread: { top: SLIPS.h - SLIPS.tuck + SLIPS.headerGap, bottom: 36, side: 64 },
  single: { top: 20, bottom: 20, side: 20 },
} as const;

export const BOOK_FRAME = {
  margin: 4,
  radius: 8,
  spineRadius: 3,
} as const;

export const BOARD_RADIUS = {
  open: `${BOOK_FRAME.radius}px`,
  single: `${BOOK_FRAME.spineRadius}px ${BOOK_FRAME.radius}px ${BOOK_FRAME.radius}px ${BOOK_FRAME.spineRadius}px`,
} as const;

export const LEAF_RADIUS = { left: '3px 0 0 3px', right: '0 3px 3px 0' } as const;

export const DESK_BAR_H = 56;
/** A 32 px control reaches a 44 px touch target through this ::before extension (32 + 2 × 6). */
export const TOUCH_HIT = "relative before:absolute before:-inset-1.5 before:content-['']";
export const PHONE_CIRCLE = "relative inline-flex h-10 min-w-10 shrink-0 items-center justify-center rounded-full border-0 p-0 before:absolute before:-inset-0.5 before:content-['']";
export const DESK_BUTTON = 'inline-flex h-8 items-center justify-center gap-1.5 rounded-[var(--radius-control)] border-0 text-sm font-semibold';
export const DESK_STATUS_SLOT = { wide: 'min-w-[5.5rem]', folded: 'min-w-[2.25rem]', separator: 'h-5 w-px shrink-0 bg-[var(--border-strong)]' } as const;
export const DESK_MODE_SLOT = { wide: 'min-w-32', folded: 'min-w-[4.5rem]' } as const;
export const PAGE_FLAG = { h: 32, overlap: 2, inset: 16, designTopSpace: 14, slipGap: 8 } as const;

/** Bottom to top; paper and page items lie below, in their page's `isolate` context. Flags and add-page buttons stay on top so an overhang never takes their press. */
export const BOOK_LAYERS = { todayRibbon: 3, curl: 4, turn: 5, chapterTabs: 6, markers: 7, stickies: 8, flags: 500, selection: 1000 } as const;

export const PAGE_STACK = { maxSteps: 8 } as const;


export const TABS = {
  top: 34,
  overlap: BOOK_FRAME.margin,
  gap: 5,
  minHeight: 74,
  maxHeight: 92,
  labelLines: 3,
  labelMax: 68,
  labelLineHeight: 1.15,
  moreInset: 9,
  maxVisible: 6,
  z: BOOK_LAYERS.chapterTabs,
} as const;

export const UNDER_COVER_CLIP = `inset(-100% -100% -100% ${TABS.overlap}px)`;

export const RIBBON = {
  w: 13,
  rise: 10,
  drop: 40,
  tails: [24, 30, 34],
  gap: 34,
  restPx: 22,
  edgePx: 8,
  foldPx: 4,
  hitPad: 16,
  nudgePx: 5,
  dragThresholdPx: 3,
  foot: 36,
  footSideways: 24,
} as const;

export const LIGHTBOX = { maxImageVh: 82, maxImageVw: 92, maxImagePx: 1200, scaledFromPx: 640 } as const;

export const TAB_STYLE = {
  padY: 12,
  padLeft: 4,
  padRight: 4,
  radius: '0 7px 7px 0',
  font: '600 11.5px var(--font-label)',
  moreFont: '500 11.5px var(--font-label)',
  shadowIdle: '1px 1px 0 var(--book-deck), 2px 2px 5px rgb(20 16 8/.18)',
  shadowActive: '3px 0 0 var(--book-green), 4px 1px 0 var(--book-deck), 5px 2px 6px rgb(20 16 8/.22)',
  colourMark: 'var(--book-desk-ink)',
  shadowActiveColour: '3px 0 0 var(--book-desk-ink), 4px 1px 0 var(--book-deck), 5px 2px 6px rgb(20 16 8/.22)',
} as const;

/** A clip path eats an outer shadow, so the mark is a drop-shadow on the surrounding element. */
export const clippedTabMark = (colour: string): string => `drop-shadow(3px 0 0 ${colour})`;

export const tabPadding = (tail = 0): string =>
  `${TAB_STYLE.padY}px ${TAB_STYLE.padRight}px ${TAB_STYLE.padY + tail}px ${TAB_STYLE.padLeft}px`;

export const RIBBON_STYLE = {
  /** A filter, not a box shadow: the swallowtail clip would cut that off. */
  shadow: 'drop-shadow(1px 0 2px rgb(0 0 0/.25))',
  clip: {
    today: 'polygon(0 0, 100% 0, 100% 100%, 50% calc(100% - 7px), 0 100%)',
    page: 'polygon(0 0, 100% 0, 100% calc(100% - 6px), 50% 100%, 0 calc(100% - 6px))',
  },
  stitch: { colour: 'var(--book-foil-hi)', h: 2, head: 4, tail: [14, 19] },
} as const;

export const BOOK_FRAME_STYLE = {
  background:
    'var(--book-weave), linear-gradient(155deg, rgb(255 255 255/.09), transparent 42%, rgb(0 0 0/.22)), var(--book-linen)',
  edge: 'inset 0 1px 0 rgb(255 255 255/.12), inset 0 0 0 1px rgb(0 0 0/.28)',
  drop: '0 1px 0 var(--book-linen-edge), 0 3px 0 color-mix(in srgb, var(--book-linen-edge) 70%, #000), 0 14px 24px -8px rgb(16 12 4/.5)',
  leftShade:
    'linear-gradient(90deg, var(--book-edge-shade), transparent 6%, transparent 80%, var(--book-page-hi) 90%, var(--book-gutter-mid) 96%, var(--book-gutter-deep))',
  rightShade:
    'linear-gradient(270deg, var(--book-edge-shade), transparent 6%, transparent 80%, var(--book-page-hi) 90%, var(--book-gutter-mid) 96%, var(--book-gutter-deep))',
} as const;

export const ADD_PAGE_BUTTON = {
  size: 28,
  iconSize: 16,
  /** A mouse gets the button only at the spine, or its press area would cover the today ribbon's tail. */
  hit: { spine: '[--add-hit:28px] pointer-coarse:[--add-hit:44px]', foreEdge: '[--add-hit:44px]' },
  spine: { left: '50%', top: 'calc(100% + 1px)' },
  foreEdge: { left: 'calc(100% + 44px)', top: 'calc(100% - 26px)' },
  rest: 'border-[1.5px] border-dashed border-[var(--book-pencil)] bg-[var(--book-paper)] text-[var(--book-ink-2)] transition-colors motion-reduce:transition-none',
  active: 'border-solid border-[var(--book-ink-2)] text-[var(--book-ink)]',
  hover: 'hover:border-solid hover:border-[var(--book-ink-2)] hover:text-[var(--book-ink)]',
} as const;

export const BOOK_SCALE_VAR = '--book-scale';
/** At least 44 screen pixels for a finger, also inside the scaled book. */
export const FINGER_HIT =
  "relative before:absolute before:left-1/2 before:top-1/2 before:h-full before:w-full before:-translate-x-1/2 before:-translate-y-1/2 before:content-[''] pointer-coarse:before:min-h-[calc(44px/var(--book-scale,1))] pointer-coarse:before:min-w-[calc(44px/var(--book-scale,1))]";

export const LIMIT_NOTE_BOTTOM = 44;

export const PAGE_RAIL = { boxW: 46, boxH: 56, gap: 6, fade: 28 } as const;

export const CHROME_TITLE = 'm-0 whitespace-normal break-words text-base font-semibold leading-snug text-[var(--book-ink)]';
