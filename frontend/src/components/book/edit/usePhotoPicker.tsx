import { useState, type ReactNode } from 'react';
import type { AttachmentDto, JournalTripDto } from '@/lib/types';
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

  const dialog: ReactNode = (
    <PhotoPickerDialog
      request={request}
      trip={trip}
      photos={ofDay ? dayPhotos : (trip?.images ?? [])}
      ofDay={ofDay}
      uploadPhoto={uploadPhoto}
      onClose={() => setRequest(null)}
    />
  );

  return {
    open: (next: PhotoPickRequest) => setRequest({ ...next, onPick: (id) => { setRequest(null); next.onPick(id); } }),
    dialog,
  };
}
