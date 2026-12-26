import type { ArchivalInkId, NoteFontFamilyId, NotePaperTintId } from '@/components/book/config/palettes';
import type { StampDesignId } from '@/components/book/config/stampDesigns';
import type { NoteDesignId } from '@/components/book/config/noteDesigns';
import type {
  DividerStyleId,
  GalleryLayoutId,
  LocationPinStyleId,
  MapStyleId,
  PhotoFrameId,
  PhotoStripStyleId,
  QuoteStyleId,
  StatsStyleId,
  StopsLayoutId,
  TicketModeId,
  WeatherConditionId,
} from '@/components/book/config/elementStyles';
import type { PhotoFit } from './photoFit';

export const JOURNAL_SCHEMA_VERSION = 2;
/** `private` never goes onto a link. `edited` does, but sharing the chapter still asks about it. */
export const LEGACY_NOTE_MARKS = ['private', 'edited'] as const;
export type LegacyNoteMark = (typeof LEGACY_NOTE_MARKS)[number];
export const FILL_MODES = ['autopilot', 'assist', 'manual'] as const;
export type FillMode = (typeof FILL_MODES)[number];
export const PAGE_KINDS = ['opener', 'day', 'custom'] as const;
export type PageKind = (typeof PAGE_KINDS)[number];
export type ArrangedBy = 'auto' | 'user';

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
  slotId?: string;
  /** Server-owned: marks the note seeded from the pre-journal note. The client only swaps it together with the text (`patchElement.ts`). */
  legacyNote?: LegacyNoteMark;
}

export interface MapElement extends JournalElementBase {
  type: 'map';
  dayId?: string | null;
  style?: MapStyle;
}

export interface StampElement extends JournalElementBase {
  type: 'stamp';
  countryCode?: string | null;
  stampStyle?: StampStyle;
  inkColor?: StampInkColor;
}

export interface StopsElement extends JournalElementBase, Scrollable {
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
  fits?: Record<string, PhotoFit>;
}

export interface PhotoElement extends JournalElementBase {
  type: 'photo';
  attachmentId: string;
  caption?: string;
  showCaption?: boolean;
  frame?: PhotoFrame;
  fit?: PhotoFit;
}

export type StickyDesign = 'plain' | 'taped' | 'lined' | 'folded' | 'pinned' | 'torn';

/** What does not fit scrolls inside the element. Absent means off. */
interface Scrollable {
  scrollable?: boolean;
}

export interface NoteElement extends JournalElementBase, Scrollable {
  type: 'note';
  title?: string;
  text: string;
  fontScale: number;
  variant?: NoteVariant;
  showHeading?: boolean;
  stickyColor?: StickyColor;
  stickyDesign?: StickyDesign;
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
  highlightLabel?: string;
  style?: StatsStyle;
  distanceUnit?: 'km' | 'mi';
}

export interface QuoteElement extends JournalElementBase, Scrollable {
  type: 'quote';
  text: string;
  attribution?: string;
  style?: QuoteStyle;
}

export interface TicketElement extends JournalElementBase {
  type: 'ticket';
  mode?: TicketMode;
  /** The day the ticket was filled from. A share link holds the ticket back until that day. */
  dayId?: string | null;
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

export interface ChecklistElement extends JournalElementBase, Scrollable {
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

export interface JournalPageDocV2 {
  id: string;
  kind: PageKind;
  dayId?: string | null;
  dayNumber?: number | null;
  layoutId?: string | null;
  arrangedBy: ArrangedBy;
  manuallyPositioned?: boolean;
  elements: JournalElement[];
}

export interface JournalDocumentV2 {
  version: 2;
  fillMode: FillMode;
  generatedDayKeys: string[];
  removedDayKeys: string[];
  pages: JournalPageDocV2[];
}

export function markUserArranged(page: JournalPageDocV2): JournalPageDocV2 {
  return page.arrangedBy === 'user' ? page : { ...page, arrangedBy: 'user' };
}
