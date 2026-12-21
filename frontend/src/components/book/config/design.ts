/** Sizes (stage px) and timings of the design-mode tools; colours are the `--book-*` tokens. */
/** Two presses this close together are a double press; matches the browser's own `dblclick` interval. */
export const DOUBLE_PRESS_MS = 500;

export const DESIGN = {
  nudgePct: 0.5,
  nudgeCommitMs: 400,
  duplicateOffsetPct: 3,
  /** Stitched thread: dash and gap lengths and the stroke. */
  thread: { strokePx: 1.5, dashPx: 7, gapPx: 4 },
  pin: { sizePx: 13, inset: -7, hitSlopPx: 16 },
  edgeHandle: { lengthPx: 22, thicknessPx: 8, inset: -4 },
  knob: { sizePx: 24, gapPx: 16, stemPx: 16 },
  /** The element toolbar opens below an element whose top is within `flipBelowPct` of the page top. */
  tag: { gapPx: 14, heightPx: 38, flipBelowPct: 100 / 3, edgeMarginPct: 22 },
  chalk: { strokePx: 1.5, capPx: 7, capInsetPx: 5 },
  carried: { originOpacity: 0.28, liftShadow: '0 10px 18px rgb(30 20 0/.35)' },
  /** The stand-in a tray item becomes while it is carried over the book. */
  ghost: { border: '1.5px dashed var(--book-brass)', fontPx: 13 },
} as const;

export const CARRIED_CLONE_ID = 'carried-clone';

export type HandleId = 'nw' | 'ne' | 'sw' | 'se' | 'n' | 'e' | 's' | 'w' | 'rotate';
export const CORNER_HANDLES = ['nw', 'ne', 'sw', 'se'] as const;
export const NOTE_EDGE_HANDLES = ['n', 'e', 's', 'w'] as const;
