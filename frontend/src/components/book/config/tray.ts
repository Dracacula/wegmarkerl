import type { JournalElementType } from '../domain/chapterTypes';

export type TrayGroupId = 'layouts' | 'trip' | 'memories' | 'decor';

export interface TrayGroup {
  id: TrayGroupId;
  /** Element types of the group, in tray order. Layouts and the decor stickers are not element types and come from the catalogs. */
  items?: readonly JournalElementType[];
}

/** Sheets b and f: Gallery and Ticket sit with the memories, the decor group lists the sticker pack after the divider. */
export const TRAY_GROUPS: readonly TrayGroup[] = [
  { id: 'layouts' },
  { id: 'trip', items: ['map', 'stamp', 'stops', 'stats', 'weather', 'location-pin'] },
  { id: 'memories', items: ['photo', 'gallery', 'photo-strip', 'note', 'quote', 'checklist', 'ticket'] },
  { id: 'decor', items: ['divider', 'sticker'] },
];

/** The contents page takes photos from any trip and stickers, nothing that belongs to a chapter. */
export const BOOK_TRAY_GROUPS: readonly TrayGroup[] = [
  { id: 'memories', items: ['photo'] },
  { id: 'decor', items: ['sticker'] },
];

/** Ids of the tabs a page adds to the toolbox. */
export const TRAY_PAGE_TABS = { contents: 'page-contents', bookplate: 'page-bookplate', chapter: 'page-chapter-tab', markers: 'page-markers', marker: 'page-marker', ribbon: 'page-ribbon' } as const;

export const TRAY = {
  /** One height in every tab, so the book never rescales. Its 1px top edge comes out of the row's bottom padding. */
  desk: { h: 150, tabsH: 40, rowPad: '10px 20px 11px', rowGap: 10 },
  /** Sheet f: one row of tiles `rowH` tall, or pulled up to the whole group (`maxHeight` caps the sheet and the group scrolls). A drag of `dragPx` on the handle switches. */
  sheet: { tabsH: 42, rowH: 104, rowPad: '10px 12px 6px', rowGap: 8, radius: 18, handle: { w: 38, h: 5, dragPx: 24 }, maxHeight: '40dvh' },
  /** Landscape phone: a full-height column at the right edge, its width is `LANDSCAPE_PHONE.trayW`. */
  side: { tabsH: 42, rowPad: '10px 12px 12px', rowGap: 8 },
  /** Width of the fade on the edge of a tab or tile row that has more content beyond it. */
  edgeFadePx: 28,
  /** The one tile of every item tab; `thumbH` holds a layout page or an icon. */
  tile: { w: 78, h: 88, thumbH: 44, iconPx: 30 },
  /** `thumb` is the page in a toolbox tile, `pageW`/`pageH` the one in the page menus. */
  layout: { thumb: { w: 32, h: 44 }, pageW: 40, pageH: 54 },
  sticker: { previewPx: 30 },
  photoPicker: { thumbPx: 96 },
  /** Element tab controls: picture tiles, round swatches, and the smallest hit area on a phone. */
  option: { tileW: 66, tileH: 60, previewW: 30, previewH: 24, swatchPx: 22, touchPx: 44, groupGapPx: 28 },
} as const;
