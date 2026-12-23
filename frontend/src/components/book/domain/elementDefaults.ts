import { resolveNoteDesign } from '@/components/book/config/noteDesigns';
import { resolveStampDesign } from '@/components/book/config/stampDesigns';
import { PAGE_H, PAGE_MARGIN_PCT, PAGE_W } from '../config/stage';
import {
  STICKER_IDS,
  type JournalElement,
  type JournalElementBase,
  type JournalElementType,
  type JournalPageDocV2,
  type StickerId,
  type StickerColorVariant,
} from './chapterTypes';
import { ELEMENT_DEFAULTS } from '../config/elementStyles';
import { clamp, topZ } from './values';

export const STICKER_DEFAULT_ASPECTS: Record<StickerId, number> = {
  'washi-tape': 3.2,
  'torn-tape': 3.2,
  'striped-tape': 3.2,
  'dotted-tape': 3.2,
  'photo-corner': 1.0,
  'brass-pin': 0.85,
  paperclip: 0.55,
  'compass-rose': 1.0,
  postmark: 1.0,
  'train-ticket': 1.85,
  'sea-shell': 1.1,
  'mountain-peaks': 1.5,
  'pine-tree': 0.85,
  sunburst: 1.0,
  'coffee-cup': 1.1,
  'vintage-camera': 1.35,
  'luggage-tag': 1.65,
  'hand-arrow': 1.8,
  'flag-pin': 0.9,
};

export const STICKER_DEFAULT_COLORS: Record<StickerId, StickerColorVariant> = {
  'washi-tape': 'kraft',
  'torn-tape': 'kraft',
  'striped-tape': 'forest',
  'dotted-tape': 'terracotta',
  'photo-corner': 'ink',
  'brass-pin': 'brass',
  paperclip: 'ink',
  'compass-rose': 'brass',
  postmark: 'terracotta',
  'train-ticket': 'kraft',
  'sea-shell': 'terracotta',
  'mountain-peaks': 'forest',
  'pine-tree': 'forest',
  sunburst: 'brass',
  'coffee-cup': 'ink',
  'vintage-camera': 'ink',
  'luggage-tag': 'kraft',
  'hand-arrow': 'terracotta',
  'flag-pin': 'terracotta',
};

export function createClientId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'el-' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

const VALID_STICKERS = new Set<string>(STICKER_IDS);

export function getMaxZIndex(page: JournalPageDocV2): number {
  return topZ(page.elements);
}

interface RectBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

const PLACEMENT = { cascadeStep: { x: 5, y: 6 }, cascadeLength: 7, cascadeTries: 64 } as const;

function rectsOverlap(a: RectBox, b: RectBox, pad = 2): boolean {
  return (
    a.x < b.x + b.w + pad &&
    a.x + a.w + pad > b.x &&
    a.y < b.y + b.h + pad &&
    a.y + a.h + pad > b.y
  );
}

export function findOpenSlotOnPage(
  page: JournalPageDocV2,
  w: number,
  h: number,
  options?: { preferredX?: number; preferredY?: number }
): { x: number; y: number } {
  const marginX = PAGE_MARGIN_PCT;
  const marginTop = 8;
  const marginBottom = 6;
  const maxX = Math.max(marginX, 100 - marginX - w);
  const maxY = Math.max(marginTop, 100 - marginBottom - h);
  const existing = page.elements;
  const tenths = (x: number, y: number) => ({ x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 });

  const fits = (x: number, y: number): boolean => {
    const candidate: RectBox = { x, y, w, h };
    return !existing.some((el) => rectsOverlap(candidate, el, 2));
  };

  if (options?.preferredX != null && options?.preferredY != null) {
    const px = clamp(options.preferredX, marginX, maxX);
    const py = clamp(options.preferredY, marginTop, maxY);
    if (fits(px, py)) return tenths(px, py);
  }

  for (let y = marginTop; y <= maxY + 0.001; y += 4) {
    for (let x = marginX; x <= maxX + 0.001; x += 6) {
      if (fits(x, y)) return tenths(x, y);
    }
  }

  const at = (k: number) =>
    tenths(clamp(marginX + k * PLACEMENT.cascadeStep.x, marginX, maxX), clamp(marginTop + k * PLACEMENT.cascadeStep.y, marginTop, maxY));
  const stacked = (p: { x: number; y: number }) => existing.some((el) => el.x === p.x && el.y === p.y);
  let k = existing.length % PLACEMENT.cascadeLength;
  for (let tries = 0; tries < PLACEMENT.cascadeTries && stacked(at(k)); tries += 1) k += 1;
  return at(k);
}

export function isFreePaper(page: JournalPageDocV2, box: RectBox): boolean {
  return !page.elements.some((el) => rectsOverlap(box, el, 0));
}

type ElementOf<T extends JournalElementType> = Extract<JournalElement, { type: T }>;

/** `box` is [width, height, preferred x, preferred y] in page percent. */
type Blueprint<T extends JournalElementType> = (
  page: JournalPageDocV2,
  overrides: Partial<ElementOf<T>>
) => {
  box: readonly [number, number, number, number];
  fields: Omit<ElementOf<T>, keyof JournalElementBase> & { rotation?: number };
};

const pageScope = (page: JournalPageDocV2) => ({
  scope: page.dayId ? ('day' as const) : ('all' as const),
  dayId: page.dayId ?? null,
  dayNumber: page.dayNumber ?? null,
});

const BLUEPRINTS: { [T in JournalElementType]: Blueprint<T> } = {
  map: () => ({ box: [84, 52, 8, 10], fields: { style: ELEMENT_DEFAULTS.map.style } }),
  stamp: (_page, overrides) => {
    const design = resolveStampDesign(overrides.stampStyle);
    return {
      box: [design.defaultWidthPct, design.defaultHeightPct, 62, 12],
      fields: { countryCode: null, stampStyle: design.id, inkColor: ELEMENT_DEFAULTS.stamp.inkColor, rotation: -3 },
    };
  },
  stops: (page) => ({
    box: [46, 32, 8, 12],
    fields: { ...pageScope(page), showConnectingLines: true, layout: ELEMENT_DEFAULTS.stops.layout },
  }),
  gallery: (page) => ({ box: [40, 32, 54, 12], fields: { ...pageScope(page), layout: ELEMENT_DEFAULTS.gallery.layout } }),
  photo: () => ({
    box: [38, 30, 12, 14],
    fields: { attachmentId: '', caption: '', showCaption: true, frame: ELEMENT_DEFAULTS.photo.frame },
  }),
  note: (_page, overrides) => {
    const design = resolveNoteDesign(overrides.variant);
    return {
      box: [design.defaultWidthPct, design.defaultHeightPct, 8, 66],
      fields: {
        text: '',
        fontScale: 1.0,
        variant: design.id,
        showHeading: typeof overrides.showHeading === 'boolean' ? overrides.showHeading : design.defaultShowHeading,
        stickyColor: overrides.stickyColor ?? design.defaultTint,
        fontFamily: overrides.fontFamily ?? ELEMENT_DEFAULTS.note.fontFamily,
      },
    };
  },
  sticker: (_page, overrides) => {
    const requested = overrides.stickerId;
    const stickerId: StickerId = requested && VALID_STICKERS.has(requested) ? requested : 'washi-tape';
    const aspect = STICKER_DEFAULT_ASPECTS[stickerId] ?? 1.2;
    const width = aspect >= 2.5 ? 26 : 16;
    const height = clamp(Math.round(((width * PAGE_W) / (aspect * PAGE_H)) * 10) / 10, 5, 24);
    return { box: [width, height, 66, 12], fields: { stickerId, colorVariant: ELEMENT_DEFAULTS.sticker.colorVariant } };
  },
  stats: () => ({
    box: [84, 22, 8, 62],
    fields: { style: ELEMENT_DEFAULTS.stats.style, distanceUnit: ELEMENT_DEFAULTS.stats.distanceUnit },
  }),
  quote: () => ({ box: [78, 19, 11, 56], fields: { text: '', attribution: '', style: ELEMENT_DEFAULTS.quote.style } }),
  ticket: () => ({
    box: [84, 21, 8, 60],
    fields: {
      mode: ELEMENT_DEFAULTS.ticket.mode,
      originCode: 'VIE',
      originLabel: 'Origin',
      destinationCode: 'ROM',
      destinationLabel: 'Destination',
      carrier: 'Rail',
      lineNumber: 'RJ 131',
      dateLabel: '',
      timeLabel: '08:30',
      bookingRef: '',
    },
  }),
  weather: () => ({
    box: [42, 18, 50, 12],
    fields: {
      condition: ELEMENT_DEFAULTS.weather.createdCondition,
      tempHighC: 22,
      tempLowC: 14,
      unit: ELEMENT_DEFAULTS.weather.unit,
      locationLabel: '',
      dateLabel: '',
    },
  }),
  checklist: () => ({
    box: [44, 26, 8, 42],
    fields: {
      title: 'Highlights',
      tint: ELEMENT_DEFAULTS.checklist.tint,
      items: Array.from({ length: 3 }, () => ({ id: createClientId(), text: '', checked: false })),
    },
  }),
  'location-pin': () => ({
    box: [48, 13, 8, 12],
    fields: { stopId: null, label: '', coordinates: '', elevationLabel: '', style: ELEMENT_DEFAULTS['location-pin'].style },
  }),
  divider: () => ({
    box: [84, 9, 8, 38],
    fields: { label: '', style: ELEMENT_DEFAULTS.divider.style, inkColor: ELEMENT_DEFAULTS.divider.inkColor },
  }),
  'photo-strip': () => ({
    box: [24, 46, 68, 14],
    fields: { attachmentIds: [], caption: '', stripStyle: ELEMENT_DEFAULTS['photo-strip'].stripStyle },
  }),
};

export function createDefaultElement<T extends JournalElementType>(
  type: T,
  page: JournalPageDocV2,
  overrides: Partial<ElementOf<T>> = {}
): ElementOf<T> {
  const zIndex = getMaxZIndex(page) + 1;
  const id = createClientId();
  const { box, fields } = (BLUEPRINTS[type] as Blueprint<T>)(page, overrides);
  const [w, h, preferredX, preferredY] = box;
  const slot = findOpenSlotOnPage(page, w, h, { preferredX, preferredY });
  return { id, x: slot.x, y: slot.y, w, h, rotation: 0, zIndex, type, ...fields, ...overrides } as unknown as ElementOf<T>;
}
