import type { JournalImageDto, JournalTripDto } from '@/lib/types';
import { PAGE_CHROME } from '../config/pageChrome';
import type { GalleryElement } from './chapterTypes';
import { imagesForScope } from './dayScope';

/** The photos a gallery shows, in tile order. */
export function galleryPhotos(trip: JournalTripDto, { scope, dayId, dayNumber, layout }: Pick<GalleryElement, 'scope' | 'dayId' | 'dayNumber' | 'layout'>): JournalImageDto[] {
  return imagesForScope(trip, scope, dayId, dayNumber).slice(0, layout === 'filmstrip' ? PAGE_CHROME.maxFilmstripImages : PAGE_CHROME.maxGalleryImages);
}
