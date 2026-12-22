import type { JournalElement, JournalElementType } from '../domain/chapterTypes';

export type MapStyleId = 'taped' | 'clean' | 'framed';
export type GalleryLayoutId = 'grid' | 'collage' | 'filmstrip';
export type PhotoFrameId = 'polaroid' | 'taped' | 'clean' | 'deckle';
export type StopsLayoutId = 'list' | 'timeline';
export type StatsStyleId = 'ledger' | 'editorial';
export type QuoteStyleId = 'serif' | 'minimal' | 'ribbon';
export type TicketModeId = 'train' | 'flight' | 'ferry' | 'bus' | 'drive';
export type WeatherConditionId =
  | 'sunny'
  | 'partly-cloudy'
  | 'cloudy'
  | 'rain'
  | 'storm'
  | 'snow'
  | 'windy';
export type LocationPinStyleId = 'badge' | 'ledger' | 'stamp';
export type DividerStyleId = 'ribbon' | 'compass' | 'minimal' | 'botanical';
export type PhotoStripStyleId = 'classic' | 'warm' | 'dark';

export interface StyleOptionSpec<T extends string> {
  readonly id: T;
  readonly labelKey: string;
}

export const MAP_STYLE_OPTIONS: readonly StyleOptionSpec<MapStyleId>[] = [
  { id: 'taped', labelKey: 'book.elements.toolbox.mapStyleTaped' },
  { id: 'clean', labelKey: 'book.elements.toolbox.mapStyleClean' },
  { id: 'framed', labelKey: 'book.elements.toolbox.mapStyleFramed' },
] as const;

export const GALLERY_LAYOUT_OPTIONS: readonly StyleOptionSpec<GalleryLayoutId>[] = [
  { id: 'grid', labelKey: 'book.elements.toolbox.galleryGrid' },
  { id: 'collage', labelKey: 'book.elements.toolbox.galleryCollage' },
  { id: 'filmstrip', labelKey: 'book.elements.toolbox.galleryFilmstrip' },
] as const;

export const PHOTO_FRAME_OPTIONS: readonly StyleOptionSpec<PhotoFrameId>[] = [
  { id: 'polaroid', labelKey: 'book.elements.frame.polaroid' },
  { id: 'taped', labelKey: 'book.elements.frame.taped' },
  { id: 'clean', labelKey: 'book.elements.frame.clean' },
  { id: 'deckle', labelKey: 'book.elements.frame.deckle' },
] as const;

export const STOPS_LAYOUT_OPTIONS: readonly StyleOptionSpec<StopsLayoutId>[] = [
  { id: 'list', labelKey: 'book.elements.toolbox.stopsList' },
  { id: 'timeline', labelKey: 'book.elements.toolbox.stopsTimeline' },
] as const;

export const STATS_STYLE_OPTIONS: readonly StyleOptionSpec<StatsStyleId>[] = [
  { id: 'ledger', labelKey: 'book.elements.keepsake.styleLedger' },
  { id: 'editorial', labelKey: 'book.elements.keepsake.styleEditorial' },
] as const;

export const QUOTE_STYLE_OPTIONS: readonly StyleOptionSpec<QuoteStyleId>[] = [
  { id: 'serif', labelKey: 'book.elements.keepsake.styleSerif' },
  { id: 'minimal', labelKey: 'book.elements.keepsake.styleMinimal' },
  { id: 'ribbon', labelKey: 'book.elements.keepsake.styleRibbon' },
] as const;

export const TICKET_MODE_OPTIONS: readonly StyleOptionSpec<TicketModeId>[] = [
  { id: 'train', labelKey: 'book.elements.keepsake.ticketTrain' },
  { id: 'flight', labelKey: 'book.elements.keepsake.ticketFlight' },
  { id: 'ferry', labelKey: 'book.elements.keepsake.ticketFerry' },
  { id: 'bus', labelKey: 'book.elements.keepsake.ticketBus' },
  { id: 'drive', labelKey: 'book.elements.keepsake.ticketDrive' },
] as const;

export const WEATHER_CONDITION_OPTIONS: readonly StyleOptionSpec<WeatherConditionId>[] = [
  { id: 'sunny', labelKey: 'book.elements.keepsake.weatherSunny' },
  { id: 'partly-cloudy', labelKey: 'book.elements.keepsake.weatherPartlyCloudy' },
  { id: 'cloudy', labelKey: 'book.elements.keepsake.weatherCloudy' },
  { id: 'rain', labelKey: 'book.elements.keepsake.weatherRain' },
  { id: 'storm', labelKey: 'book.elements.keepsake.weatherStorm' },
  { id: 'snow', labelKey: 'book.elements.keepsake.weatherSnow' },
  { id: 'windy', labelKey: 'book.elements.keepsake.weatherWindy' },
] as const;

export const LOCATION_PIN_STYLE_OPTIONS: readonly StyleOptionSpec<LocationPinStyleId>[] = [
  { id: 'badge', labelKey: 'book.elements.locationPin.styleBadge' },
  { id: 'ledger', labelKey: 'book.elements.locationPin.styleLedger' },
  { id: 'stamp', labelKey: 'book.elements.locationPin.styleStamp' },
] as const;

export const DIVIDER_STYLE_OPTIONS: readonly StyleOptionSpec<DividerStyleId>[] = [
  { id: 'ribbon', labelKey: 'book.elements.divider.styleRibbon' },
  { id: 'compass', labelKey: 'book.elements.divider.styleCompass' },
  { id: 'minimal', labelKey: 'book.elements.divider.styleMinimal' },
  { id: 'botanical', labelKey: 'book.elements.divider.styleBotanical' },
] as const;

export const PHOTO_STRIP_STYLE_OPTIONS: readonly StyleOptionSpec<PhotoStripStyleId>[] = [
  { id: 'classic', labelKey: 'book.elements.photoStrip.styleClassic' },
  { id: 'warm', labelKey: 'book.elements.photoStrip.styleWarm' },
  { id: 'dark', labelKey: 'book.elements.photoStrip.styleDark' },
] as const;

/** Washi tape sits just inside the top edge of its frame: stored slot tops leave only a few px under the header band, so it must not rise above the frame. */
export const TAPE = { insetJu: 0.8 } as const;

type ElementDefaults = { [T in JournalElementType]: Partial<Extract<JournalElement, { type: T }>> } & {
  weather: { createdCondition: WeatherConditionId };
};

export const ELEMENT_DEFAULTS = {
  map: { style: 'taped' },
  stamp: { inkColor: 'terracotta' },
  stops: { layout: 'list' },
  gallery: { layout: 'grid' },
  photo: { frame: 'polaroid' },
  note: { fontFamily: 'serif' },
  sticker: { colorVariant: 'ink' },
  stats: { style: 'ledger', distanceUnit: 'km' },
  quote: { style: 'serif' },
  ticket: { mode: 'train' },
  weather: { createdCondition: 'sunny', condition: 'partly-cloudy', unit: 'C' },
  checklist: { tint: 'cream' },
  'location-pin': { style: 'badge' },
  divider: { style: 'ribbon', inkColor: 'terracotta' },
  'photo-strip': { stripStyle: 'classic' },
} as const satisfies ElementDefaults;
