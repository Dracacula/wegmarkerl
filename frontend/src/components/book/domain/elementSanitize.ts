import { parsePhotoFit, parsePhotoFits } from './photoFit';
import {
  ARCHIVAL_INK_IDS,
  NOTE_FONT_FAMILY_IDS,
  NOTE_PAPER_TINT_IDS,
} from '@/components/book/config/palettes';
import { STAMP_DESIGN_IDS } from '@/components/book/config/stampDesigns';
import { NOTE_DESIGN_IDS, resolveNoteDesign } from '@/components/book/config/noteDesigns';
import {
  DIVIDER_STYLE_OPTIONS,
  GALLERY_LAYOUT_OPTIONS,
  LOCATION_PIN_STYLE_OPTIONS,
  MAP_STYLE_OPTIONS,
  PHOTO_FRAME_OPTIONS,
  PHOTO_STRIP_STYLE_OPTIONS,
  QUOTE_STYLE_OPTIONS,
  STATS_STYLE_OPTIONS,
  STOPS_LAYOUT_OPTIONS,
  TICKET_MODE_OPTIONS,
  WEATHER_CONDITION_OPTIONS,
  ELEMENT_DEFAULTS,
  type StyleOptionSpec,
} from '@/components/book/config/elementStyles';
import { CHAPTER_LIMITS, ELEMENT_LIMITS, MIN_VISIBLE_FRACTION } from '../config/stage';
import {
  LEGACY_NOTE_MARKS,
  STICKER_COLOR_VARIANT_IDS,
  STICKER_IDS,
  type ChecklistItem,
  type JournalElement,
  type JournalElementBase,
  type JournalElementType,
} from './chapterTypes';
import { createClientId } from './elementDefaults';
import { stickyDesignOf } from './catalog';
import { clamp, finite, idString, oneOf, trimmedOrNull } from './values';

/** The server rejects an element with less than MIN_VISIBLE_FRACTION of its size on the page. */
export function clampReachable(pos: number, size: number): number {
  const required = Math.min(size, 100) * MIN_VISIBLE_FRACTION;
  return clamp(pos, required - size, 100 - required);
}

function finiteNumber(v: unknown, fallback: number): number {
  return finite(v) ? v : fallback;
}

function clampString(v: unknown, maxLen: number): string {
  if (typeof v !== 'string') return '';
  return v.length > maxLen ? v.slice(0, maxLen) : v;
}

const optionIds = <T extends string>(options: readonly StyleOptionSpec<T>[]): readonly T[] => options.map((o) => o.id);

const MAP_STYLE_IDS = optionIds(MAP_STYLE_OPTIONS);
const GALLERY_LAYOUT_IDS = optionIds(GALLERY_LAYOUT_OPTIONS);
const PHOTO_FRAME_IDS = optionIds(PHOTO_FRAME_OPTIONS);
const STOPS_LAYOUT_IDS = optionIds(STOPS_LAYOUT_OPTIONS);
const TICKET_MODE_IDS = optionIds(TICKET_MODE_OPTIONS);
const WEATHER_CONDITION_IDS = optionIds(WEATHER_CONDITION_OPTIONS);
const STATS_STYLE_IDS = optionIds(STATS_STYLE_OPTIONS);
const QUOTE_STYLE_IDS = optionIds(QUOTE_STYLE_OPTIONS);
const LOCATION_PIN_STYLE_IDS = optionIds(LOCATION_PIN_STYLE_OPTIONS);
const DIVIDER_STYLE_IDS = optionIds(DIVIDER_STYLE_OPTIONS);
const PHOTO_STRIP_STYLE_IDS = optionIds(PHOTO_STRIP_STYLE_OPTIONS);

const LEGACY_STAMP_KEY = '__LEGACY__';

export interface SeenElements {
  ids: Set<string>;
  mapDayKeys: Set<string>;
  stampKeys: Set<string>;
}

export const newSeenElements = (): SeenElements => ({ ids: new Set(), mapDayKeys: new Set(), stampKeys: new Set() });

type RawElement = Record<string, unknown>;
type ElementBase = Omit<JournalElementBase, 'type'>;
type Normalizers = {
  [T in JournalElementType]: (obj: RawElement, base: ElementBase, seen: SeenElements) => Extract<JournalElement, { type: T }> | null;
};

const scrollableOf = (obj: RawElement): { scrollable?: true } => (obj.scrollable === true ? { scrollable: true } : {});

function dayScopeOf(obj: RawElement): { scope: 'all' | 'day'; dayId: string | null; dayNumber: number | null } {
  const scope = obj.scope === 'day' ? 'day' : 'all';
  const dayId = scope === 'day' ? trimmedOrNull(obj.dayId) : null;
  const dayNumber = scope === 'day' && typeof obj.dayNumber === 'number' && Number.isInteger(obj.dayNumber) ? obj.dayNumber : null;
  return { scope, dayId, dayNumber };
}

function temperatureOf(raw: unknown): number | null {
  return finite(raw) ? clamp(raw, ELEMENT_LIMITS.temperatureMinC, ELEMENT_LIMITS.temperatureMaxC) : null;
}

function checklistItemsOf(raw: unknown): ChecklistItem[] {
  const items: ChecklistItem[] = [];
  for (const rawItem of Array.isArray(raw) ? raw : []) {
    if (items.length >= ELEMENT_LIMITS.checklistItems) break;
    if (!rawItem || typeof rawItem !== 'object') continue;
    const itemObj = rawItem as RawElement;
    items.push({
      id: trimmedOrNull(itemObj.id)?.slice(0, ELEMENT_LIMITS.idChars) ?? createClientId(),
      text: clampString(itemObj.text, ELEMENT_LIMITS.checklistItemChars),
      checked: itemObj.checked === true,
    });
  }
  return items;
}

/** [key, max characters, key older documents used]; the order is the saved key order. */
const TICKET_TEXTS = [
  ['originCode', ELEMENT_LIMITS.stationCodeChars, 'fromCode'],
  ['originLabel', ELEMENT_LIMITS.shortLabelChars, 'fromLabel'],
  ['destinationCode', ELEMENT_LIMITS.stationCodeChars, 'toCode'],
  ['destinationLabel', ELEMENT_LIMITS.shortLabelChars, 'toLabel'],
  ['carrier', ELEMENT_LIMITS.shortLabelChars, undefined],
  ['lineNumber', ELEMENT_LIMITS.lineNumberChars, 'lineRef'],
  ['dateLabel', ELEMENT_LIMITS.dateLabelChars, undefined],
  ['timeLabel', ELEMENT_LIMITS.timeLabelChars, undefined],
  ['bookingRef', ELEMENT_LIMITS.bookingRefChars, undefined],
] as const;

const NORMALIZERS: Normalizers = {
  map: (obj, base, seen) => {
    const dayId = trimmedOrNull(obj.dayId);
    const mapKey = dayId ?? '';
    if (seen.mapDayKeys.has(mapKey)) return null;
    seen.mapDayKeys.add(mapKey);
    const style = oneOf(obj.style, MAP_STYLE_IDS, ELEMENT_DEFAULTS.map.style);
    return { ...base, type: 'map', ...(dayId ? { dayId } : {}), style };
  },
  stamp: (obj, base, seen) => {
    const cc =
      typeof obj.countryCode === 'string' && /^[A-Za-z]{2}$/.test(obj.countryCode.trim())
        ? obj.countryCode.trim().toUpperCase()
        : null;
    const key = cc ?? LEGACY_STAMP_KEY;
    if (seen.stampKeys.has(key)) return null;
    seen.stampKeys.add(key);
    const stampStyle = oneOf(obj.stampStyle, STAMP_DESIGN_IDS, undefined);
    const inkColor = oneOf(obj.inkColor, ARCHIVAL_INK_IDS, undefined);
    return {
      ...base,
      type: 'stamp',
      countryCode: cc,
      ...(stampStyle ? { stampStyle } : {}),
      ...(inkColor ? { inkColor } : {}),
    };
  },
  stops: (obj, base) => {
    const showConnectingLines = obj.showConnectingLines === false ? false : true;
    const layout = oneOf(obj.layout, STOPS_LAYOUT_IDS, ELEMENT_DEFAULTS.stops.layout);
    return { ...base, type: 'stops', ...dayScopeOf(obj), showConnectingLines, layout, ...scrollableOf(obj) };
  },
  gallery: (obj, base) => {
    const layout = oneOf(obj.layout, GALLERY_LAYOUT_IDS, ELEMENT_DEFAULTS.gallery.layout);
    const fits = parsePhotoFits(obj.fits);
    return { ...base, type: 'gallery', ...dayScopeOf(obj), layout, ...(fits ? { fits } : {}) };
  },
  photo: (obj, base) => {
    const attachmentId =
      typeof obj.attachmentId === 'string' ? obj.attachmentId.trim() : '';
    if (!attachmentId || attachmentId.length > ELEMENT_LIMITS.attachmentIdChars) return null;
    const caption = clampString(obj.caption, ELEMENT_LIMITS.captionChars);
    const fit = parsePhotoFit(obj.fit);
    const showCaption = obj.showCaption === false ? false : true;
    const frame = oneOf(obj.frame, PHOTO_FRAME_IDS, ELEMENT_DEFAULTS.photo.frame);
    return {
      ...base,
      type: 'photo',
      attachmentId,
      ...(caption ? { caption } : {}),
      ...(showCaption ? {} : { showCaption: false }),
      frame,
      ...(fit ? { fit } : {}),
    };
  },
  note: (obj, base) => {
    const title = clampString(obj.title, ELEMENT_LIMITS.noteTitleChars);
    const text = clampString(obj.text, CHAPTER_LIMITS.noteChars);
    const fontScale = clamp(finiteNumber(obj.fontScale, 1.0), ELEMENT_LIMITS.fontScaleMin, ELEMENT_LIMITS.fontScaleMax);
    const isLegacyUntitled = obj.variant === 'lined-untitled';
    const variant = oneOf(obj.variant, NOTE_DESIGN_IDS, 'lined');
    const spec = resolveNoteDesign(variant);
    const showHeading =
      typeof obj.showHeading === 'boolean'
        ? obj.showHeading
        : isLegacyUntitled
          ? false
          : spec.defaultShowHeading;
    const stickyColor = oneOf(obj.stickyColor, NOTE_PAPER_TINT_IDS, spec.defaultTint);
    const stickyDesign = stickyDesignOf(obj.stickyDesign);
    const fontFamily = oneOf(obj.fontFamily, NOTE_FONT_FAMILY_IDS, ELEMENT_DEFAULTS.note.fontFamily);
    return {
      ...base,
      type: 'note',
      ...(title ? { title } : {}),
      text,
      fontScale,
      variant,
      showHeading,
      stickyColor,
      ...(stickyDesign ? { stickyDesign } : {}),
      fontFamily,
      ...scrollableOf(obj),
    };
  },
  sticker: (obj, base) => {
    const stickerId = oneOf(obj.stickerId, STICKER_IDS, null);
    if (!stickerId) return null;
    const colorVariant = oneOf(obj.colorVariant, STICKER_COLOR_VARIANT_IDS, ELEMENT_DEFAULTS.sticker.colorVariant);
    return { ...base, type: 'sticker', stickerId, colorVariant };
  },
  stats: (obj, base) => {
    const title = clampString(obj.title, ELEMENT_LIMITS.titleChars);
    const style = oneOf(obj.style, STATS_STYLE_IDS, ELEMENT_DEFAULTS.stats.style);
    const distanceUnit = obj.distanceUnit === 'mi' ? 'mi' : ELEMENT_DEFAULTS.stats.distanceUnit;
    const highlightLabel = clampString(obj.highlightLabel, ELEMENT_LIMITS.titleChars);
    return {
      ...base,
      type: 'stats',
      ...(title ? { title } : {}),
      ...(highlightLabel ? { highlightLabel } : {}),
      style,
      distanceUnit,
    };
  },
  quote: (obj, base) => {
    const text = clampString(obj.text, ELEMENT_LIMITS.quoteChars);
    const attribution = clampString(obj.attribution, ELEMENT_LIMITS.quoteAttributionChars);
    const style = oneOf(obj.style, QUOTE_STYLE_IDS, ELEMENT_DEFAULTS.quote.style);
    return {
      ...base,
      type: 'quote',
      text,
      ...(attribution ? { attribution } : {}),
      style,
      ...scrollableOf(obj),
    };
  },
  ticket: (obj, base) => {
    const mode = oneOf(obj.mode, TICKET_MODE_IDS, ELEMENT_DEFAULTS.ticket.mode);
    const texts: Partial<Record<(typeof TICKET_TEXTS)[number][0], string>> = {};
    for (const [key, maxChars, legacyKey] of TICKET_TEXTS) {
      const text = clampString(obj[key] ?? (legacyKey && obj[legacyKey]), maxChars);
      if (text) texts[key] = text;
    }
    const dayId = trimmedOrNull(obj.dayId);
    return { ...base, type: 'ticket', mode, ...(dayId ? { dayId } : {}), ...texts };
  },
  weather: (obj, base) => {
    const condition = oneOf(obj.condition, WEATHER_CONDITION_IDS, ELEMENT_DEFAULTS.weather.condition);
    const tempHighC = temperatureOf(obj.tempHighC);
    const tempLowC = temperatureOf(obj.tempLowC);
    const unit = obj.unit === 'F' ? 'F' : ELEMENT_DEFAULTS.weather.unit;
    const locationLabel = clampString(obj.locationLabel, ELEMENT_LIMITS.shortLabelChars);
    const dateLabel = clampString(obj.dateLabel, ELEMENT_LIMITS.dateLabelChars);
    const caption = clampString(obj.caption, ELEMENT_LIMITS.weatherCaptionChars);
    return {
      ...base,
      type: 'weather',
      condition,
      tempHighC,
      tempLowC,
      unit,
      ...(locationLabel ? { locationLabel } : {}),
      ...(dateLabel ? { dateLabel } : {}),
      ...(caption ? { caption } : {}),
    };
  },
  checklist: (obj, base) => {
    const title = clampString(obj.title, ELEMENT_LIMITS.titleChars);
    const items = checklistItemsOf(obj.items);
    const tint = oneOf(obj.tint, NOTE_PAPER_TINT_IDS, ELEMENT_DEFAULTS.checklist.tint);
    return {
      ...base,
      type: 'checklist',
      ...(title ? { title } : {}),
      items,
      tint,
      ...scrollableOf(obj),
    };
  },
  'location-pin': (obj, base) => {
    const stopId = trimmedOrNull(obj.stopId)?.slice(0, ELEMENT_LIMITS.stopIdChars) ?? null;
    const label = clampString(obj.label, ELEMENT_LIMITS.shortLabelChars);
    const coordinates = clampString(obj.coordinates, ELEMENT_LIMITS.shortLabelChars);
    const elevationLabel = clampString(obj.elevationLabel, ELEMENT_LIMITS.elevationLabelChars);
    const style = oneOf(obj.style, LOCATION_PIN_STYLE_IDS, ELEMENT_DEFAULTS['location-pin'].style);
    return {
      ...base,
      type: 'location-pin',
      ...(stopId ? { stopId } : {}),
      label,
      coordinates,
      ...(elevationLabel ? { elevationLabel } : {}),
      style,
    };
  },
  divider: (obj, base) => {
    const label = clampString(obj.label, ELEMENT_LIMITS.titleChars);
    const style = oneOf(obj.style, DIVIDER_STYLE_IDS, ELEMENT_DEFAULTS.divider.style);
    const inkColor = oneOf(obj.inkColor, ARCHIVAL_INK_IDS, ELEMENT_DEFAULTS.divider.inkColor);
    return {
      ...base,
      type: 'divider',
      ...(label ? { label } : {}),
      style,
      inkColor,
    };
  },
  'photo-strip': (obj, base) => {
    const rawAtts = Array.isArray(obj.attachmentIds) ? obj.attachmentIds : [];
    const attachmentIds = rawAtts
      .filter((a): a is string => typeof a === 'string' && a.trim().length > 0)
      .map((a) => a.trim().slice(0, ELEMENT_LIMITS.attachmentIdChars))
      .slice(0, ELEMENT_LIMITS.photoStripPhotos);
    const caption = clampString(obj.caption, ELEMENT_LIMITS.captionChars);
    const stripStyle = oneOf(obj.stripStyle, PHOTO_STRIP_STYLE_IDS, ELEMENT_DEFAULTS['photo-strip'].stripStyle);
    return {
      ...base,
      type: 'photo-strip',
      attachmentIds,
      ...(caption ? { caption } : {}),
      stripStyle,
    };
  },
};

function normalizeElement(
  raw: unknown,
  seen: SeenElements,
  fallbackZ: number
): JournalElement | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const type = obj.type;
  if (typeof type !== 'string') return null;

  const rawId = idString(obj.id, ELEMENT_LIMITS.idChars);
  const id = rawId && !seen.ids.has(rawId) ? rawId : createClientId();
  seen.ids.add(id);

  const w = clamp(finiteNumber(obj.w, 30), ELEMENT_LIMITS.minSize, ELEMENT_LIMITS.maxWidth);
  const h = clamp(finiteNumber(obj.h, 20), ELEMENT_LIMITS.minSize, ELEMENT_LIMITS.maxHeight);
  const x = clampReachable(finiteNumber(obj.x, 8), w);
  const y = clampReachable(finiteNumber(obj.y, 8), h);
  const rotation = clamp(finiteNumber(obj.rotation, 0), -ELEMENT_LIMITS.maxRotationDeg, ELEMENT_LIMITS.maxRotationDeg);
  const zIndex = Math.round(clamp(finiteNumber(obj.zIndex, fallbackZ), 0, ELEMENT_LIMITS.maxZIndex));
  const locked = obj.locked === true ? true : undefined;

  const slotId =
    typeof obj.slotId === 'string' &&
    obj.slotId.length > 0 &&
    obj.slotId.length <= ELEMENT_LIMITS.idChars
      ? obj.slotId
      : undefined;
  const legacyNote = oneOf(obj.legacyNote, LEGACY_NOTE_MARKS, undefined);

  const base = {
    id,
    x,
    y,
    w,
    h,
    rotation,
    zIndex,
    ...(locked ? { locked } : {}),
    ...(slotId ? { slotId } : {}),
    ...(legacyNote ? { legacyNote } : {}),
  };

  if (!Object.hasOwn(NORMALIZERS, type)) return null;
  return NORMALIZERS[type as JournalElementType](obj, base, seen);
}

export function sanitizeElementList(raw: unknown, max: number, seen: SeenElements = newSeenElements()): JournalElement[] {
  if (!Array.isArray(raw)) return [];
  const elements: JournalElement[] = [];
  for (let i = 0; i < raw.length; i++) {
    if (elements.length >= max) break;
    const norm = normalizeElement(raw[i], seen, i + 1);
    if (norm) elements.push(norm);
  }
  return elements;
}
