/** Page-turn and drag timings of the book (px, ms). */
export const TURN_START_PX = 8;
export const DRAG_START_PX = 3;
export const HOLD_EDGE_PX = 26;
/** A touch tap on empty paper this close to the book's outer edge turns the page. */
export const EDGE_TAP_PX = 40;
export const HOLD_TURN_MS = 620;
export const SETTLE_DRAG_MS = [160, 420] as const;
export const SETTLE_AUTO_MS = 420;
/** Time constant with which the held corner closes in on the finger. */
export const FOLLOW_MS = 18;
/** A page has to rest this long before its neighbours are built ahead of the next turn. */
export const WARM_DELAY_MS = 120;
export const REDUCED_FADE_MS = 180;
export const COVER_BOARD_PX = 7;

export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
/** A release faster than this (px/ms) decides the turn by its direction, not by how far it went. */
export const FLICK_VELOCITY = 0.45;
/** A horizontal move counts as a turn only when it is not mostly vertical. */
export const TURN_HORIZONTAL_RATIO = 0.8;
export const SETTLE_DRAG_PX_PER_MS = 0.5;
/** An automatic turn arcs the corner this far toward the page edge. */
export const AUTO_LIFT_PX = 80;
/** A grab in the upper part of the page lifts the top corner. */
export const TOP_GRAB_FRACTION = 0.38;
export const COVER_BOARD = {
  perspective: 2400,
  singleOpenDeg: -102,
  spreadOpenDeg: -180,
  autoMs: 780,
  dragMsPerDeg: 3.2,
  minDragMs: 180,
  shadeAlpha: 0.34,
  castScale: 1.03,
  castAlpha: 0.85,
  castBlurPx: 9,
  minGrabPx: 80,
} as const;

/** How far past the page the fold still cuts what sticks out of it, in stage px: more than any marker overhangs. */
export const MARKER_FOLD_BLEED = 160;

export const TURN_STYLE = {
  paperBack: 'var(--book-grain), var(--book-paper-warm)',
  paperFront: 'var(--book-grain), var(--book-paper)',
  castLength: 70,
  strip: 3000,
  /** The shading strips are this wide and scaled to size, so a frame never changes a layout width. */
  stripUnit: 100,
  cast: 'linear-gradient(90deg, rgb(20 16 8/.4), rgb(20 16 8/.12) 35%, transparent)',
  shade: 'linear-gradient(90deg, rgb(20 16 8/.3), rgb(20 16 8/.12) 9%, rgb(20 16 8/.03) 36%, rgb(20 16 8/.08))',
  backTint: 'rgb(120 96 50/.07)',
  backShadow: '0 0 1px rgb(20 16 8/.55), -3px 8px 12px rgb(20 16 8/.34)',
  boardFace:
    'var(--book-weave), linear-gradient(155deg, rgb(255 255 255/.09), transparent 42%, rgb(0 0 0/.22)), var(--book-linen)',
  boardShadow: 'linear-gradient(90deg, rgb(20 16 8/.55), rgb(20 16 8/.2))',
} as const;

/** The page curl in the bottom outer corner, in screen px. Its stacking is `BOOK_LAYERS.curl` in `config/shell`. */
export const CURL = {
  targetPx: 44,
  restPx: 12,
  hoverPx: 28,
  growMs: 160,
  /** The curl stops this far short of the page number. */
  folioGapPx: 2,
  ringInsetPx: 2,
  ringRadiusPx: 4,
  radiusPx: 3,
  shadow: '-2px 5px -1px rgb(40 30 10/.3)',
} as const;

/** Share of the swing over which depth and turn shading leave the flat page, and again return to it. */
export const TURN_FLATTEN_WINDOW = 0.3;

/** A stamp whose country has just been unlocked presses in and settles. */
export const UNLOCK_PRESS = { scale: 0.97, ms: 200 } as const;
