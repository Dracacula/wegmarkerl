import { resolveNoteDesign } from '@/components/book/config/noteDesigns';
import { resolveStampDesign } from '@/components/book/config/stampDesigns';
import { PAGE_H, PAGE_MARGIN_PCT, PAGE_W } from '../config/stage';
import {
  STICKER_IDS,
  type JournalElement,
  type JournalElementType,
  type JournalPageDocV2,
  type NoteElement,
  type StampElement,
  type StickerElement,
  type StickerId,
  type StickerColorVariant,
} from './chapterTypes';
import { ELEMENT_DEFAULTS } from '../config/elementStyles';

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

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

const VALID_STICKERS = new Set<string>(STICKER_IDS);

export function getMaxZIndex(page: JournalPageDocV2): number {
  let max = 0;
  for (const el of page.elements) {
    if (el.zIndex > max) max = el.zIndex;
  }
  return max;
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

  const fits = (x: number, y: number): boolean => {
    const candidate: RectBox = { x, y, w, h };
    return !existing.some((el) => rectsOverlap(candidate, el, 2));
  };

  if (options?.preferredX != null && options?.preferredY != null) {
    const px = clamp(options.preferredX, marginX, maxX);
    const py = clamp(options.preferredY, marginTop, maxY);
    if (fits(px, py)) {
      return { x: Math.round(px * 10) / 10, y: Math.round(py * 10) / 10 };
    }
  }

  for (let y = marginTop; y <= maxY + 0.001; y += 4) {
    for (let x = marginX; x <= maxX + 0.001; x += 6) {
      if (fits(x, y)) {
        return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
      }
    }
  }

  const at = (k: number) => ({
    x: Math.round(clamp(marginX + k * PLACEMENT.cascadeStep.x, marginX, maxX) * 10) / 10,
    y: Math.round(clamp(marginTop + k * PLACEMENT.cascadeStep.y, marginTop, maxY) * 10) / 10,
  });
  const stacked = (p: { x: number; y: number }) => existing.some((el) => el.x === p.x && el.y === p.y);
  let k = existing.length % PLACEMENT.cascadeLength;
  for (let tries = 0; tries < PLACEMENT.cascadeTries && stacked(at(k)); tries += 1) k += 1;
  return at(k);
}

/** Whether a box lies on bare paper of the page; boxes that merely touch do not collide. */
export function isFreePaper(page: JournalPageDocV2, box: RectBox): boolean {
  return !page.elements.some((el) => rectsOverlap(box, el, 0));
}

export function createDefaultElement<T extends JournalElementType>(
  type: T,
  page: JournalPageDocV2,
  overrides: Partial<Extract<JournalElement, { type: T }>> = {}
): Extract<JournalElement, { type: T }> {
  const zIndex = getMaxZIndex(page) + 1;
  const id = createClientId();
  const baseDefaults = (
    w: number,
    h: number,
    preferredX?: number,
    preferredY?: number
  ) => {
    const slot = findOpenSlotOnPage(page, w, h, { preferredX, preferredY });
    return { id, x: slot.x, y: slot.y, w, h, rotation: 0, zIndex };
  };

  let created: JournalElement;
  switch (type) {
    case 'map':
      created = {
        ...baseDefaults(84, 52, 8, 10),
        type: 'map',
        style: ELEMENT_DEFAULTS.map.style,
        ...overrides,
      };
      break;
    case 'stamp': {
      const ov = overrides as Partial<StampElement>;
      const designSpec = resolveStampDesign(ov.stampStyle);
      created = {
        ...baseDefaults(designSpec.defaultWidthPct, designSpec.defaultHeightPct, 62, 12),
        type: 'stamp',
        countryCode: null,
        stampStyle: designSpec.id,
        inkColor: ELEMENT_DEFAULTS.stamp.inkColor,
        rotation: -3,
        ...overrides,
      };
      break;
    }
    case 'stops':
      created = {
        ...baseDefaults(46, 32, 8, 12),
        type: 'stops',
        scope: page.dayId ? 'day' : 'all',
        dayId: page.dayId ?? null,
        dayNumber: page.dayNumber ?? null,
        showConnectingLines: true,
        layout: ELEMENT_DEFAULTS.stops.layout,
        ...overrides,
      };
      break;
    case 'gallery':
      created = {
        ...baseDefaults(40, 32, 54, 12),
        type: 'gallery',
        scope: page.dayId ? 'day' : 'all',
        dayId: page.dayId ?? null,
        dayNumber: page.dayNumber ?? null,
        layout: ELEMENT_DEFAULTS.gallery.layout,
        ...overrides,
      };
      break;
    case 'photo':
      created = {
        ...baseDefaults(38, 30, 12, 14),
        type: 'photo',
        attachmentId: '',
        caption: '',
        showCaption: true,
        frame: ELEMENT_DEFAULTS.photo.frame,
        ...overrides,
      };
      break;
    case 'note': {
      const ov = overrides as Partial<NoteElement>;
      const designSpec = resolveNoteDesign(ov.variant);
      const showHeading =
        typeof ov.showHeading === 'boolean'
          ? ov.showHeading
          : designSpec.defaultShowHeading;
      created = {
        ...baseDefaults(designSpec.defaultWidthPct, designSpec.defaultHeightPct, 8, 66),
        type: 'note',
        text: '',
        fontScale: 1.0,
        variant: designSpec.id,
        showHeading,
        stickyColor: ov.stickyColor ?? designSpec.defaultTint,
        fontFamily: ov.fontFamily ?? ELEMENT_DEFAULTS.note.fontFamily,
        ...overrides,
      };
      break;
    }
    case 'sticker': {
      const requestedId = (overrides as Partial<StickerElement>).stickerId;
      const stickerId: StickerId =
        requestedId && VALID_STICKERS.has(requestedId) ? requestedId : 'washi-tape';
      const aspect = STICKER_DEFAULT_ASPECTS[stickerId] ?? 1.2;
      const wPct = aspect >= 2.5 ? 26 : 16;
      const hPct = clamp(
        Math.round(((wPct * PAGE_W) / (aspect * PAGE_H)) * 10) / 10,
        5,
        24
      );
      created = {
        ...baseDefaults(wPct, hPct, 66, 12),
        type: 'sticker',
        stickerId,
        colorVariant: ELEMENT_DEFAULTS.sticker.colorVariant,
        ...overrides,
      };
      break;
    }
    case 'stats':
      created = {
        ...baseDefaults(84, 22, 8, 62),
        type: 'stats',
        style: ELEMENT_DEFAULTS.stats.style,
        distanceUnit: ELEMENT_DEFAULTS.stats.distanceUnit,
        ...overrides,
      };
      break;
    case 'quote':
      created = {
        ...baseDefaults(78, 19, 11, 56),
        type: 'quote',
        text: '',
        attribution: '',
        style: ELEMENT_DEFAULTS.quote.style,
        ...overrides,
      };
      break;
    case 'ticket':
      created = {
        ...baseDefaults(84, 21, 8, 60),
        type: 'ticket',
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
        ...overrides,
      };
      break;
    case 'weather':
      created = {
        ...baseDefaults(42, 18, 50, 12),
        type: 'weather',
        condition: ELEMENT_DEFAULTS.weather.createdCondition,
        tempHighC: 22,
        tempLowC: 14,
        unit: ELEMENT_DEFAULTS.weather.unit,
        locationLabel: '',
        dateLabel: '',
        ...overrides,
      };
      break;
    case 'checklist':
      created = {
        ...baseDefaults(44, 26, 8, 42),
        type: 'checklist',
        title: 'Highlights',
        tint: ELEMENT_DEFAULTS.checklist.tint,
        items: [
          { id: createClientId(), text: '', checked: false },
          { id: createClientId(), text: '', checked: false },
          { id: createClientId(), text: '', checked: false },
        ],
        ...overrides,
      };
      break;
    case 'location-pin':
      created = {
        ...baseDefaults(48, 13, 8, 12),
        type: 'location-pin',
        stopId: null,
        label: '',
        coordinates: '',
        elevationLabel: '',
        style: ELEMENT_DEFAULTS['location-pin'].style,
        ...overrides,
      };
      break;
    case 'divider':
      created = {
        ...baseDefaults(84, 9, 8, 38),
        type: 'divider',
        label: '',
        style: ELEMENT_DEFAULTS.divider.style,
        inkColor: ELEMENT_DEFAULTS.divider.inkColor,
        ...overrides,
      };
      break;
    case 'photo-strip':
      created = {
        ...baseDefaults(24, 46, 68, 14),
        type: 'photo-strip',
        attachmentIds: [],
        caption: '',
        stripStyle: ELEMENT_DEFAULTS['photo-strip'].stripStyle,
        ...overrides,
      };
      break;
  }

  return created as Extract<JournalElement, { type: T }>;
}
