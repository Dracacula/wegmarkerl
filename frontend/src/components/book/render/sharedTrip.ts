import type { JournalTripDto, SharedJournalDto } from '@/lib/types';

/** A shared journal as the trip the page renderer reads: no private note, no uploads. */
export function sharedTripOf(journal: SharedJournalDto): JournalTripDto {
  return {
    tripId: journal.tripId,
    title: journal.title,
    startDate: journal.startDate,
    endDate: journal.endDate,
    isActive: journal.isActive,
    currentDayNumber: journal.currentDayNumber,
    days: journal.days,
    countries: journal.countries,
    stops: journal.stops,
    note: '',
    imageAttachmentIds: journal.images.map((image) => image.id),
    images: journal.images,
    canUploadPhotos: false,
  };
}
