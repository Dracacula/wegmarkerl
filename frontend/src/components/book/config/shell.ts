export const FOCUS = 'outline-offset-2 focus-visible:outline-2 focus-visible:outline-[var(--book-focus)]';

/** Desk, book frame, tabs and ribbon of the reading shell (sheets a and f of the design). */
export const SPREAD_MEDIA_QUERY = '(min-width: 1024px)';

/** A phone held sideways: the book reads as a spread fitted to the height, the top bar shrinks and the toolbox docks to the right edge. */
export const LANDSCAPE_PHONE_MEDIA_QUERY = '(orientation: landscape) and (max-height: 500px)';
export const LANDSCAPE_PHONE = {
  headerH: 44,
  trayW: 280,
  /** Almost no air around the case: the height decides how large the spread can be. Designing leaves room for the page flags above the pages and the add-page buttons below them. */
  chrome: { read: { top: 1, bottom: 1, side: 8 }, design: { top: 18, bottom: 16, side: 8 } },
} as const;

/** Viewport used until the desk has been measured. */
export const FALLBACK_VIEWPORT = { w: 1280, h: 744 } as const;

export const SLIPS = {
  h: 38,
  tuck: 3,
  /** The book is centred in the room left, so only half of any reserved top space lands above it: this keeps the tilted slips 4 px clear of the app header. */
  headerGap: 12,
  inset: { read: { left: 28, right: 20 }, design: 16 },
  singleSpace: 26,
  tilt: { left: -0.5, right: 0.4 },
  tooltip: { gap: 8, margin: 8, maxWidth: 320 },
} as const;

/** Space the scaled book leaves around its pages, besides the header, strip and bars the shell measures. */
export const BOOK_CHROME = {
  spread: { top: SLIPS.h - SLIPS.tuck + SLIPS.headerGap, bottom: 36, side: 64 },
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
/** A 32 px control reaches a 44 px touch target through this ::before extension (32 + 2 × 6). */
export const TOUCH_HIT = "relative before:absolute before:-inset-1.5 before:content-['']";
/** Neighbours with TOUCH_HIT need this gap, or their extended targets overlap. */
export const TOUCH_GAP = 'gap-3';
/** Segments already 44 px wide only extend up and down. */
export const TOUCH_HIT_Y = "relative before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-['']";
/** A phone-bar button: a 40 px circle inside a 44 px touch target. */
export const PHONE_CIRCLE = "relative inline-flex h-10 min-w-10 shrink-0 items-center justify-center rounded-full border-0 p-0 before:absolute before:-inset-0.5 before:content-['']";
/** A desk-header button shares the app's control radius, as on the trip page. */
export const DESK_BUTTON = 'inline-flex h-8 items-center justify-center gap-1.5 rounded-[var(--radius-control)] border-0 text-sm font-semibold';
/** The mode slot keeps one width in Read and in Design, so nothing in the header shifts. */
/** Reserves the save status width while Read shows nothing, so Atlas and Journal never move; the hairline separates it from them. */
export const DESK_STATUS_SLOT = { wide: 'min-w-[5.5rem]', folded: 'min-w-[2.25rem]', separator: 'h-5 w-px shrink-0 bg-[var(--border-strong)]' } as const;
export const DESK_MODE_SLOT = { wide: 'min-w-32', folded: 'min-w-[4.5rem]' } as const;
/** The flag on a page's top edge keeps this size on screen however far the book is scaled down. */
export const PAGE_FLAG = { h: 32, overlap: 2, inset: 16, designTopSpace: 14, slipGap: 8 } as const;

export const STRIP_GAP = 8;

/**
 * Stacking inside the book, bottom to top. Paper and page items lie below all of these, in their page's own context (`isolate`);
 * `todayRibbon` is that ribbon on its own open page; `markers` holds marker tabs and ribbons; sticky notes start at `stickies` and count up among themselves;
 * the page flags and add-page buttons lie over them, so an overhang never takes their press.
 */
export const BOOK_LAYERS = { todayRibbon: 3, curl: 4, turn: 5, chapterTabs: 6, markers: 7, stickies: 8, flags: 500, selection: 1000 } as const;

/** Page-stack edges, as many steps as the pages on that side justify. */
export const PAGE_STACK = { maxSteps: 8 } as const;


export const TABS = {
  top: 34,
  /** The strip starts where the paper ends; the closed cover's board covers this much of it. */
  overlap: BOOK_FRAME.margin,
  gap: 5,
  minHeight: 74,
  maxHeight: 92,
  /** A label wraps to this many columns, then ends in an ellipsis; its column is the tab's height less its padding. */
  labelLines: 3,
  labelMax: 68,
  labelLineHeight: 1.15,
  moreInset: 9,
  maxVisible: 6,
  z: BOOK_LAYERS.chapterTabs,
} as const;

/** Cuts the chapter tabs where the closed board ends; the other sides stay open for shadows and the focus ring. */
export const UNDER_COVER_CLIP = `inset(-100% -100% -100% ${TABS.overlap}px)`;

/** The ribbons. Page units; `foot` is screen px. */
export const RIBBON = {
  /** The today ribbon's width; a page ribbon is `MARKER_SIZES.ribbon.along` wide. */
  w: 13,
  /** How far a ribbon shows above the top edge, and today's hangs below the bottom edge. */
  rise: 10,
  drop: 40,
  /** Page ribbons are shorter than today's and take these in turn, so neighbours end at different heights. */
  tails: [24, 30, 34],
  /** Least distance between two ribbons, centre to centre. */
  gap: 34,
  /** Rest place of today's: its left edge this far from the spine. */
  restPx: 22,
  /** A ribbon stays this far inside the outer page edges, and this far clear of the spine fold. */
  edgePx: 8,
  foldPx: 4,
  /** The press area is widened by this on each side. */
  hitPad: 16,
  nudgePx: 5,
  /** Screen px a press may wander before it drags. */
  dragThresholdPx: 3,
  /** Room a phone keeps free under the page for tails, upright and held sideways. */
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
  /** The open tab's mark lies outside its box, so opening a tab never changes a size. */
  shadowActive: '3px 0 0 var(--book-green), 4px 1px 0 var(--book-deck), 5px 2px 6px rgb(20 16 8/.22)',
  /** A coloured tab's mark lies on the desk, so it takes the desk's ink. */
  colourMark: 'var(--book-desk-ink)',
  shadowActiveColour: '3px 0 0 var(--book-desk-ink), 4px 1px 0 var(--book-deck), 5px 2px 6px rgb(20 16 8/.22)',
} as const;

/** A clipped divider loses an outer shadow, so its mark is a shadow of the shape, drawn by the element around it. */
export const clippedTabMark = (colour: string): string => `drop-shadow(3px 0 0 ${colour})`;

/** `tail` is extra room under the label for a swallowtail cut. */
export const tabPadding = (tail = 0): string =>
  `${TAB_STYLE.padY}px ${TAB_STYLE.padRight}px ${TAB_STYLE.padY + tail}px ${TAB_STYLE.padLeft}px`;

export const RIBBON_STYLE = {
  /** A filter, not a box shadow: the swallowtail clip would cut that off. */
  shadow: 'drop-shadow(1px 0 2px rgb(0 0 0/.25))',
  /** Today's ribbon is the only swallowtail; a page ribbon ends in a point. */
  clip: {
    today: 'polygon(0 0, 100% 0, 100% 100%, 50% calc(100% - 7px), 0 100%)',
    page: 'polygon(0 0, 100% 0, 100% calc(100% - 6px), 50% 100%, 0 calc(100% - 6px))',
  },
  /** Stitch lines tell today's ribbon apart when another has its colour: distances from its own top and bottom edge. */
  stitch: { colour: 'var(--book-foil-hi)', h: 2, head: 4, tail: [14, 19] },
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

/** Pencil-ring "+" on the spine and on the fore-edge (panel C1). It keeps `size` on screen; the hit area reaches 44 px. Centres are in page units. */
export const ADD_PAGE_BUTTON = {
  size: 28,
  iconSize: 16,
  /** At the spine a mouse gets the button only, or its press area would cover the today ribbon's tail. */
  hit: { spine: '[--add-hit:28px] pointer-coarse:[--add-hit:44px]', foreEdge: '[--add-hit:44px]' },
  spine: { left: '50%', top: 'calc(100% + 1px)' },
  foreEdge: { left: 'calc(100% + 44px)', top: 'calc(100% - 26px)' },
  rest: 'border-[1.5px] border-dashed border-[var(--book-pencil)] bg-[var(--book-paper)] text-[var(--book-ink-2)] transition-colors motion-reduce:transition-none',
  active: 'border-solid border-[var(--book-ink-2)] text-[var(--book-ink)]',
  hover: 'hover:border-solid hover:border-[var(--book-ink-2)] hover:text-[var(--book-ink)]',
} as const;

/** CSS variable that carries the book's scale down to the parts that must not shrink with it. */
export const BOOK_SCALE_VAR = '--book-scale';

/** The page-limit note sits this far above the page's bottom edge. */
export const LIMIT_NOTE_BOTTOM = 44;

/** The page rail in the phone's page sheet: a numbered box per page with a caption below. */
export const PAGE_RAIL = { boxW: 46, boxH: 56, gap: 6, fade: 28 } as const;

/** Titles of sheets, dialogs and popovers: the app sans, never a book face. */
export const CHROME_TITLE = 'm-0 whitespace-normal break-words text-base font-semibold leading-snug text-[var(--book-ink)]';
