import { useState, type ReactNode } from 'react';
import type { AttachmentDto, JournalTripDto } from '@/lib/types';
import { isBookScope } from '../domain/bookScope';
import { imagesForScope } from '../domain/dayScope';
import { PhotoPickerDialog, type PhotoPickRequest } from './PhotoPickerDialog';

interface Options {
  trips: readonly JournalTripDto[];
  uploadPhoto(tripId: string, file: File): Promise<AttachmentDto>;
}

/** One photo dialog for everything that needs a photo of the trip. A pick closes it. */
export function usePhotoPicker({ trips, uploadPhoto }: Options) {
  const [request, setRequest] = useState<PhotoPickRequest | null>(null);
  const trip = request ? trips.find((t) => t.tripId === request.tripId) : undefined;
  const dayPhotos = trip && request?.dayId ? imagesForScope(trip, 'day', request.dayId, request.dayNumber) : [];
  const ofDay = dayPhotos.length > 0;
  // The book's own pages (cover, contents) take a photo from any of the user's trips, and upload to none of them.
  const fromAllTrips = request !== null && isBookScope(request.tripId);
  const photos = fromAllTrips ? [...new Map(trips.flatMap((t) => t.images).map((image) => [image.id, image])).values()] : ofDay ? dayPhotos : (trip?.images ?? []);

  const dialog: ReactNode = (
    <PhotoPickerDialog
      request={request}
      trip={trip}
      photos={photos}
      ofDay={ofDay}
      fromAllTrips={fromAllTrips}
      uploadPhoto={uploadPhoto}
      onClose={() => setRequest(null)}
    />
  );

  return {
    open: (next: PhotoPickRequest) => setRequest({ ...next, onPick: (id) => { setRequest(null); next.onPick(id); } }),
    dialog,
  };
}
