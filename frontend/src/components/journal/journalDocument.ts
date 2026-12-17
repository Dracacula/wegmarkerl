import {
  ARCHIVAL_INK_IDS,
  NOTE_FONT_FAMILY_IDS,
  NOTE_PAPER_TINT_IDS,
  type ArchivalInkId,
  type NoteFontFamilyId,
  type NotePaperTintId,
} from '@/components/book/config/palettes';
import {
  STAMP_DESIGN_IDS,
  resolveStampDesign,
  type StampDesignId,
} from '@/components/book/config/stampDesigns';
import {
  NOTE_DESIGN_IDS,
  resolveNoteDesign,
  type NoteDesignId,
} from '@/components/book/config/noteDesigns';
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
  type DividerStyleId,
  type GalleryLayoutId,
  type LocationPinStyleId,
  type MapStyleId,
  type PhotoFrameId,
  type PhotoStripStyleId,
  type QuoteStyleId,
  type StatsStyleId,
  type StopsLayoutId,
  type TicketModeId,
  type WeatherConditionId,
} from '@/components/book/config/elementStyles';

export const JOURNAL_SCHEMA_VERSION = 1;
export const PAGE_WIDTH = 480;
export const PAGE_HEIGHT = 640;
export const PAGE_ASPECT = PAGE_WIDTH / PAGE_HEIGHT;
export const MAX_PAGES = 60;
export const MAX_ELEMENTS_PER_PAGE = 40;
export const MAX_NOTE_LENGTH = 2000;
export const MAX_CAPTION_LENGTH = 240;
export const MAX_TITLE_LENGTH = 80;
export const MAX_QUOTE_LENGTH = 360;
export const MAX_SHORT_LABEL_LENGTH = 60;
export const MAX_CHECKLIST_ITEMS = 12;
export const MAX_CHECKLIST_ITEM_LENGTH = 120;
export const MIN_FONT_SCALE = 0.65;
export const MAX_FONT_SCALE = 1.85;
export const BASE_NOTE_FONT_CQW = 2.65;
export const NOTE_LINE_HEIGHT = 1.65;
export const NOTE_BOTTOM_MARGIN_PCT = 94;

export const STICKER_IDS = [
  'washi-tape',
  'torn-tape',
  'striped-tape',
  'dotted-tape',
  'photo-corner',
  'brass-pin',
  'paperclip',
  'compass-rose',
  'postmark',
  'train-ticket',
  'sea-shell',
  'mountain-peaks',
  'pine-tree',
  'sunburst',
  'coffee-cup',
  'vintage-camera',
  'luggage-tag',
  'hand-arrow',
  'flag-pin',
] as const;

export type StickerId = (typeof STICKER_IDS)[number];

export const STICKER_COLOR_VARIANT_IDS = [
  'ink',
  'terracotta',
  'brass',
  'forest',
  'kraft',
] as const;

export type StickerColorVariant = (typeof STICKER_COLOR_VARIANT_IDS)[number];
export type PhotoFrame = PhotoFrameId;
export type PhotoFrameStyle = PhotoFrameId;
export type NoteVariant = NoteDesignId;
export type StickyColor = NotePaperTintId;
export type NoteFontFamily = NoteFontFamilyId;
export type StampStyle = StampDesignId;
export type StampInkColor = ArchivalInkId;
export type MapStyle = MapStyleId;
export type GalleryLayout = GalleryLayoutId;
export type StopsLayout = StopsLayoutId;
export type TicketMode = TicketModeId;
export type WeatherConditionKind = WeatherConditionId;
export type WeatherCondition = WeatherConditionId;
export type StatsStyle = StatsStyleId;
export type QuoteStyle = QuoteStyleId;
export type LocationPinStyle = LocationPinStyleId;
export type DividerStyle = DividerStyleId;
export type PhotoStripStyle = PhotoStripStyleId;

export interface ChecklistItem {
  id: string;
  text: string;
  checked: boolean;
}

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

export interface JournalElementBase {
  id: string;
  type: JournalElement['type'];
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  zIndex: number;
  locked?: boolean;
}

export interface MapElement extends JournalElementBase {
  type: 'map';
  style?: MapStyle;
}

export interface StampElement extends JournalElementBase {
  type: 'stamp';
  countryCode?: string | null;
  stampStyle?: StampStyle;
  inkColor?: StampInkColor;
}

export interface StopsElement extends JournalElementBase {
  type: 'stops';
  scope: 'all' | 'day';
  dayId?: string | null;
  dayNumber?: number | null;
  showConnectingLines?: boolean;
  layout?: StopsLayout;
}

export interface GalleryElement extends JournalElementBase {
  type: 'gallery';
  scope: 'all' | 'day';
  dayId?: string | null;
  dayNumber?: number | null;
  layout?: GalleryLayout;
}

export interface PhotoElement extends JournalElementBase {
  type: 'photo';
  attachmentId: string;
  caption?: string;
  showCaption?: boolean;
  frame?: PhotoFrame;
}

export interface NoteElement extends JournalElementBase {
  type: 'note';
  title?: string;
  text: string;
  fontScale: number;
  variant?: NoteVariant;
  showHeading?: boolean;
  stickyColor?: StickyColor;
  fontFamily?: NoteFontFamily;
}

export interface StickerElement extends JournalElementBase {
  type: 'sticker';
  stickerId: StickerId;
  colorVariant?: StickerColorVariant;
}

export interface StatsElement extends JournalElementBase {
  type: 'stats';
  title?: string;
  style?: StatsStyle;
  distanceUnit?: 'km' | 'mi';
}

export interface QuoteElement extends JournalElementBase {
  type: 'quote';
  text: string;
  attribution?: string;
  style?: QuoteStyle;
}

export interface TicketElement extends JournalElementBase {
  type: 'ticket';
  mode?: TicketMode;
  originCode?: string;
  originLabel?: string;
  destinationCode?: string;
  destinationLabel?: string;
  fromCode?: string;
  fromLabel?: string;
  toCode?: string;
  toLabel?: string;
  carrier?: string;
  lineNumber?: string;
  lineRef?: string;
  dateLabel?: string;
  timeLabel?: string;
  bookingRef?: string;
}

export interface WeatherElement extends JournalElementBase {
  type: 'weather';
  condition?: WeatherConditionKind;
  tempHighC?: number | null;
  tempLowC?: number | null;
  unit?: 'C' | 'F';
  locationLabel?: string;
  dateLabel?: string;
  caption?: string;
}

export interface ChecklistElement extends JournalElementBase {
  type: 'checklist';
  title?: string;
  items: ChecklistItem[];
  tint?: NotePaperTintId;
}

export interface LocationPinElement extends JournalElementBase {
  type: 'location-pin';
  stopId?: string | null;
  label: string;
  coordinates: string;
  elevationLabel?: string;
  style?: LocationPinStyle;
}

export interface DividerElement extends JournalElementBase {
  type: 'divider';
  label?: string;
  style?: DividerStyle;
  inkColor?: ArchivalInkId;
}

export interface PhotoStripElement extends JournalElementBase {
  type: 'photo-strip';
  attachmentIds: string[];
  caption?: string;
  stripStyle?: PhotoStripStyle;
}

export type JournalElement =
  | MapElement
  | StampElement
  | StopsElement
  | GalleryElement
  | PhotoElement
  | NoteElement
  | StickerElement
  | StatsElement
  | QuoteElement
  | TicketElement
  | WeatherElement
  | ChecklistElement
  | LocationPinElement
  | DividerElement
  | PhotoStripElement;

export type JournalElementType = JournalElement['type'];

export interface JournalPageDoc {
  id: string;
  dayId?: string | null;
  dayNumber?: number | null;
  elements: JournalElement[];
}

export interface JournalDocumentV1 {
  version: 1;
  generatedDayKeys: string[];
  pages: JournalPageDoc[];
}

export function createClientId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'el-' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

export function createEmptyJournalDocument(): JournalDocumentV1 {
  return {
    version: 1,
    generatedDayKeys: [],
    pages: [],
  };
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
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

function normalizeElement(
  raw: unknown,
  seenMap: { count: number },
  seenStampKeys: Set<string>,
  fallbackZ: number
): JournalElement | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const type = obj.type;
  if (typeof type !== 'string') return null;

  const id =
    typeof obj.id === 'string' && obj.id.trim().length > 0 && obj.id.length <= 64
      ? obj.id.trim()
      : createClientId();

  const w = clamp(finiteNumber(obj.w, 30), 4, 100);
  const h = clamp(finiteNumber(obj.h, 20), 4, 100);
  const x = clamp(finiteNumber(obj.x, 8), -20, 100);
  const y = clamp(finiteNumber(obj.y, 8), -20, 100);
  const rotation = clamp(finiteNumber(obj.rotation, 0), -180, 180);
  const zIndex = Math.round(clamp(finiteNumber(obj.zIndex, fallbackZ), 0, 10000));
  const locked = obj.locked === true ? true : undefined;

  const base = { id, x, y, w, h, rotation, zIndex, ...(locked ? { locked } : {}) };

  switch (type) {
    case 'map': {
      if (seenMap.count >= 1) return null;
      seenMap.count += 1;
      const style: MapStyle =
        typeof obj.style === 'string' && VALID_MAP_STYLES.has(obj.style)
          ? (obj.style as MapStyle)
          : 'taped';
      return { ...base, type: 'map', style };
    }
    case 'stamp': {
      const cc =
        typeof obj.countryCode === 'string' && /^[A-Za-z]{2}$/.test(obj.countryCode.trim())
          ? obj.countryCode.trim().toUpperCase()
          : null;
      const key = resolveStampUniqueKey(cc);
      if (seenStampKeys.has(key)) return null;
      seenStampKeys.add(key);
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
          : 'list';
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
          : 'grid';
      return { ...base, type: 'gallery', scope, dayId, dayNumber, layout };
    }
    case 'photo': {
      const attachmentId =
        typeof obj.attachmentId === 'string' ? obj.attachmentId.trim() : '';
      if (!attachmentId || attachmentId.length > 80) return null;
      const caption = clampString(obj.caption, MAX_CAPTION_LENGTH);
      const showCaption = obj.showCaption === false ? false : true;
      const frame: PhotoFrame =
        typeof obj.frame === 'string' && VALID_PHOTO_FRAMES.has(obj.frame)
          ? (obj.frame as PhotoFrame)
          : 'polaroid';
      return {
        ...base,
        type: 'photo',
        attachmentId,
        ...(caption ? { caption } : {}),
        ...(showCaption ? {} : { showCaption: false }),
        frame,
      };
    }
    case 'note': {
      const title = clampString(obj.title, MAX_TITLE_LENGTH);
      const text = clampString(obj.text, MAX_NOTE_LENGTH);
      const fontScale = clamp(finiteNumber(obj.fontScale, 1.0), MIN_FONT_SCALE, MAX_FONT_SCALE);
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
      const fontFamily: NoteFontFamily =
        typeof obj.fontFamily === 'string' && VALID_NOTE_FONTS.has(obj.fontFamily)
          ? (obj.fontFamily as NoteFontFamily)
          : 'serif';
      return {
        ...base,
        type: 'note',
        ...(title ? { title } : {}),
        text,
        fontScale,
        variant,
        showHeading,
        stickyColor,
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
          : 'ink';
      return { ...base, type: 'sticker', stickerId, colorVariant };
    }
    case 'stats': {
      const title = clampString(obj.title, MAX_TITLE_LENGTH);
      const style: StatsStyle =
        typeof obj.style === 'string' && VALID_STATS_STYLES.has(obj.style)
          ? (obj.style as StatsStyle)
          : 'ledger';
      const distanceUnit = obj.distanceUnit === 'mi' ? 'mi' : 'km';
      return {
        ...base,
        type: 'stats',
        ...(title ? { title } : {}),
        style,
        distanceUnit,
      };
    }
    case 'quote': {
      const text = clampString(obj.text, MAX_QUOTE_LENGTH);
      const attribution = clampString(obj.attribution, MAX_TITLE_LENGTH);
      const style: QuoteStyle =
        typeof obj.style === 'string' && VALID_QUOTE_STYLES.has(obj.style)
          ? (obj.style as QuoteStyle)
          : 'serif';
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
          : 'train';
      const originCode = clampString(obj.originCode ?? obj.fromCode, 12);
      const originLabel = clampString(obj.originLabel ?? obj.fromLabel, MAX_SHORT_LABEL_LENGTH);
      const destinationCode = clampString(obj.destinationCode ?? obj.toCode, 12);
      const destinationLabel = clampString(
        obj.destinationLabel ?? obj.toLabel,
        MAX_SHORT_LABEL_LENGTH
      );
      const carrier = clampString(obj.carrier, MAX_SHORT_LABEL_LENGTH);
      const lineNumber = clampString(obj.lineNumber ?? obj.lineRef, 32);
      const dateLabel = clampString(obj.dateLabel, 32);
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
          : 'partly-cloudy';
      const tempHighC =
        typeof obj.tempHighC === 'number' && Number.isFinite(obj.tempHighC)
          ? clamp(Math.round(obj.tempHighC), -80, 70)
          : null;
      const tempLowC =
        typeof obj.tempLowC === 'number' && Number.isFinite(obj.tempLowC)
          ? clamp(Math.round(obj.tempLowC), -80, 70)
          : null;
      const unit = obj.unit === 'F' ? 'F' : 'C';
      const locationLabel = clampString(obj.locationLabel, MAX_SHORT_LABEL_LENGTH);
      const dateLabel = clampString(obj.dateLabel, 32);
      const caption = clampString(obj.caption, MAX_CAPTION_LENGTH);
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
      const title = clampString(obj.title, MAX_TITLE_LENGTH);
      const rawItems = Array.isArray(obj.items) ? obj.items : [];
      const items: ChecklistItem[] = [];
      for (const rawItem of rawItems) {
        if (items.length >= MAX_CHECKLIST_ITEMS) break;
        if (!rawItem || typeof rawItem !== 'object') continue;
        const itemObj = rawItem as Record<string, unknown>;
        const itemId =
          typeof itemObj.id === 'string' && itemObj.id.trim().length > 0
            ? itemObj.id.trim().slice(0, 64)
            : createClientId();
        items.push({
          id: itemId,
          text: clampString(itemObj.text, MAX_CHECKLIST_ITEM_LENGTH),
          checked: itemObj.checked === true,
        });
      }
      const tint: NotePaperTintId =
        typeof obj.tint === 'string' && VALID_NOTE_TINTS.has(obj.tint)
          ? (obj.tint as NotePaperTintId)
          : 'cream';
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
      const label = clampString(obj.label, MAX_SHORT_LABEL_LENGTH);
      const coordinates = clampString(obj.coordinates, MAX_SHORT_LABEL_LENGTH);
      const elevationLabel = clampString(obj.elevationLabel, 32);
      const style: LocationPinStyle =
        typeof obj.style === 'string' && VALID_LOCATION_PIN_STYLES.has(obj.style)
          ? (obj.style as LocationPinStyle)
          : 'badge';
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
      const label = clampString(obj.label, MAX_TITLE_LENGTH);
      const style: DividerStyle =
        typeof obj.style === 'string' && VALID_DIVIDER_STYLES.has(obj.style)
          ? (obj.style as DividerStyle)
          : 'ribbon';
      const inkColor: ArchivalInkId =
        typeof obj.inkColor === 'string' && VALID_INK_COLORS.has(obj.inkColor)
          ? (obj.inkColor as ArchivalInkId)
          : 'terracotta';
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
      const caption = clampString(obj.caption, MAX_CAPTION_LENGTH);
      const stripStyle: PhotoStripStyle =
        typeof obj.stripStyle === 'string' && VALID_PHOTO_STRIP_STYLES.has(obj.stripStyle)
          ? (obj.stripStyle as PhotoStripStyle)
          : 'classic';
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

export function parseJournalDocument(json: string | null | undefined): JournalDocumentV1 {
  if (!json || typeof json !== 'string') return createEmptyJournalDocument();
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return createEmptyJournalDocument();
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return createEmptyJournalDocument();
  }
  const obj = parsed as Record<string, unknown>;

  const generatedDayKeys: string[] = [];
  if (Array.isArray(obj.generatedDayKeys)) {
    const seen = new Set<string>();
    for (const k of obj.generatedDayKeys) {
      if (typeof k === 'string' && k.trim().length > 0 && k.length <= 64 && !seen.has(k)) {
        seen.add(k);
        generatedDayKeys.push(k);
      }
    }
  }

  const seenMap = { count: 0 };
  const seenStampKeys = new Set<string>();
  const pages: JournalPageDoc[] = [];

  if (Array.isArray(obj.pages)) {
    for (const rawPage of obj.pages) {
      if (pages.length >= MAX_PAGES) break;
      if (!rawPage || typeof rawPage !== 'object') continue;
      const pObj = rawPage as Record<string, unknown>;
      const pageId =
        typeof pObj.id === 'string' && pObj.id.trim().length > 0 && pObj.id.length <= 64
          ? pObj.id.trim()
          : createClientId();
      const dayId =
        typeof pObj.dayId === 'string' && pObj.dayId.trim().length > 0
          ? pObj.dayId.trim()
          : null;
      const dayNumber =
        typeof pObj.dayNumber === 'number' && Number.isInteger(pObj.dayNumber)
          ? pObj.dayNumber
          : null;

      const elements: JournalElement[] = [];
      if (Array.isArray(pObj.elements)) {
        for (let i = 0; i < pObj.elements.length; i++) {
          if (elements.length >= MAX_ELEMENTS_PER_PAGE) break;
          const norm = normalizeElement(pObj.elements[i], seenMap, seenStampKeys, i + 1);
          if (norm) elements.push(norm);
        }
      }

      pages.push({
        id: pageId,
        ...(dayId !== null ? { dayId } : {}),
        ...(dayNumber !== null ? { dayNumber } : {}),
        elements,
      });
    }
  }

  return {
    version: 1,
    generatedDayKeys,
    pages,
  };
}

export function serializeJournalDocument(doc: JournalDocumentV1): string {
  const normalized = parseJournalDocument(JSON.stringify(doc));
  return JSON.stringify(normalized);
}

export function countElementsByType(
  doc: JournalDocumentV1,
  type: JournalElementType
): number {
  let count = 0;
  for (const page of doc.pages) {
    for (const el of page.elements) {
      if (el.type === type) count += 1;
    }
  }
  return count;
}

export function getPlacedStampCountryCodes(doc: JournalDocumentV1): Set<string> {
  const placed = new Set<string>();
  for (const page of doc.pages) {
    for (const el of page.elements) {
      if (el.type === 'stamp' && el.countryCode) {
        placed.add(el.countryCode.toUpperCase());
      }
    }
  }
  return placed;
}

export function isStampCountryPlaced(
  doc: JournalDocumentV1,
  countryCode: string | null | undefined
): boolean {
  if (!countryCode) {
    for (const page of doc.pages) {
      for (const el of page.elements) {
        if (el.type === 'stamp' && !el.countryCode) return true;
      }
    }
    return false;
  }
  return getPlacedStampCountryCodes(doc).has(countryCode.toUpperCase());
}

export function duplicateElement(
  el: JournalElement,
  page: JournalPageDoc
): JournalElement | null {
  if (el.type === 'map' || el.type === 'stamp') return null;
  if (page.elements.length >= MAX_ELEMENTS_PER_PAGE) return null;
  const nextX = clamp(el.x + 3, 2, Math.max(2, 98 - el.w));
  const nextY = clamp(el.y + 3, 2, Math.max(2, 98 - el.h));
  const copy = {
    ...el,
    id: createClientId(),
    x: Math.round(nextX * 10) / 10,
    y: Math.round(nextY * 10) / 10,
    zIndex: getMaxZIndex(page) + 1,
    locked: false,
  };
  if (copy.type === 'checklist') {
    return {
      ...copy,
      items: copy.items.map((item) => ({ ...item, id: createClientId() })),
    };
  }
  return copy;
}

export function getMaxZIndex(page: JournalPageDoc): number {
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

function rectsOverlap(a: RectBox, b: RectBox, pad = 2): boolean {
  return (
    a.x < b.x + b.w + pad &&
    a.x + a.w + pad > b.x &&
    a.y < b.y + b.h + pad &&
    a.y + a.h + pad > b.y
  );
}

export function findOpenSlotOnPage(
  page: JournalPageDoc,
  w: number,
  h: number,
  options?: { preferredX?: number; preferredY?: number }
): { x: number; y: number } {
  const marginX = 6;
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

  const cascade = existing.length % 7;
  const x = clamp(marginX + cascade * 5, marginX, maxX);
  const y = clamp(marginTop + cascade * 6, marginTop, maxY);
  return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
}

export function createDefaultElement<T extends JournalElementType>(
  type: T,
  page: JournalPageDoc,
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
        style: 'taped',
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
        inkColor: 'terracotta',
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
        layout: 'list',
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
        layout: 'grid',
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
        frame: 'polaroid',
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
        fontFamily: ov.fontFamily ?? 'serif',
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
        Math.round(((wPct * PAGE_WIDTH) / (aspect * PAGE_HEIGHT)) * 10) / 10,
        5,
        24
      );
      created = {
        ...baseDefaults(wPct, hPct, 66, 12),
        type: 'sticker',
        stickerId,
        colorVariant: 'ink',
        ...overrides,
      };
      break;
    }
    case 'stats':
      created = {
        ...baseDefaults(84, 22, 8, 62),
        type: 'stats',
        style: 'ledger',
        distanceUnit: 'km',
        ...overrides,
      };
      break;
    case 'quote':
      created = {
        ...baseDefaults(78, 19, 11, 56),
        type: 'quote',
        text: '',
        attribution: '',
        style: 'serif',
        ...overrides,
      };
      break;
    case 'ticket':
      created = {
        ...baseDefaults(84, 21, 8, 60),
        type: 'ticket',
        mode: 'train',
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
        condition: 'sunny',
        tempHighC: 22,
        tempLowC: 14,
        unit: 'C',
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
        tint: 'cream',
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
        style: 'badge',
        ...overrides,
      };
      break;
    case 'divider':
      created = {
        ...baseDefaults(84, 9, 8, 38),
        type: 'divider',
        label: '',
        style: 'ribbon',
        inkColor: 'terracotta',
        ...overrides,
      };
      break;
    case 'photo-strip':
      created = {
        ...baseDefaults(24, 46, 68, 14),
        type: 'photo-strip',
        attachmentIds: [],
        caption: '',
        stripStyle: 'classic',
        ...overrides,
      };
      break;
  }

  return created as Extract<JournalElement, { type: T }>;
}

export interface JournalScopeDay {
  id: string;
  dayNumber: number;
  kind?: string;
  date?: string | null;
}

export interface JournalScopeStop {
  stopId?: string;
  dayId?: string | null;
  dayNumber?: number | null;
  title: string;
  countryCode?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}

export interface JournalScopeImage {
  id: string;
  label?: string | null;
  ownerType?: string;
  ownerId?: string;
  dayId?: string | null;
}

function getEffectiveDayIds(
  days: readonly JournalScopeDay[],
  targetDayId: string | null | undefined,
  targetDayNumber?: number | null
): Set<string> {
  const result = new Set<string>();
  const resolved =
    (targetDayId ? days.find((d) => d.id === targetDayId) : undefined) ??
    (targetDayNumber != null
      ? days.find((d) => d.dayNumber === targetDayNumber)
      : undefined);

  if (!resolved) {
    if (targetDayId) result.add(targetDayId);
    return result;
  }

  result.add(resolved.id);

  const regularDays = days.filter((d) => (d.kind ?? 'Day') === 'Day');
  if (regularDays.length > 0 && (resolved.kind ?? 'Day') === 'Day') {
    const firstRegular = regularDays[0];
    const lastRegular = regularDays[regularDays.length - 1];
    if (resolved.id === firstRegular.id) {
      for (const d of days) {
        if (d.kind === 'Outbound') result.add(d.id);
      }
    }
    if (resolved.id === lastRegular.id) {
      for (const d of days) {
        if (d.kind === 'Return') result.add(d.id);
      }
    }
  }

  return result;
}

export function resolveStopsForScope<T extends JournalScopeStop>(
  stops: readonly T[],
  days: readonly JournalScopeDay[],
  scope: 'all' | 'day',
  dayId: string | null | undefined,
  dayNumber?: number | null
): T[] {
  if (scope === 'all') return [...stops];
  const targetDayIds = getEffectiveDayIds(days, dayId, dayNumber);
  if (targetDayIds.size === 0 && dayNumber == null) return [];

  return stops.filter((s) => {
    if (s.dayId && targetDayIds.has(s.dayId)) return true;
    if (!s.dayId && dayNumber != null && s.dayNumber === dayNumber) return true;
    return false;
  });
}

export function resolveImagesForScope<T extends JournalScopeImage>(
  images: readonly T[],
  days: readonly JournalScopeDay[],
  scope: 'all' | 'day',
  dayId: string | null | undefined,
  dayNumber?: number | null
): T[] {
  if (scope === 'all') return [...images];
  const targetDayIds = getEffectiveDayIds(days, dayId, dayNumber);
  if (targetDayIds.size === 0) return [];

  return images.filter((img) => {
    if (img.dayId && targetDayIds.has(img.dayId)) return true;
    if (img.ownerType === 'Day' && img.ownerId && targetDayIds.has(img.ownerId)) {
      return true;
    }
    return false;
  });
}
