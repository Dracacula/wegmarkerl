import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { AttachmentDto, JournalTripDto } from '@/lib/types';
import { isBookScope } from '../domain/bookScope';
import { imagesForScope } from '../domain/dayScope';
import { photoImage } from '../domain/photoImage';
import { PhotoFitDialog, type PhotoFitResult, type PhotoFitSubject, type UploadStatus } from './PhotoFitDialog';
import { PhotoPickerDialog, type PhotoPickRequest } from './PhotoPickerDialog';

interface Options {
  trips: readonly JournalTripDto[];
  uploadPhoto(tripId: string, file: File): Promise<AttachmentDto>;
}

export interface PhotoFitRequest {
  subject: PhotoFitSubject;
  onDone(result: PhotoFitResult): void;
}

interface Upload {
  file: File;
  url: string;
  status: UploadStatus;
  attachmentId?: string;
}

/** One photo dialog for everything that needs a photo of the trip, and the fit step after it. */
export function usePhotoPicker({ trips, uploadPhoto }: Options) {
  const [request, setRequest] = useState<PhotoPickRequest | null>(null);
  const [fitting, setFitting] = useState<PhotoFitRequest | null>(null);
  const [upload, setUpload] = useState<Upload | null>(null);
  const uploadUrl = upload?.url;
  useEffect(() => () => {
    if (uploadUrl) URL.revokeObjectURL(uploadUrl);
  }, [uploadUrl]);
  const uploaded = useRef<string | undefined>(undefined);
  uploaded.current = upload?.attachmentId;

  const trip = request ? trips.find((t) => t.tripId === request.tripId) : undefined;
  const dayPhotos = trip && request?.dayId ? imagesForScope(trip, 'day', request.dayId, request.dayNumber) : [];
  const ofDay = dayPhotos.length > 0;
  // The book's own pages (cover, contents) take a photo from any of the user's trips, and upload to none of them.
  const fromAllTrips = request !== null && isBookScope(request.tripId);
  const photos = fromAllTrips ? [...new Map(trips.flatMap((t) => t.images).map((image) => [image.id, image])).values()] : ofDay ? dayPhotos : (trip?.images ?? []);

  const leaveFit = () => {
    setFitting(null);
    setUpload(null);
  };
  const close = () => {
    leaveFit();
    setRequest(null);
  };

  const fitInto = (current: PhotoPickRequest, src: string, label: string, idOf: () => string | undefined) => {
    const { element, presets } = current.into!;
    setFitting({
      subject: { items: [{ id: ITEM, src, label }], index: 0, element, presets },
      onDone: ({ fits, box }) => {
        const id = idOf();
        if (!id || !box) return;
        close();
        current.onPick(id, { box, fit: fits[ITEM] });
      },
    });
  };

  const send = async (current: PhotoPickRequest, file: File, url: string) => {
    setUpload({ file, url, status: 'busy' });
    // Leaving the step drops its upload state, so a late answer finds another url and changes nothing.
    const settle = (change: Partial<Upload>) => setUpload((now) => (now?.url === url ? { ...now, ...change } : now));
    try {
      settle({ status: 'done', attachmentId: (await uploadPhoto(current.tripId, file)).id });
    } catch {
      settle({ status: 'failed' });
    }
  };

  const pick = (id: string) => {
    if (!request) return;
    if (!request.into) {
      setRequest(null);
      request.onPick(id);
      return;
    }
    fitInto(request, photoImage(id, '', 'page').preview, photos.find((p) => p.id === id)?.label ?? '', () => id);
  };
  const takeFile = (file: File) => {
    const url = URL.createObjectURL(file);
    fitInto(request!, url, file.name, () => uploaded.current);
    void send(request!, file, url);
  };

  const dialog: ReactNode = (
    <>
      <PhotoPickerDialog
        request={request && !fitting ? { ...request, onPick: pick } : null}
        trip={trip}
        photos={photos}
        ofDay={ofDay}
        fromAllTrips={fromAllTrips}
        uploadPhoto={uploadPhoto}
        onFile={request?.into ? takeFile : undefined}
        onClose={() => setRequest(null)}
      />
      <PhotoFitDialog
        subject={fitting?.subject ?? null}
        upload={upload?.status}
        onRetry={() => request && upload && void send(request, upload.file, upload.url)}
        onBack={request ? leaveFit : undefined}
        onDone={(result) => {
          if (!request) leaveFit();
          fitting?.onDone(result);
        }}
        onClose={close}
      />
    </>
  );

  return { open: setRequest, fit: setFitting, dialog };
}

const ITEM = 'photo';
