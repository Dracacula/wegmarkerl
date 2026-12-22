import { TAB_STYLE } from './shell';

/** Stage px. A ribbon runs the full page height (`RIBBON`). `along` runs parallel to the anchor edge, `depth` across it; `overhang` is how much of the depth lies past the page edge and stays under the catalog's overhang cap. */
export const MARKER_SIZES = {
  ribbon: { along: 11 },
  tab: { along: 74, depth: 40, overhang: 16 },
} as const;

/** A new sticky note starts 120 px wide, as a share of the page width. */
export const STICKY_DEFAULT_W_PCT = 24;

/** Touch and pointer target of a marker, in screen px; the hit area grows, the visual stays. */
export const MARKER_HIT_PX = 44;

/** One arrow press moves a marker by this much (page %, or % of the edge for edge markers). */
export const MARKER_NUDGE_PCT = 1;
export const MARKER_NUDGE_COMMIT_MS = 400;

export const MARKER_FADE_MS = 140;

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

/** Stage px around a marker that its shadow, tape or pin can still reach. */
export const MARKER_SHADOW_REACH = 16;

/** An overhang is a shortcut to its page. Screen px: at least `min` across; on a phone it reaches `inset` into the page, to `touch` in all. */
export const MARKER_PRESS = { min: 24, touch: 44, inset: 24, sideDesk: 20 } as const;
export const MARKER_TIP = { maxWidth: 240, lines: 2, gap: 8, font: '600 12px/1.3 var(--font-label)' } as const;
