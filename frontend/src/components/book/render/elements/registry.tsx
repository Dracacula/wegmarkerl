import type { ComponentType } from 'react';
import type { JournalElement, JournalElementType } from '../../domain/chapterDocument';
import { ChecklistView } from './ChecklistView';
import { DividerView } from './DividerView';
import { GalleryView } from './GalleryView';
import { LocationPinView } from './LocationPinView';
import { MapView } from './MapView';
import { NoteView } from './NoteView';
import { PhotoStripView } from './PhotoStripView';
import { PhotoView } from './PhotoView';
import { QuoteView } from './QuoteView';
import { StampView } from './StampView';
import { StatsView } from './StatsView';
import { StickerView } from './StickerView';
import { StopsView } from './StopsView';
import { TicketView } from './TicketView';
import { WeatherView } from './WeatherView';
import type { ElementViewProps } from './viewTypes';

export type { ElementViewProps } from './viewTypes';

type ViewMap = { [K in JournalElementType]: ComponentType<ElementViewProps<Extract<JournalElement, { type: K }>>> };

/** One view per element type; read, design and share all render through it. */
export const ELEMENT_VIEWS: ViewMap = {
  map: MapView,
  stamp: StampView,
  stops: StopsView,
  gallery: GalleryView,
  photo: PhotoView,
  note: NoteView,
  sticker: StickerView,
  stats: StatsView,
  quote: QuoteView,
  ticket: TicketView,
  weather: WeatherView,
  checklist: ChecklistView,
  'location-pin': LocationPinView,
  divider: DividerView,
  'photo-strip': PhotoStripView,
};

export function viewFor(type: JournalElementType): ComponentType<ElementViewProps> {
  return ELEMENT_VIEWS[type] as ComponentType<ElementViewProps>;
}
