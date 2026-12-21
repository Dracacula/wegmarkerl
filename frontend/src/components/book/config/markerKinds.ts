import type { JournalMarkerKind } from '../domain/bookMarkers';
import { ELEMENT_TINTS } from './elementTint';
import { STICKY_DEFAULT_W_PCT } from './markers';

/** Tray order of the picture tiles. */
export const MARKER_KIND_ORDER: readonly JournalMarkerKind[] = ['ribbon', 'tab', 'sticky'];

/**
 * What a new marker starts as. Along-edge values are percent of the page edge; `fromOuter` counts from the fore edge towards the gutter,
 * and `step` is how far the next marker added to the same page moves so it never sits exactly on the one before.
 */
export const NEW_MARKER = {
  ribbon: { edge: 'top', colour: 'brass', fromOuter: 12, step: 6 },
  tab: { colour: 'navy', text: '', along: 25, step: 14 },
  sticky: { tint: 'butter', rotation: -2, w: STICKY_DEFAULT_W_PCT, inset: 6, y: 14, step: 9 },
} as const;

/** A drop is only taken when the pointer is this close to a page (screen px): edge markers are dropped on the edge itself. */
export const MARKER_DROP_SLACK_PX = 24;

/** Two presses on a selected sticky within this time open its text. */
export const MARKER_DOUBLE_TAP = { ms: 400 } as const;

/** The sticky papers as swatches, from the book's tokens. */
export const STICKY_PAPER: Readonly<Record<string, string>> = { butter: 'var(--book-sticky-butter)', rose: 'var(--book-sticky-rose)', sage: 'var(--book-sticky-sage)', sky: 'var(--book-sticky-sky)' };

/** One rotate press on the sticky tab, in degrees. */
export const MARKER_ROTATE_STEP_DEG = 3;

/** The carried tile while a marker is dragged from the tray. */
export const MARKER_GHOST = { zIndex: '2000', opacity: '0.9' } as const;

/** What the marker tab's swatches and rings use (the brass of what the traveller adds). */
export const MARKER_TINT = ELEMENT_TINTS.note;

/** The tray tile pictures, in px; a sticky's picture is tilted a little like a note stuck on. */
export const MARKER_GLYPH = { ribbon: { w: 8, h: 26 }, tab: { w: 26, h: 16 }, sticky: { w: 22, h: 22, tilt: -5 } } as const;
