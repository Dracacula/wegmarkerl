import { TAB_STYLE } from './shell';

export const MARKER_SIZES = {
  ribbon: { along: 11 },
  tab: { along: 74, depth: 40, overhang: 16 },
} as const;

export const STICKY_DEFAULT_W_PCT = 24;

export const MARKER_HIT_PX = 44;

export const MARKER_NUDGE_PCT = 1;
export const MARKER_NUDGE_COMMIT_MS = 400;

export const MARKER_STYLE = {
  tabFont: TAB_STYLE.font,
  tabLines: 3,
  tabPadding: '5px 4px',
  tabRadius: { top: '0 0 6px 6px', right: '0 6px 6px 0', bottom: '6px 6px 0 0', left: '6px 0 0 6px' },
  tabShadow: '1px 1px 0 rgb(0 0 0/.14), 2px 2px 5px rgb(20 16 8/.18)',
  stickyFont: "400 11.5px/1.25 var(--font-hand)",
  frame: '1.5px dashed var(--book-brass)',
  handleBorder: '2px solid var(--book-brass)',
  handle: 16,
  handleShadow: '0 1px 2px rgb(40 30 10/.35)',
  handleRadius: 2,
  rotateLift: 2.2,
} as const;

export const MARKER_SHADOW_REACH = 16;

export const MARKER_PRESS = { min: 24, touch: 44, inset: 24, sideDesk: 20 } as const;
export const MARKER_TIP = { maxWidth: 240, lines: 2, gap: 8, font: '600 12px/1.3 var(--font-label)' } as const;
