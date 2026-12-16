export const PAGE_WIDTH = 492;
export const PAGE_HEIGHT = 664;
export const MAX_PAGES = 60;
export const MAX_ELEMENTS_PER_PAGE = 40;
export const MAX_NOTE_LENGTH = 4000;
export const MIN_FONT_SCALE = 0.65;
export const MAX_FONT_SCALE = 1.85;
export const BASE_NOTE_FONT_CQW = 2.75;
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

export const NOTE_VARIANTS = [
  'lined',
  'lined-untitled',
  'unlined',
  'sticky',
] as const;

export type NoteVariant = (typeof NOTE_VARIANTS)[number];

export const STICKY_COLORS = ['yellow', 'sage', 'rose', 'sky'] as const;

export type StickyColor = (typeof STICKY_COLORS)[number];

export const STICKER_COLOR_VARIANT_IDS = [
  'ink',
  'terracotta',
  'brass',
  'forest',
  'kraft',
] as const;

export type StickerColorVariant = (typeof STICKER_COLOR_VARIANT_IDS)[number];

export const PHOTO_FRAME_STYLES = ['polaroid', 'taped', 'clean'] as const;

export type PhotoFrameStyle = (typeof PHOTO_FRAME_STYLES)[number];

export type MapFrameStyle = 'taped' | 'clean';

export type JournalElementType =
  | 'map'
  | 'stamp'
  | 'stops'
  | 'gallery'
  | 'photo'
  | 'note'
  | 'sticker';

export interface JournalDocumentV1 {
  version: 1;
  /** Day keys already auto-filled once: 'intro' plus TripDay IDs (or 'day-1', 'day-2' fallback). */
  generatedDayKeys: string[];
  pages: JournalPageDoc[];
}

export interface JournalPageDoc {
  id: string;
  /** Optional hint for Quick Add ("today's page"); user can still place anything anywhere. */
  dayId?: string | null;
  dayNumber?: number | null;
  elements: JournalElement[];
}

export interface JournalElementBase {
  id: string;
  type: JournalElementType;
  /** Normalized percentages of the 492x664 single-page canvas (0..100). */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Degrees (-180..180). */
  rotation: number;
  /** Stacking order (higher renders on top). */
  zIndex: number;
  /** When true, element cannot be dragged, resized, rotated, or deleted until unlocked. */
  locked?: boolean;
}

export interface MapElement extends JournalElementBase {
  type: 'map';
  style?: MapFrameStyle;
}

export interface StampElement extends JournalElementBase {
  type: 'stamp';
  /** Optional specific country code; omitted = all trip country stamps stacked neatly. */
  countryCode?: string | null;
}

export interface StopsElement extends JournalElementBase {
  type: 'stops';
  scope: 'all' | 'day';
  dayId?: string | null;
  dayNumber?: number | null;
  /** Render vertical connecting route line between stops (default true). */
  showConnectingLines?: boolean;
}

export interface GalleryElement extends JournalElementBase {
  type: 'gallery';
  scope: 'all' | 'day';
  dayId?: string | null;
  dayNumber?: number | null;
}

export interface PhotoElement extends JournalElementBase {
  type: 'photo';
  attachmentId: string;
  caption?: string;
  /** Show inline-editable caption underneath the image (default true). */
  showCaption?: boolean;
  frame: PhotoFrameStyle;
}

export interface NoteElement extends JournalElementBase {
  type: 'note';
  title?: string;
  text: string;
  /** Proportional typography scale clamped to [0.65, 1.85]. */
  fontScale: number;
  /** Visual note paper style (default 'lined'). */
  variant?: NoteVariant;
  /** Sticky note paper tint when variant === 'sticky' (default 'yellow'). */
  stickyColor?: StickyColor;
}

export interface StickerElement extends JournalElementBase {
  type: 'sticker';
  stickerId: StickerId;
  colorVariant?: StickerColorVariant;
}

export type JournalElement =
  | MapElement
  | StampElement
  | StopsElement
  | GalleryElement
  | PhotoElement
  | NoteElement
  | StickerElement;

export type JournalDayKind = 'Outbound' | 'Day' | 'Transit' | 'Return';

export interface JournalScopeDay {
  id: string;
  dayNumber: number;
  kind: JournalDayKind;
  date?: string | null;
}

export interface JournalScopeStop {
  stopId?: string | null;
  dayId?: string | null;
  dayNumber?: number | null;
  title: string;
  countryCode?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  categoryName?: string | null;
  startTime?: string | null;
  endTime?: string | null;
}

export interface JournalScopeImage {
  id: string;
  label: string;
  ownerType?: 'Trip' | 'Day' | 'Stop' | 'Leg' | null;
  ownerId?: string | null;
  dayId?: string | null;
  createdAt?: string | null;
}

export interface OpenSlotOptions {
  marginX?: number;
  marginY?: number;
  bottomMargin?: number;
  padding?: number;
  preferredX?: number;
  preferredY?: number;
}

export interface CreateDefaultElementOptions {
  id?: string;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  rotation?: number;
  style?: MapFrameStyle;
  countryCode?: string | null;
  scope?: 'all' | 'day';
  dayId?: string | null;
  dayNumber?: number | null;
  attachmentId?: string;
  caption?: string;
  showCaption?: boolean;
  frame?: PhotoFrameStyle;
  showConnectingLines?: boolean;
  title?: string;
  text?: string;
  fontScale?: number;
  variant?: NoteVariant;
  stickyColor?: StickyColor;
  stickerId?: StickerId;
  colorVariant?: StickerColorVariant;
  locked?: boolean;
}

/** Natural width/height pixel aspect ratio for each bespoke SVG sticker. */
export const STICKER_DEFAULT_ASPECTS: Record<StickerId, number> = {
  'washi-tape': 3.0,
  'torn-tape': 2.6,
  'striped-tape': 3.0,
  'dotted-tape': 3.0,
  'photo-corner': 1.0,
  'brass-pin': 1.0,
  paperclip: 0.55,
  'compass-rose': 1.0,
  postmark: 1.7,
  'train-ticket': 1.8,
  'sea-shell': 1.1,
  'mountain-peaks': 1.5,
  'pine-tree': 0.78,
  sunburst: 1.0,
  'coffee-cup': 1.1,
  'vintage-camera': 1.35,
  'luggage-tag': 1.65,
  'hand-arrow': 1.8,
  'flag-pin': 0.85,
};

export const STICKER_DEFAULT_COLORS: Record<StickerId, StickerColorVariant> = {
  'washi-tape': 'kraft',
  'torn-tape': 'kraft',
  'striped-tape': 'forest',
  'dotted-tape': 'kraft',
  'photo-corner': 'kraft',
  'brass-pin': 'brass',
  paperclip: 'ink',
  'compass-rose': 'forest',
  postmark: 'forest',
  'train-ticket': 'terracotta',
  'sea-shell': 'terracotta',
  'mountain-peaks': 'forest',
  'pine-tree': 'forest',
  sunburst: 'brass',
  'coffee-cup': 'ink',
  'vintage-camera': 'forest',
  'luggage-tag': 'brass',
  'hand-arrow': 'terracotta',
  'flag-pin': 'forest',
};

const STICKER_ID_SET = new Set<string>(STICKER_IDS);
const STICKER_COLOR_SET = new Set<string>(STICKER_COLOR_VARIANT_IDS);
const PHOTO_FRAME_SET = new Set<string>(PHOTO_FRAME_STYLES);
const NOTE_VARIANT_SET = new Set<string>(NOTE_VARIANTS);
const STICKY_COLOR_SET = new Set<string>(STICKY_COLORS);

let fallbackIdCounter = 0;

export function createClientId(prefix = 'el'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  fallbackIdCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${fallbackIdCounter.toString(36)}`;
}

export function isStickerId(value: unknown): value is StickerId {
  return typeof value === 'string' && STICKER_ID_SET.has(value);
}

export function isStickerColorVariant(value: unknown): value is StickerColorVariant {
  return typeof value === 'string' && STICKER_COLOR_SET.has(value);
}

export function isPhotoFrameStyle(value: unknown): value is PhotoFrameStyle {
  return typeof value === 'string' && PHOTO_FRAME_SET.has(value);
}

export function isNoteVariant(value: unknown): value is NoteVariant {
  return typeof value === 'string' && NOTE_VARIANT_SET.has(value);
}

export function isStickyColor(value: unknown): value is StickyColor {
  return typeof value === 'string' && STICKY_COLOR_SET.has(value);
}

export function createEmptyJournalDocument(): JournalDocumentV1 {
  return {
    version: 1,
    generatedDayKeys: [],
    pages: [],
  };
}

function round2(n: number): number {
  const rounded = Math.round(n * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function wrapRotation(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  let wrapped = ((((deg + 180) % 360) + 360) % 360) - 180;
  if (wrapped === -180 && deg > 0) {
    wrapped = 180;
  }
  return Object.is(wrapped, -0) ? 0 : wrapped;
}

function asFiniteNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function asOptionalString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function asNullableString(value: unknown): string | null | undefined {
  if (value === null) return null;
  return typeof value === 'string' ? value : undefined;
}

function asNullableNumber(value: unknown): number | null | undefined {
  if (value === null) return null;
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function normalizeElement(
  raw: unknown,
  fallbackIndex: number,
  singletonCounts: { map: number; stamp: number }
): JournalElement | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const type = obj.type;
  if (typeof type !== 'string') return null;

  const id =
    typeof obj.id === 'string' && obj.id.trim().length > 0
      ? obj.id
      : createClientId(type);

  const w = clampNumber(asFiniteNumber(obj.w, 30), 4, 196);
  const h = clampNumber(asFiniteNumber(obj.h, 20), 4, 110);
  const minX = -(w * 0.88);
  const maxX = 100 - Math.min(w, 100) * 0.12;
  const minY = -(h * 0.88);
  const maxY = 100 - Math.min(h, 100) * 0.12;

  const base: Omit<JournalElementBase, 'type'> = {
    id,
    x: round2(clampNumber(asFiniteNumber(obj.x, 8), minX, maxX)),
    y: round2(clampNumber(asFiniteNumber(obj.y, 10), minY, maxY)),
    w: round2(w),
    h: round2(h),
    rotation: round2(wrapRotation(asFiniteNumber(obj.rotation, 0))),
    zIndex: Math.max(1, Math.round(asFiniteNumber(obj.zIndex, fallbackIndex + 1))),
    ...(obj.locked === true ? { locked: true } : {}),
  };

  switch (type) {
    case 'map': {
      if (singletonCounts.map >= 1) return null;
      singletonCounts.map += 1;
      const style: MapFrameStyle = obj.style === 'clean' ? 'clean' : 'taped';
      return { ...base, type: 'map', style };
    }
    case 'stamp': {
      if (singletonCounts.stamp >= 1) return null;
      singletonCounts.stamp += 1;
      const countryCode = asNullableString(obj.countryCode);
      const element: StampElement = { ...base, type: 'stamp' };
      if (countryCode !== undefined) {
        element.countryCode = countryCode;
      }
      return element;
    }
    case 'stops': {
      const scope: 'all' | 'day' = obj.scope === 'day' ? 'day' : 'all';
      const element: StopsElement = { ...base, type: 'stops', scope };
      const dayId = asNullableString(obj.dayId);
      const dayNumber = asNullableNumber(obj.dayNumber);
      if (dayId !== undefined) element.dayId = dayId;
      if (dayNumber !== undefined) element.dayNumber = dayNumber;
      if (typeof obj.showConnectingLines === 'boolean') {
        element.showConnectingLines = obj.showConnectingLines;
      }
      return element;
    }
    case 'gallery': {
      const scope: 'all' | 'day' = obj.scope === 'day' ? 'day' : 'all';
      const element: GalleryElement = { ...base, type: 'gallery', scope };
      const dayId = asNullableString(obj.dayId);
      const dayNumber = asNullableNumber(obj.dayNumber);
      if (dayId !== undefined) element.dayId = dayId;
      if (dayNumber !== undefined) element.dayNumber = dayNumber;
      return element;
    }
    case 'photo': {
      const attachmentId =
        typeof obj.attachmentId === 'string' ? obj.attachmentId.trim() : '';
      if (!attachmentId) return null;
      const frame: PhotoFrameStyle = isPhotoFrameStyle(obj.frame)
        ? obj.frame
        : 'polaroid';
      const caption = asOptionalString(obj.caption);
      const element: PhotoElement = {
        ...base,
        type: 'photo',
        attachmentId,
        frame,
      };
      if (caption !== undefined) element.caption = caption;
      if (typeof obj.showCaption === 'boolean') {
        element.showCaption = obj.showCaption;
      }
      return element;
    }
    case 'note': {
      const rawText = typeof obj.text === 'string' ? obj.text : '';
      const text =
        rawText.length > MAX_NOTE_LENGTH
          ? rawText.slice(0, MAX_NOTE_LENGTH)
          : rawText;
      const fontScale = round2(
        clampNumber(
          asFiniteNumber(obj.fontScale, 1.0),
          MIN_FONT_SCALE,
          MAX_FONT_SCALE
        )
      );
      const title = asOptionalString(obj.title);
      const element: NoteElement = {
        ...base,
        type: 'note',
        text,
        fontScale,
      };
      if (title !== undefined) element.title = title;
      if (isNoteVariant(obj.variant)) element.variant = obj.variant;
      if (isStickyColor(obj.stickyColor)) element.stickyColor = obj.stickyColor;
      return element;
    }
    case 'sticker': {
      if (!isStickerId(obj.stickerId)) return null;
      const element: StickerElement = {
        ...base,
        type: 'sticker',
        stickerId: obj.stickerId,
      };
      if (isStickerColorVariant(obj.colorVariant)) {
        element.colorVariant = obj.colorVariant;
      }
      return element;
    }
    default:
      return null;
  }
}

/**
 * Safely parses and normalizes a serialized JournalDocumentV1 JSON string.
 * Always returns a structurally valid v1 document, dropping corrupted entries
 * and enforcing document-level caps (max pages, max elements per page, 1/1 map & stamp).
 */
export function parseJournalDocument(
  json: string | null | undefined
): JournalDocumentV1 {
  if (!json || typeof json !== 'string' || json.trim().length === 0) {
    return createEmptyJournalDocument();
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return createEmptyJournalDocument();
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return createEmptyJournalDocument();
  }

  const raw = parsed as Record<string, unknown>;

  const generatedDayKeys: string[] = [];
  if (Array.isArray(raw.generatedDayKeys)) {
    const seen = new Set<string>();
    for (const key of raw.generatedDayKeys) {
      if (typeof key === 'string' && key.trim().length > 0 && !seen.has(key)) {
        seen.add(key);
        generatedDayKeys.push(key);
      }
    }
  }

  const singletonCounts = { map: 0, stamp: 0 };
  const pages: JournalPageDoc[] = [];

  if (Array.isArray(raw.pages)) {
    for (const rawPage of raw.pages) {
      if (pages.length >= MAX_PAGES) break;
      if (!rawPage || typeof rawPage !== 'object' || Array.isArray(rawPage)) {
        continue;
      }
      const pageObj = rawPage as Record<string, unknown>;
      const pageId =
        typeof pageObj.id === 'string' && pageObj.id.trim().length > 0
          ? pageObj.id
          : createClientId('page');

      const elements: JournalElement[] = [];
      if (Array.isArray(pageObj.elements)) {
        for (const rawEl of pageObj.elements) {
          if (elements.length >= MAX_ELEMENTS_PER_PAGE) break;
          const normalized = normalizeElement(
            rawEl,
            elements.length,
            singletonCounts
          );
          if (normalized) {
            elements.push(normalized);
          }
        }
      }

      const page: JournalPageDoc = { id: pageId, elements };
      const dayId = asNullableString(pageObj.dayId);
      const dayNumber = asNullableNumber(pageObj.dayNumber);
      if (dayId !== undefined) page.dayId = dayId;
      if (dayNumber !== undefined) page.dayNumber = dayNumber;
      pages.push(page);
    }
  }

  return {
    version: 1,
    generatedDayKeys,
    pages,
  };
}

function cleanElementForSerialization(el: JournalElement): JournalElement {
  const base = {
    x: round2(el.x),
    y: round2(el.y),
    w: round2(el.w),
    h: round2(el.h),
    rotation: round2(wrapRotation(el.rotation)),
    zIndex: Math.max(1, Math.round(el.zIndex)),
  };

  if (el.type === 'note') {
    return {
      ...el,
      ...base,
      fontScale: round2(
        clampNumber(el.fontScale, MIN_FONT_SCALE, MAX_FONT_SCALE)
      ),
      text:
        el.text.length > MAX_NOTE_LENGTH
          ? el.text.slice(0, MAX_NOTE_LENGTH)
          : el.text,
    };
  }

  return {
    ...el,
    ...base,
  };
}

/**
 * Serializes a JournalDocumentV1 to compact JSON with normalized precision.
 */
export function serializeJournalDocument(doc: JournalDocumentV1): string {
  const normalized: JournalDocumentV1 = {
    version: 1,
    generatedDayKeys: Array.from(new Set(doc.generatedDayKeys)),
    pages: doc.pages.slice(0, MAX_PAGES).map((page) => ({
      ...page,
      elements: page.elements
        .slice(0, MAX_ELEMENTS_PER_PAGE)
        .map(cleanElementForSerialization),
    })),
  };
  return JSON.stringify(normalized);
}

/**
 * Counts elements of a given type across all pages in the chapter document
 * (used for 1/1 Map & Stamp toolbox limits).
 */
export function countElementsByType(
  doc: JournalDocumentV1,
  type: JournalElement['type']
): number {
  let count = 0;
  for (const page of doc.pages) {
    for (const el of page.elements) {
      if (el.type === type) {
        count += 1;
      }
    }
  }
  return count;
}

function rectsOverlap(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
  padding: number
): boolean {
  return (
    a.x < b.x + b.w + padding &&
    a.x + a.w + padding > b.x &&
    a.y < b.y + b.h + padding &&
    a.y + a.h + padding > b.y
  );
}

/**
 * Finds the first non-overlapping slot on a page for an element of size
 * (widthPct x heightPct), checking preferred coordinates first if supplied.
 * Falls back to a gentle cascade offset inside page margins when the page is full.
 */
export function findOpenSlotOnPage(
  page: JournalPageDoc,
  widthPct: number,
  heightPct: number,
  options: OpenSlotOptions = {}
): { x: number; y: number } {
  const marginX = options.marginX ?? 8;
  const marginY = options.marginY ?? 10;
  const bottomMargin = options.bottomMargin ?? NOTE_BOTTOM_MARGIN_PCT;
  const padding = options.padding ?? 2;

  const maxX = Math.max(marginX, 100 - marginX - widthPct);
  const maxY = Math.max(marginY, bottomMargin - heightPct);

  const isSlotClear = (x: number, y: number): boolean => {
    const candidate = { x, y, w: widthPct, h: heightPct };
    return !page.elements.some((el) => rectsOverlap(candidate, el, padding));
  };

  if (
    typeof options.preferredX === 'number' &&
    typeof options.preferredY === 'number' &&
    Number.isFinite(options.preferredX) &&
    Number.isFinite(options.preferredY)
  ) {
    const px = round2(clampNumber(options.preferredX, marginX, maxX));
    const py = round2(clampNumber(options.preferredY, marginY, maxY));
    if (isSlotClear(px, py)) {
      return { x: px, y: py };
    }
  }

  const step = 4;
  for (let y = marginY; y <= maxY + 0.001; y += step) {
    const cy = Math.min(y, maxY);
    for (let x = marginX; x <= maxX + 0.001; x += step) {
      const cx = Math.min(x, maxX);
      if (isSlotClear(cx, cy)) {
        return { x: round2(cx), y: round2(cy) };
      }
    }
  }

  // Page is full: cascade gently so the new item never stacks pixel-for-pixel on existing items.
  const count = page.elements.length;
  const cascadeSpanX = Math.max(0, maxX - marginX);
  const cascadeSpanY = Math.max(0, maxY - marginY);
  const offsetX = cascadeSpanX > 0 ? ((count * 5) % Math.max(1, Math.floor(cascadeSpanX) + 1)) : 0;
  const offsetY = cascadeSpanY > 0 ? ((count * 6) % Math.max(1, Math.floor(cascadeSpanY) + 1)) : 0;

  return {
    x: round2(clampNumber(marginX + offsetX, marginX, maxX)),
    y: round2(clampNumber(marginY + offsetY, marginY, maxY)),
  };
}

function getDefaultDimensions(
  type: JournalElementType,
  stickerId?: StickerId,
  noteVariant?: NoteVariant
): { w: number; h: number; rotation: number } {
  switch (type) {
    case 'map':
      return { w: 84, h: 52, rotation: 0 };
    case 'stamp':
      return { w: 30, h: 18, rotation: -2 };
    case 'stops':
      return { w: 64, h: 28, rotation: 0 };
    case 'gallery':
      return { w: 76, h: 28, rotation: 0 };
    case 'photo':
      return { w: 38, h: 32, rotation: 0 };
    case 'note':
      if (noteVariant === 'sticky') {
        return { w: 38, h: 24, rotation: -1.5 };
      }
      return { w: 76, h: 24, rotation: 0 };
    case 'sticker': {
      const id = stickerId ?? 'compass-rose';
      const aspect = STICKER_DEFAULT_ASPECTS[id];
      const pageAspect = PAGE_WIDTH / PAGE_HEIGHT;
      // Wide tapes look best slightly wider; tall/square icons stay compact.
      const w = aspect >= 2.2 ? 28 : aspect <= 0.8 ? 14 : 18;
      const h = round2(clampNumber((w * pageAspect) / aspect, 5, 36));
      return {
        w,
        h,
        rotation:
          id === 'washi-tape' || id === 'striped-tape' || id === 'dotted-tape'
            ? -6
            : 0,
      };
    }
  }
}

/**
 * Creates a new journal element with smart default dimensions, next zIndex,
 * and automatic open-space placement on the target page.
 */
export function createDefaultElement<T extends JournalElementType>(
  type: T,
  page: JournalPageDoc,
  options: CreateDefaultElementOptions = {}
): Extract<JournalElement, { type: T }> {
  const stickerId: StickerId = options.stickerId ?? 'compass-rose';
  const defaults = getDefaultDimensions(type, stickerId, options.variant);

  const w = round2(options.w ?? defaults.w);
  const h = round2(options.h ?? defaults.h);
  const rotation = round2(wrapRotation(options.rotation ?? defaults.rotation));

  const nextZIndex =
    page.elements.reduce((max, el) => Math.max(max, el.zIndex), 0) + 1;

  const hasExplicitPosition =
    typeof options.x === 'number' &&
    Number.isFinite(options.x) &&
    typeof options.y === 'number' &&
    Number.isFinite(options.y);

  const pos = hasExplicitPosition
    ? {
        x: round2(clampNumber(options.x as number, -(w * 0.88), 100 - w * 0.12)),
        y: round2(clampNumber(options.y as number, -(h * 0.88), 100 - h * 0.12)),
      }
    : findOpenSlotOnPage(page, w, h);

  const base = {
    id: options.id ?? createClientId(type),
    x: pos.x,
    y: pos.y,
    w,
    h,
    rotation,
    zIndex: nextZIndex,
  };

  let created: JournalElement;

  switch (type) {
    case 'map':
      created = {
        ...base,
        type: 'map',
        style: options.style ?? 'taped',
      };
      break;
    case 'stamp':
      created = {
        ...base,
        type: 'stamp',
        ...(options.countryCode !== undefined
          ? { countryCode: options.countryCode }
          : {}),
      };
      break;
    case 'stops': {
      const scope = options.scope ?? (page.dayId ? 'day' : 'all');
      const dayId =
        scope === 'day' ? (options.dayId ?? page.dayId ?? null) : null;
      const dayNumber =
        scope === 'day' ? (options.dayNumber ?? page.dayNumber ?? null) : null;
      created = {
        ...base,
        type: 'stops',
        scope,
        dayId,
        dayNumber,
        ...(options.showConnectingLines !== undefined
          ? { showConnectingLines: options.showConnectingLines }
          : {}),
      };
      break;
    }
    case 'gallery': {
      const scope = options.scope ?? (page.dayId ? 'day' : 'all');
      const dayId =
        scope === 'day' ? (options.dayId ?? page.dayId ?? null) : null;
      const dayNumber =
        scope === 'day' ? (options.dayNumber ?? page.dayNumber ?? null) : null;
      created = {
        ...base,
        type: 'gallery',
        scope,
        dayId,
        dayNumber,
      };
      break;
    }
    case 'photo':
      created = {
        ...base,
        type: 'photo',
        attachmentId: options.attachmentId ?? '',
        frame: options.frame ?? 'polaroid',
        ...(options.caption !== undefined ? { caption: options.caption } : {}),
        ...(options.showCaption !== undefined
          ? { showCaption: options.showCaption }
          : {}),
      };
      break;
    case 'note': {
      const rawText = options.text ?? '';
      created = {
        ...base,
        type: 'note',
        text:
          rawText.length > MAX_NOTE_LENGTH
            ? rawText.slice(0, MAX_NOTE_LENGTH)
            : rawText,
        fontScale: round2(
          clampNumber(options.fontScale ?? 1.0, MIN_FONT_SCALE, MAX_FONT_SCALE)
        ),
        ...(options.title !== undefined ? { title: options.title } : {}),
        ...(options.variant !== undefined ? { variant: options.variant } : {}),
        ...(options.stickyColor !== undefined
          ? { stickyColor: options.stickyColor }
          : {}),
      };
      break;
    }
    case 'sticker':
      created = {
        ...base,
        type: 'sticker',
        stickerId,
        colorVariant:
          options.colorVariant ?? STICKER_DEFAULT_COLORS[stickerId],
      };
      break;
  }

  return created as Extract<JournalElement, { type: T }>;
}

/**
 * Duplicates a non-singleton element with a gentle (+3%, +3%) offset, new client ID,
 * top zIndex, and unlocked state so it can be moved immediately.
 */
export function duplicateElement<T extends JournalElement>(
  el: T,
  page: JournalPageDoc
): T | null {
  if (el.type === 'map' || el.type === 'stamp') {
    return null;
  }
  const nextZIndex =
    page.elements.reduce((max, item) => Math.max(max, item.zIndex), 0) + 1;
  const maxX = 100 - Math.min(el.w, 100) * 0.12;
  const maxY = 100 - Math.min(el.h, 100) * 0.12;
  const x = round2(clampNumber(el.x + 3, -(el.w * 0.88), maxX));
  const y = round2(clampNumber(el.y + 3, -(el.h * 0.88), maxY));
  const copy: JournalElement = {
    ...el,
    id: createClientId(el.type),
    x,
    y,
    zIndex: nextZIndex,
  };
  delete copy.locked;
  return copy as T;
}

/**
 * Resolves the set of TripDay IDs belonging to a day scope, cleanly folding
 * `Outbound` days into Day 1 (the first `Day`) and `Return` days into the
 * final `Day`. If the user explicitly targets an `Outbound` or `Return` day ID,
 * only that specific day is matched.
 */
function resolveMatchedDayIds(
  days: readonly JournalScopeDay[],
  dayId: string | null | undefined,
  dayNumber?: number | null
): { matchedIds: Set<string>; targetDayNumber: number | null } {
  const matchedIds = new Set<string>();

  const regularDays = days
    .filter((d) => d.kind === 'Day')
    .sort((a, b) => a.dayNumber - b.dayNumber);

  const fallbackMainDays =
    regularDays.length > 0
      ? regularDays
      : days
          .filter((d) => d.kind !== 'Outbound' && d.kind !== 'Return')
          .sort((a, b) => a.dayNumber - b.dayNumber);

  const firstMainDay = fallbackMainDays[0] ?? null;
  const lastMainDay = fallbackMainDays[fallbackMainDays.length - 1] ?? null;

  let targetDay: JournalScopeDay | undefined;
  if (dayId) {
    targetDay = days.find((d) => d.id === dayId);
  }
  if (!targetDay && typeof dayNumber === 'number') {
    targetDay =
      fallbackMainDays.find((d) => d.dayNumber === dayNumber) ??
      days.find((d) => d.dayNumber === dayNumber);
  }

  if (targetDay) {
    matchedIds.add(targetDay.id);

    // Explicit Outbound/Return selection stays focused on that specific day.
    if (targetDay.kind !== 'Outbound' && targetDay.kind !== 'Return') {
      if (firstMainDay && targetDay.id === firstMainDay.id) {
        for (const d of days) {
          if (d.kind === 'Outbound') {
            matchedIds.add(d.id);
          }
        }
      }
      if (lastMainDay && targetDay.id === lastMainDay.id) {
        for (const d of days) {
          if (d.kind === 'Return') {
            matchedIds.add(d.id);
          }
        }
      }
    }

    return { matchedIds, targetDayNumber: targetDay.dayNumber };
  }

  if (dayId) {
    matchedIds.add(dayId);
  }

  return {
    matchedIds,
    targetDayNumber: typeof dayNumber === 'number' ? dayNumber : null,
  };
}

/**
 * Resolves live stops for a `stops` element (`scope: 'all' | 'day'`),
 * folding `Outbound` stops into Day 1 and `Return` stops into the last Day.
 */
export function resolveStopsForScope<TStop extends JournalScopeStop>(
  stops: readonly TStop[],
  days: readonly JournalScopeDay[],
  scope: 'all' | 'day',
  dayId?: string | null,
  dayNumber?: number | null
): TStop[] {
  if (scope === 'all') {
    return [...stops];
  }

  if (!dayId && typeof dayNumber !== 'number') {
    return [];
  }

  const { matchedIds, targetDayNumber } = resolveMatchedDayIds(
    days,
    dayId,
    dayNumber
  );

  return stops.filter((stop) => {
    if (stop.dayId && matchedIds.has(stop.dayId)) {
      return true;
    }
    if (!stop.dayId && targetDayNumber !== null && stop.dayNumber === targetDayNumber) {
      return true;
    }
    return false;
  });
}

/**
 * Resolves live images for a `gallery` element (`scope: 'all' | 'day'`),
 * folding `Outbound` photos into Day 1 and `Return` photos into the last Day.
 */
export function resolveImagesForScope<TImage extends JournalScopeImage>(
  images: readonly TImage[],
  days: readonly JournalScopeDay[],
  scope: 'all' | 'day',
  dayId?: string | null,
  dayNumber?: number | null
): TImage[] {
  if (scope === 'all') {
    return [...images];
  }

  if (!dayId && typeof dayNumber !== 'number') {
    return [];
  }

  const { matchedIds } = resolveMatchedDayIds(days, dayId, dayNumber);
  if (matchedIds.size === 0) {
    return [];
  }

  return images.filter((img) => {
    if (img.dayId && matchedIds.has(img.dayId)) {
      return true;
    }
    if (img.ownerType === 'Day' && img.ownerId && matchedIds.has(img.ownerId)) {
      return true;
    }
    return false;
  });
}
