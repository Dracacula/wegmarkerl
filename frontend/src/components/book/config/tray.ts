import type { JournalElementType } from '../domain/chapterTypes';

export type TrayGroupId = 'layouts' | 'trip' | 'memories' | 'decor';

export interface TrayGroup {
  id: TrayGroupId;
  items?: readonly JournalElementType[];
}

export const TRAY_GROUPS: readonly TrayGroup[] = [
  { id: 'layouts' },
  { id: 'trip', items: ['map', 'stamp', 'stops', 'stats', 'weather', 'location-pin'] },
  { id: 'memories', items: ['photo', 'gallery', 'photo-strip', 'note', 'quote', 'checklist', 'ticket'] },
  { id: 'decor', items: ['divider', 'sticker'] },
];

export const BOOK_TRAY_GROUPS: readonly TrayGroup[] = [
  { id: 'memories', items: ['photo'] },
  { id: 'decor', items: ['sticker'] },
];

export const TRAY_PAGE_TABS = { contents: 'page-contents', bookplate: 'page-bookplate', chapter: 'page-chapter-tab', markers: 'page-markers', marker: 'page-marker', ribbon: 'page-ribbon' } as const;

export const TRAY = {
  desk: { h: 150, tabsH: 40, rowPad: '10px 20px 11px', rowGap: 10 },
  sheet: { tabsH: 42, rowH: 104, rowPad: '10px 12px 6px', rowGap: 8, radius: 18, handle: { w: 38, h: 5, dragPx: 24 }, maxHeight: '40dvh' },
  side: { tabsH: 42, rowPad: '10px 12px 12px', rowGap: 8 },
  edgeFadePx: 28,
  tile: { w: 78, h: 88, thumbH: 44, iconPx: 30 },
  layout: { thumb: { w: 32, h: 44 }, pageW: 40, pageH: 54 },
  sticker: { previewPx: 30 },
  photoPicker: { thumbPx: 96 },
  option: { tileW: 66, tileH: 60, previewW: 30, previewH: 24, swatchPx: 22, touchPx: 44, groupGapPx: 28 },
} as const;
