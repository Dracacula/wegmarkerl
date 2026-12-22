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
} from '@/components/book/config/elementStyles';
import type { ArchivalInkId, NotePaperTintId } from '@/components/book/config/palettes';
import { CHAPTER_LIMITS, ELEMENT_LIMITS, MIN_VISIBLE_FRACTION } from '../config/stage';
import {
  STICKER_IDS,
  type ChecklistItem,
  type DividerStyle,
  type GalleryLayout,
  type JournalElement,
  type LocationPinStyle,
  type MapStyle,
  type NoteFontFamily,
  type NoteVariant,
  type PhotoFrame,
  type PhotoStripStyle,
  type QuoteStyle,
  type StampInkColor,
  type StampStyle,
  type StatsStyle,
  type StickerColorVariant,
  type StickerId,
  type StickyColor,
  type StopsLayout,
  type TicketMode,
  type WeatherConditionKind,
} from './chapterTypes';
import { createClientId } from './elementDefaults';
import { stickyDesignOf } from './catalog';
import { ELEMENT_DEFAULTS } from '../config/elementStyles';

export function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

/** The server rejects an element with less than MIN_VISIBLE_FRACTION of its size on the page; this is the nearest position it accepts. */
export function clampReachable(pos: number, size: number): number {
  const required = Math.min(size, 100) * MIN_VISIBLE_FRACTION;
  return clamp(pos, required - size, 100 - required);
}

function finiteNumber(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function clampString(v: unknown, maxLen: number): string {
  if (typeof v !== 'string') return '';
  return v.length > maxLen ? v.slice(0, maxLen) : v;
}

const VALID_STICKERS = new Set<string>(STICKER_IDS);
const VALID_STICKER_COLORS = new Set<string>([
  'ink',
  'terracotta',
  'brass',
  'forest',
  'kraft',
]);
const VALID_MAP_STYLES = new Set<string>(MAP_STYLE_OPTIONS.map((o) => o.id));
const VALID_GALLERY_LAYOUTS = new Set<string>(GALLERY_LAYOUT_OPTIONS.map((o) => o.id));
const VALID_PHOTO_FRAMES = new Set<string>(PHOTO_FRAME_OPTIONS.map((o) => o.id));
const VALID_STOPS_LAYOUTS = new Set<string>(STOPS_LAYOUT_OPTIONS.map((o) => o.id));
const VALID_NOTE_VARIANTS = new Set<string>(NOTE_DESIGN_IDS);
const VALID_NOTE_TINTS = new Set<string>(NOTE_PAPER_TINT_IDS);
const VALID_NOTE_FONTS = new Set<string>(NOTE_FONT_FAMILY_IDS);
const VALID_STAMP_STYLES = new Set<string>(STAMP_DESIGN_IDS);
const VALID_INK_COLORS = new Set<string>(ARCHIVAL_INK_IDS);
const VALID_TICKET_MODES = new Set<string>(TICKET_MODE_OPTIONS.map((o) => o.id));
const VALID_WEATHER_CONDITIONS = new Set<string>(
  WEATHER_CONDITION_OPTIONS.map((o) => o.id)
);
const VALID_STATS_STYLES = new Set<string>(STATS_STYLE_OPTIONS.map((o) => o.id));
const VALID_QUOTE_STYLES = new Set<string>(QUOTE_STYLE_OPTIONS.map((o) => o.id));
const VALID_LOCATION_PIN_STYLES = new Set<string>(
  LOCATION_PIN_STYLE_OPTIONS.map((o) => o.id)
);
const VALID_DIVIDER_STYLES = new Set<string>(DIVIDER_STYLE_OPTIONS.map((o) => o.id));
const VALID_PHOTO_STRIP_STYLES = new Set<string>(
  PHOTO_STRIP_STYLE_OPTIONS.map((o) => o.id)
);

const LEGACY_STAMP_KEY = '__LEGACY__';

function resolveStampUniqueKey(countryCode: string | null | undefined): string {
  return countryCode ? countryCode.toUpperCase() : LEGACY_STAMP_KEY;
}

export interface SeenElements {
  ids: Set<string>;
  mapDayKeys: Set<string>;
  stampKeys: Set<string>;
}

export function normalizeElement(
  raw: unknown,
  seen: SeenElements,
  fallbackZ: number
): JournalElement | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const type = obj.type;
  if (typeof type !== 'string') return null;

  const rawId =
    typeof obj.id === 'string' &&
    obj.id.trim().length > 0 &&
    obj.id.length <= ELEMENT_LIMITS.idChars
      ? obj.id.trim()
      : '';
  const id = rawId && !seen.ids.has(rawId) ? rawId : createClientId();
  seen.ids.add(id);

  const w = clamp(finiteNumber(obj.w, 30), ELEMENT_LIMITS.minSize, ELEMENT_LIMITS.maxWidth);
  const h = clamp(finiteNumber(obj.h, 20), ELEMENT_LIMITS.minSize, ELEMENT_LIMITS.maxHeight);
  const x = clampReachable(finiteNumber(obj.x, 8), w);
  const y = clampReachable(finiteNumber(obj.y, 8), h);
  const rotation = clamp(finiteNumber(obj.rotation, 0), -180, 180);
  const zIndex = Math.round(clamp(finiteNumber(obj.zIndex, fallbackZ), 0, 10000));
  const locked = obj.locked === true ? true : undefined;

  const slotId =
    typeof obj.slotId === 'string' &&
    obj.slotId.length > 0 &&
    obj.slotId.length <= ELEMENT_LIMITS.idChars
      ? obj.slotId
      : undefined;
  const legacyNote = obj.legacyNote === true ? true : undefined;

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

  switch (type) {
    case 'map': {
      const dayId =
        typeof obj.dayId === 'string' && obj.dayId.trim().length > 0 ? obj.dayId.trim() : null;
      const mapKey = dayId ?? '';
      if (seen.mapDayKeys.has(mapKey)) return null;
      seen.mapDayKeys.add(mapKey);
      const style: MapStyle =
        typeof obj.style === 'string' && VALID_MAP_STYLES.has(obj.style)
          ? (obj.style as MapStyle)
          : ELEMENT_DEFAULTS.map.style;
      return { ...base, type: 'map', ...(dayId ? { dayId } : {}), style };
    }
    case 'stamp': {
      const cc =
        typeof obj.countryCode === 'string' && /^[A-Za-z]{2}$/.test(obj.countryCode.trim())
          ? obj.countryCode.trim().toUpperCase()
          : null;
      const key = resolveStampUniqueKey(cc);
      if (seen.stampKeys.has(key)) return null;
      seen.stampKeys.add(key);
      const stampStyle: StampStyle | undefined =
        typeof obj.stampStyle === 'string' && VALID_STAMP_STYLES.has(obj.stampStyle)
          ? (obj.stampStyle as StampStyle)
          : undefined;
      const inkColor: StampInkColor | undefined =
        typeof obj.inkColor === 'string' && VALID_INK_COLORS.has(obj.inkColor)
          ? (obj.inkColor as StampInkColor)
          : undefined;
      return {
        ...base,
        type: 'stamp',
        countryCode: cc,
        ...(stampStyle ? { stampStyle } : {}),
        ...(inkColor ? { inkColor } : {}),
      };
    }
    case 'stops': {
      const scope = obj.scope === 'day' ? 'day' : 'all';
      const dayId =
        scope === 'day' && typeof obj.dayId === 'string' && obj.dayId.trim().length > 0
          ? obj.dayId.trim()
          : null;
      const dayNumber =
        scope === 'day' && typeof obj.dayNumber === 'number' && Number.isInteger(obj.dayNumber)
          ? obj.dayNumber
          : null;
      const showConnectingLines = obj.showConnectingLines === false ? false : true;
      const layout: StopsLayout =
        typeof obj.layout === 'string' && VALID_STOPS_LAYOUTS.has(obj.layout)
          ? (obj.layout as StopsLayout)
          : ELEMENT_DEFAULTS.stops.layout;
      return {
        ...base,
        type: 'stops',
        scope,
        dayId,
        dayNumber,
        showConnectingLines,
        layout,
      };
    }
    case 'gallery': {
      const scope = obj.scope === 'day' ? 'day' : 'all';
      const dayId =
        scope === 'day' && typeof obj.dayId === 'string' && obj.dayId.trim().length > 0
          ? obj.dayId.trim()
          : null;
      const dayNumber =
        scope === 'day' && typeof obj.dayNumber === 'number' && Number.isInteger(obj.dayNumber)
          ? obj.dayNumber
          : null;
      const layout: GalleryLayout =
        typeof obj.layout === 'string' && VALID_GALLERY_LAYOUTS.has(obj.layout)
          ? (obj.layout as GalleryLayout)
          : ELEMENT_DEFAULTS.gallery.layout;
      const fits = parsePhotoFits(obj.fits);
      return { ...base, type: 'gallery', scope, dayId, dayNumber, layout, ...(fits ? { fits } : {}) };
    }
    case 'photo': {
      const attachmentId =
        typeof obj.attachmentId === 'string' ? obj.attachmentId.trim() : '';
      if (!attachmentId || attachmentId.length > 80) return null;
      const caption = clampString(obj.caption, ELEMENT_LIMITS.captionChars);
      const fit = parsePhotoFit(obj.fit);
      const showCaption = obj.showCaption === false ? false : true;
      const frame: PhotoFrame =
        typeof obj.frame === 'string' && VALID_PHOTO_FRAMES.has(obj.frame)
          ? (obj.frame as PhotoFrame)
          : ELEMENT_DEFAULTS.photo.frame;
      return {
        ...base,
        type: 'photo',
        attachmentId,
        ...(caption ? { caption } : {}),
        ...(showCaption ? {} : { showCaption: false }),
        frame,
        ...(fit ? { fit } : {}),
      };
    }
    case 'note': {
      const title = clampString(obj.title, ELEMENT_LIMITS.noteTitleChars);
      const text = clampString(obj.text, CHAPTER_LIMITS.noteChars);
      const fontScale = clamp(finiteNumber(obj.fontScale, 1.0), ELEMENT_LIMITS.fontScaleMin, ELEMENT_LIMITS.fontScaleMax);
      const rawVariant = typeof obj.variant === 'string' ? obj.variant : 'lined';
      const isLegacyUntitled = rawVariant === 'lined-untitled';
      const variant: NoteVariant = isLegacyUntitled
        ? 'lined'
        : VALID_NOTE_VARIANTS.has(rawVariant)
          ? (rawVariant as NoteVariant)
          : 'lined';
      const spec = resolveNoteDesign(variant);
      const showHeading =
        typeof obj.showHeading === 'boolean'
          ? obj.showHeading
          : isLegacyUntitled
            ? false
            : spec.defaultShowHeading;
      const stickyColor: StickyColor =
        typeof obj.stickyColor === 'string' && VALID_NOTE_TINTS.has(obj.stickyColor)
          ? (obj.stickyColor as StickyColor)
          : spec.defaultTint;
      const stickyDesign = stickyDesignOf(obj.stickyDesign);
      const fontFamily: NoteFontFamily =
        typeof obj.fontFamily === 'string' && VALID_NOTE_FONTS.has(obj.fontFamily)
          ? (obj.fontFamily as NoteFontFamily)
          : ELEMENT_DEFAULTS.note.fontFamily;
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
      };
    }
    case 'sticker': {
      const stickerId =
        typeof obj.stickerId === 'string' && VALID_STICKERS.has(obj.stickerId)
          ? (obj.stickerId as StickerId)
          : null;
      if (!stickerId) return null;
      const colorVariant: StickerColorVariant =
        typeof obj.colorVariant === 'string' && VALID_STICKER_COLORS.has(obj.colorVariant)
          ? (obj.colorVariant as StickerColorVariant)
          : ELEMENT_DEFAULTS.sticker.colorVariant;
      return { ...base, type: 'sticker', stickerId, colorVariant };
    }
    case 'stats': {
      const title = clampString(obj.title, ELEMENT_LIMITS.titleChars);
      const style: StatsStyle =
        typeof obj.style === 'string' && VALID_STATS_STYLES.has(obj.style)
          ? (obj.style as StatsStyle)
          : ELEMENT_DEFAULTS.stats.style;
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
    }
    case 'quote': {
      const text = clampString(obj.text, ELEMENT_LIMITS.quoteChars);
      const attribution = clampString(obj.attribution, ELEMENT_LIMITS.quoteAttributionChars);
      const style: QuoteStyle =
        typeof obj.style === 'string' && VALID_QUOTE_STYLES.has(obj.style)
          ? (obj.style as QuoteStyle)
          : ELEMENT_DEFAULTS.quote.style;
      return {
        ...base,
        type: 'quote',
        text,
        ...(attribution ? { attribution } : {}),
        style,
      };
    }
    case 'ticket': {
      const mode: TicketMode =
        typeof obj.mode === 'string' && VALID_TICKET_MODES.has(obj.mode)
          ? (obj.mode as TicketMode)
          : ELEMENT_DEFAULTS.ticket.mode;
      const originCode = clampString(obj.originCode ?? obj.fromCode, 12);
      const originLabel = clampString(obj.originLabel ?? obj.fromLabel, ELEMENT_LIMITS.shortLabelChars);
      const destinationCode = clampString(obj.destinationCode ?? obj.toCode, 12);
      const destinationLabel = clampString(
        obj.destinationLabel ?? obj.toLabel,
        ELEMENT_LIMITS.shortLabelChars
      );
      const carrier = clampString(obj.carrier, ELEMENT_LIMITS.shortLabelChars);
      const lineNumber = clampString(obj.lineNumber ?? obj.lineRef, 32);
      const dateLabel = clampString(obj.dateLabel, 40);
      const timeLabel = clampString(obj.timeLabel, 24);
      const bookingRef = clampString(obj.bookingRef, 32);
      return {
        ...base,
        type: 'ticket',
        mode,
        ...(originCode ? { originCode } : {}),
        ...(originLabel ? { originLabel } : {}),
        ...(destinationCode ? { destinationCode } : {}),
        ...(destinationLabel ? { destinationLabel } : {}),
        ...(carrier ? { carrier } : {}),
        ...(lineNumber ? { lineNumber } : {}),
        ...(dateLabel ? { dateLabel } : {}),
        ...(timeLabel ? { timeLabel } : {}),
        ...(bookingRef ? { bookingRef } : {}),
      };
    }
    case 'weather': {
      const condition: WeatherConditionKind =
        typeof obj.condition === 'string' && VALID_WEATHER_CONDITIONS.has(obj.condition)
          ? (obj.condition as WeatherConditionKind)
          : ELEMENT_DEFAULTS.weather.condition;
      const tempHighC =
        typeof obj.tempHighC === 'number' && Number.isFinite(obj.tempHighC)
          ? clamp(obj.tempHighC, -80, 70)
          : null;
      const tempLowC =
        typeof obj.tempLowC === 'number' && Number.isFinite(obj.tempLowC)
          ? clamp(obj.tempLowC, -80, 70)
          : null;
      const unit = obj.unit === 'F' ? 'F' : ELEMENT_DEFAULTS.weather.unit;
      const locationLabel = clampString(obj.locationLabel, ELEMENT_LIMITS.shortLabelChars);
      const dateLabel = clampString(obj.dateLabel, 40);
      const caption = clampString(obj.caption, 80);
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
    }
    case 'checklist': {
      const title = clampString(obj.title, ELEMENT_LIMITS.titleChars);
      const rawItems = Array.isArray(obj.items) ? obj.items : [];
      const items: ChecklistItem[] = [];
      for (const rawItem of rawItems) {
        if (items.length >= ELEMENT_LIMITS.checklistItems) break;
        if (!rawItem || typeof rawItem !== 'object') continue;
        const itemObj = rawItem as Record<string, unknown>;
        const itemId =
          typeof itemObj.id === 'string' && itemObj.id.trim().length > 0
            ? itemObj.id.trim().slice(0, 64)
            : createClientId();
        items.push({
          id: itemId,
          text: clampString(itemObj.text, ELEMENT_LIMITS.checklistItemChars),
          checked: itemObj.checked === true,
        });
      }
      const tint: NotePaperTintId =
        typeof obj.tint === 'string' && VALID_NOTE_TINTS.has(obj.tint)
          ? (obj.tint as NotePaperTintId)
          : ELEMENT_DEFAULTS.checklist.tint;
      return {
        ...base,
        type: 'checklist',
        ...(title ? { title } : {}),
        items,
        tint,
      };
    }
    case 'location-pin': {
      const stopId =
        typeof obj.stopId === 'string' && obj.stopId.trim().length > 0
          ? obj.stopId.trim().slice(0, 80)
          : null;
      const label = clampString(obj.label, ELEMENT_LIMITS.shortLabelChars);
      const coordinates = clampString(obj.coordinates, ELEMENT_LIMITS.shortLabelChars);
      const elevationLabel = clampString(obj.elevationLabel, 32);
      const style: LocationPinStyle =
        typeof obj.style === 'string' && VALID_LOCATION_PIN_STYLES.has(obj.style)
          ? (obj.style as LocationPinStyle)
          : ELEMENT_DEFAULTS['location-pin'].style;
      return {
        ...base,
        type: 'location-pin',
        ...(stopId ? { stopId } : {}),
        label,
        coordinates,
        ...(elevationLabel ? { elevationLabel } : {}),
        style,
      };
    }
    case 'divider': {
      const label = clampString(obj.label, ELEMENT_LIMITS.titleChars);
      const style: DividerStyle =
        typeof obj.style === 'string' && VALID_DIVIDER_STYLES.has(obj.style)
          ? (obj.style as DividerStyle)
          : ELEMENT_DEFAULTS.divider.style;
      const inkColor: ArchivalInkId =
        typeof obj.inkColor === 'string' && VALID_INK_COLORS.has(obj.inkColor)
          ? (obj.inkColor as ArchivalInkId)
          : ELEMENT_DEFAULTS.divider.inkColor;
      return {
        ...base,
        type: 'divider',
        ...(label ? { label } : {}),
        style,
        inkColor,
      };
    }
    case 'photo-strip': {
      const rawAtts = Array.isArray(obj.attachmentIds) ? obj.attachmentIds : [];
      const attachmentIds = rawAtts
        .filter((a): a is string => typeof a === 'string' && a.trim().length > 0)
        .map((a) => a.trim().slice(0, 80))
        .slice(0, 3);
      const caption = clampString(obj.caption, ELEMENT_LIMITS.captionChars);
      const stripStyle: PhotoStripStyle =
        typeof obj.stripStyle === 'string' && VALID_PHOTO_STRIP_STYLES.has(obj.stripStyle)
          ? (obj.stripStyle as PhotoStripStyle)
          : ELEMENT_DEFAULTS['photo-strip'].stripStyle;
      return {
        ...base,
        type: 'photo-strip',
        attachmentIds,
        ...(caption ? { caption } : {}),
        stripStyle,
      };
    }
    default:
      return null;
  }
}

export function sanitizeElementList(raw: unknown, max: number): JournalElement[] {
  if (!Array.isArray(raw)) return [];
  const seen: SeenElements = { ids: new Set(), mapDayKeys: new Set(), stampKeys: new Set() };
  const elements: JournalElement[] = [];
  for (let i = 0; i < raw.length; i++) {
    if (elements.length >= max) break;
    const norm = normalizeElement(raw[i], seen, i + 1);
    if (norm) elements.push(norm);
  }
  return elements;
}

