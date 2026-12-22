import { TAB_COLOURS } from '../domain/catalog';

export const CONTENTS_AUTO_DAYS_MAX_CHAPTERS = 6;

export const CONTENTS_ALL_DAYS_PER_CHAPTER = 3;

export const CHAPTER_COLOUR_TOKENS: Readonly<Record<string, string>> = Object.fromEntries(TAB_COLOURS.map((id) => [id, `var(--book-tab-${id})`]));
export const CHAPTER_INK_TOKENS: Readonly<Record<string, string>> = Object.fromEntries(TAB_COLOURS.map((id) => [id, `var(--book-tab-${id}-ink)`]));

export const CHAPTER_INK_MIX = 62;

export const ROUTE_STYLE = {
  lineLeft: 6,
  lineWidth: 1.5,
  waypoint: 13,
  indent: 32,
  titleSize: 18,
  subSize: 12.5,
  stopSize: 15.5,
  stopNumberW: 18,
} as const;

export const INDEX_STYLE = {
  folioSize: 30,
  folioW: 52,
  titleSize: 18,
  subSize: 12.5,
  keyW: 12,
  keyH: 28,
  keyRadius: 3,
  rangeDays: 3,
} as const;
