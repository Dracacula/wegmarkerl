import { TAB_STYLE } from './shell';

/** Stage px. `along` runs parallel to the anchor edge, `depth` across it; `overhang` is how much of the depth lies past the page edge and stays under the catalog's overhang cap. */
export const MARKER_SIZES = {
  ribbon: { along: 11, depth: 352, overhang: 8, tail: 6 },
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
  ribbonShadow: '1px 0 2px rgb(0 0 0/.25)',
  stickyFont: "400 11.5px/1.25 var(--font-hand)",
  stickyPadding: '9px 8px',
  stickyShadow: '0 1px 1px rgb(40 30 10/.2), 0 8px 12px -6px rgb(40 30 10/.4)',
  frame: '1.5px dashed var(--book-brass)',
  handleBorder: '2px solid var(--book-brass)',
  handle: 16,
  handleShadow: '0 1px 2px rgb(40 30 10/.35)',
  handleRadius: 2,
  rotateLift: 2.2,
} as const;

/** Tab and ribbon ids whose paper is light enough to need dark lettering. */
export const LIGHT_TAB_COLOURS: ReadonlySet<string> = new Set(['sand', 'brass']);

/** A ribbon's swallowtail points away from the edge it hangs from; the band's gradient runs across its short side. */
export const RIBBON_SHAPE = {
  top: { clip: 'polygon(0 0, 100% 0, 100% 100%, 50% calc(100% - 6px), 0 100%)', angle: '90deg' },
  bottom: { clip: 'polygon(0 0, 50% 6px, 100% 0, 100% 100%, 0 100%)', angle: '90deg' },
  left: { clip: 'polygon(0 0, 100% 0, calc(100% - 6px) 50%, 100% 100%, 0 100%)', angle: '180deg' },
  right: { clip: 'polygon(6px 50%, 0 0, 100% 0, 100% 100%, 0 100%)', angle: '180deg' },
} as const;
