import type { JournalMarkerKind } from '../domain/bookMarkers';
import { ELEMENT_TINTS } from './elementTint';
import { STICKY_DEFAULT_W_PCT } from './markers';

export const MARKER_KIND_ORDER: readonly JournalMarkerKind[] = ['ribbon', 'tab', 'sticky'];

export const NEW_MARKER = {
  ribbon: { edge: 'top', colour: 'brass', fromOuter: 12, step: 6 },
  tab: { colour: 'navy', text: '', along: 25, step: 14 },
  sticky: { tint: 'butter', rotation: -2, w: STICKY_DEFAULT_W_PCT, inset: 6, y: 14, step: 9 },
} as const;

export const MARKER_DROP_SLACK_PX = 24;

export const STICKY_PAPER: Readonly<Record<string, string>> = { butter: 'var(--book-sticky-butter)', rose: 'var(--book-sticky-rose)', sage: 'var(--book-sticky-sage)', sky: 'var(--book-sticky-sky)' };

export const MARKER_ROTATE_STEP_DEG = 3;

export const MARKER_GHOST = { zIndex: '2000', opacity: '0.9' } as const;

export const MARKER_TINT = ELEMENT_TINTS.note;

export const MARKER_GLYPH = { ribbon: { w: 8, h: 26 }, tab: { w: 26, h: 16 }, sticky: { w: 22, h: 22, tilt: -5 } } as const;
