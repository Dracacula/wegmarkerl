import { PAGE_H, PAGE_W } from './stage';

/** Screen pixels, so a small phone shows fewer lines and never smaller ones. */
const LINE = {
  mouse: { line: 28, title: 16, groupGap: 8, text: 15.5, number: 14, foot: 0 },
  touch: { line: 34, title: 15, groupGap: 6, text: 14, number: 13, foot: 46 },
} as const;

/** Page units, and the smallest size on the screen. */
const HEAD = { size: 30, minPx: 20, subtitle: 15.5, subtitleMinPx: 13, subtitleLine: 1.4, subtitleGap: 6, listGap: 14 } as const;

/** Below this the page is narrower than a line of text (a phone held sideways), so the text shrinks with it. */
const MIN_TEXT_SCALE = 0.52;

export const ARCHIVE_PAGE = {
  side: 40,
  top: 46,
  foot: 56,
  /** Keeps the way back clear of the page corners that turn. */
  footSidePx: 44,
  footTextPx: 13,
  bleed: 8,
  gap: 6,
  leaderMin: 12,
  titleLine: 1.2,
  asidePx: 13,
  linkIconPx: 13,
  noticePx: 13,
} as const;

export const ARCHIVE_TEXT_W = PAGE_W - 2 * ARCHIVE_PAGE.side;

/** Everything in page units at the scale the book is drawn at. */
export function archiveSizes(scale: number, touch: boolean) {
  const px = (value: number) => value / Math.max(MIN_TEXT_SCALE, Math.min(1, scale));
  const look = LINE[touch ? 'touch' : 'mouse'];
  const subtitle = Math.max(HEAD.subtitle, px(HEAD.subtitleMinPx));
  const foot = Math.max(ARCHIVE_PAGE.foot, px(look.foot));
  return {
    px,
    line: px(look.line),
    title: px(look.title),
    titleLine: px(look.title * ARCHIVE_PAGE.titleLine),
    groupGap: px(look.groupGap),
    text: px(look.text),
    number: px(look.number),
    foot,
    heading: Math.max(HEAD.size, px(HEAD.minPx)),
    subtitle,
    subtitleLine: subtitle * HEAD.subtitleLine,
    subtitleGap: HEAD.subtitleGap,
    listGap: HEAD.listGap,
    room: PAGE_H - ARCHIVE_PAGE.top - foot,
  };
}

export type ArchiveSizes = ReturnType<typeof archiveSizes>;
