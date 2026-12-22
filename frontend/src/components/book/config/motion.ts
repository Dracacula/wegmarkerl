export const TURN_START_PX = 8;
export const DRAG_START_PX = 3;
export const HOLD_EDGE_PX = 26;
export const EDGE_TAP_PX = 40;
export const HOLD_TURN_MS = 620;
export const SETTLE_DRAG_MS = [160, 420] as const;
export const SETTLE_AUTO_MS = 420;
export const FOLLOW_MS = 18;
export const WARM_DELAY_MS = 120;
export const REDUCED_FADE_MS = 180;
export const COVER_BOARD_PX = 7;

export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
export const FLICK_VELOCITY = 0.45;
export const TURN_HORIZONTAL_RATIO = 0.8;
export const SETTLE_DRAG_PX_PER_MS = 0.5;
export const AUTO_LIFT_PX = 80;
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

/** Must exceed any marker overhang. */
export const MARKER_FOLD_BLEED = 160;

export const TURN_STYLE = {
  paperBack: 'var(--book-grain), var(--book-paper-warm)',
  paperFront: 'var(--book-grain), var(--book-paper)',
  castLength: 70,
  strip: 3000,
  /** Strips are scaled to size so a frame never changes a layout width. */
  stripUnit: 100,
  cast: 'linear-gradient(90deg, rgb(20 16 8/.4), rgb(20 16 8/.12) 35%, transparent)',
  shade: 'linear-gradient(90deg, rgb(20 16 8/.3), rgb(20 16 8/.12) 9%, rgb(20 16 8/.03) 36%, rgb(20 16 8/.08))',
  backTint: 'rgb(120 96 50/.07)',
  backShadow: '0 0 1px rgb(20 16 8/.55), -3px 8px 12px rgb(20 16 8/.34)',
  boardFace:
    'var(--book-weave), linear-gradient(155deg, rgb(255 255 255/.09), transparent 42%, rgb(0 0 0/.22)), var(--book-linen)',
  boardShadow: 'linear-gradient(90deg, rgb(20 16 8/.55), rgb(20 16 8/.2))',
} as const;

export const CURL = {
  targetPx: 44,
  restPx: 12,
  hoverPx: 28,
  growMs: 160,
  folioGapPx: 2,
  ringInsetPx: 2,
  ringRadiusPx: 4,
  radiusPx: 3,
  shadow: '-2px 5px -1px rgb(40 30 10/.3)',
} as const;

export const TURN_FLATTEN_WINDOW = 0.3;

export const UNLOCK_PRESS = { scale: 0.97, ms: 200 } as const;
