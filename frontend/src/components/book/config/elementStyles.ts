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
  { id: 'taped', labelKey: 'journal.toolbox.mapStyleTaped' },
  { id: 'clean', labelKey: 'journal.toolbox.mapStyleClean' },
  { id: 'framed', labelKey: 'journal.toolbox.mapStyleFramed' },
] as const;

export const GALLERY_LAYOUT_OPTIONS: readonly StyleOptionSpec<GalleryLayoutId>[] = [
  { id: 'grid', labelKey: 'journal.toolbox.galleryGrid' },
  { id: 'collage', labelKey: 'journal.toolbox.galleryCollage' },
  { id: 'filmstrip', labelKey: 'journal.toolbox.galleryFilmstrip' },
] as const;

export const PHOTO_FRAME_OPTIONS: readonly StyleOptionSpec<PhotoFrameId>[] = [
  { id: 'polaroid', labelKey: 'journal.frame.polaroid' },
  { id: 'taped', labelKey: 'journal.frame.taped' },
  { id: 'clean', labelKey: 'journal.frame.clean' },
  { id: 'deckle', labelKey: 'journal.frame.deckle' },
] as const;

export const STOPS_LAYOUT_OPTIONS: readonly StyleOptionSpec<StopsLayoutId>[] = [
  { id: 'list', labelKey: 'journal.toolbox.stopsList' },
  { id: 'timeline', labelKey: 'journal.toolbox.stopsTimeline' },
] as const;

export const STATS_STYLE_OPTIONS: readonly StyleOptionSpec<StatsStyleId>[] = [
  { id: 'ledger', labelKey: 'journal.keepsake.styleLedger' },
  { id: 'editorial', labelKey: 'journal.keepsake.styleEditorial' },
] as const;

export const QUOTE_STYLE_OPTIONS: readonly StyleOptionSpec<QuoteStyleId>[] = [
  { id: 'serif', labelKey: 'journal.keepsake.styleSerif' },
  { id: 'minimal', labelKey: 'journal.keepsake.styleMinimal' },
  { id: 'ribbon', labelKey: 'journal.keepsake.styleRibbon' },
] as const;

export const TICKET_MODE_OPTIONS: readonly StyleOptionSpec<TicketModeId>[] = [
  { id: 'train', labelKey: 'journal.keepsake.ticketTrain' },
  { id: 'flight', labelKey: 'journal.keepsake.ticketFlight' },
  { id: 'ferry', labelKey: 'journal.keepsake.ticketFerry' },
  { id: 'bus', labelKey: 'journal.keepsake.ticketBus' },
  { id: 'drive', labelKey: 'journal.keepsake.ticketDrive' },
] as const;

export const WEATHER_CONDITION_OPTIONS: readonly StyleOptionSpec<WeatherConditionId>[] = [
  { id: 'sunny', labelKey: 'journal.keepsake.weatherSunny' },
  { id: 'partly-cloudy', labelKey: 'journal.keepsake.weatherPartlyCloudy' },
  { id: 'cloudy', labelKey: 'journal.keepsake.weatherCloudy' },
  { id: 'rain', labelKey: 'journal.keepsake.weatherRain' },
  { id: 'storm', labelKey: 'journal.keepsake.weatherStorm' },
  { id: 'snow', labelKey: 'journal.keepsake.weatherSnow' },
  { id: 'windy', labelKey: 'journal.keepsake.weatherWindy' },
] as const;

export const LOCATION_PIN_STYLE_OPTIONS: readonly StyleOptionSpec<LocationPinStyleId>[] = [
  { id: 'badge', labelKey: 'journal.locationPin.styleBadge' },
  { id: 'ledger', labelKey: 'journal.locationPin.styleLedger' },
  { id: 'stamp', labelKey: 'journal.locationPin.styleStamp' },
] as const;

export const DIVIDER_STYLE_OPTIONS: readonly StyleOptionSpec<DividerStyleId>[] = [
  { id: 'ribbon', labelKey: 'journal.divider.styleRibbon' },
  { id: 'compass', labelKey: 'journal.divider.styleCompass' },
  { id: 'minimal', labelKey: 'journal.divider.styleMinimal' },
  { id: 'botanical', labelKey: 'journal.divider.styleBotanical' },
] as const;

export const PHOTO_STRIP_STYLE_OPTIONS: readonly StyleOptionSpec<PhotoStripStyleId>[] = [
  { id: 'classic', labelKey: 'journal.photoStrip.styleClassic' },
  { id: 'warm', labelKey: 'journal.photoStrip.styleWarm' },
  { id: 'dark', labelKey: 'journal.photoStrip.styleDark' },
] as const;
