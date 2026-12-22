import { useRef, useState } from 'react';
import { ImagePlus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, Dialog } from '@/components/ui';
import { api } from '@/lib/api';
import type { AttachmentDto, JournalImageDto, JournalTripDto } from '@/lib/types';
import { TRAY } from '../config/tray';
import type { PhotoElement } from '../domain/chapterTypes';
import type { PlacedPhoto } from '../domain/placedPhoto';
import type { CoverSubject } from './CoverWindowStage';

export interface PhotoPickRequest {
  tripId: string;
  /** Photos of the page's day when it has any, else every photo of the trip. */
  dayId?: string | null;
  dayNumber?: number | null;
  /** The element or the cover the photo goes into: the fit step follows the choice. Without it the choice is final. */
  into?: { element: PhotoElement; presets: boolean } | { cover: CoverSubject };
  /** `box` is set for an element only: the cover window has one place. */
  onPick(attachmentId: string, placed?: PlacedPhoto): void;
}

interface Props {
  request: PhotoPickRequest | null;
  trip: JournalTripDto | undefined;
  photos: readonly JournalImageDto[];
  /** True when `photos` are the day's own. */
  ofDay: boolean;
  /** The photos are those of every trip: there is no trip to upload to. */
  fromAllTrips?: boolean;
  uploadPhoto(tripId: string, file: File): Promise<AttachmentDto>;
  /** Takes over an image file instead of the dialog's own upload. */
  onFile?(file: File): void;
  onClose(): void;
}

/** The memories photo picking of the tray and of the tag's Replace: this day's photos, or a new upload. */
export function PhotoPickerDialog({ request, trip, photos, ofDay, fromAllTrips = false, uploadPhoto, onFile, onClose }: Props) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [failedFor, setFailedFor] = useState<PhotoPickRequest | null>(null);
  const failed = request !== null && failedFor === request;

  const upload = async (file: File | undefined) => {
    if (!file || !request) return;
    if (onFile && file.type.startsWith('image/')) return onFile(file);
    setBusy(true);
    setFailedFor(null);
    try {
      const uploaded = await uploadPhoto(request.tripId, file);
      request.onPick(uploaded.id);
    } catch {
      setFailedFor(request);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={request !== null}
      onOpenChange={(next) => !next && onClose()}
      title={t('book.tray.photo.title')}
      description={fromAllTrips ? t('book.tray.photo.ofTrips') : trip && ofDay ? t('book.tray.photo.ofDay') : undefined}
      size="md"
      footer={
        <>
          {!fromAllTrips && (
            <>
              <input ref={input} type="file" accept="image/*" hidden data-testid="photo-upload" onChange={(e) => void upload(e.target.files?.[0])} />
              <Button variant="secondary" disabled={busy} onClick={() => input.current?.click()}>
                <ImagePlus aria-hidden="true" width={15} height={15} />
                {t('book.tray.photo.upload')}
              </Button>
            </>
          )}
          <Button variant="secondary" onClick={onClose}>
            {t('book.tray.photo.cancel')}
          </Button>
        </>
      }
    >
      {failed && (
        <p role="alert" className="m-0 mb-2 text-sm text-[var(--book-danger-ink)]">
          {t('book.tray.photo.failed')}
        </p>
      )}
      {photos.length === 0 ? (
        <p className="m-0 text-sm text-[var(--book-ink-3)]">{t('book.tray.photo.none')}</p>
      ) : (
        <ul className="m-0 grid list-none gap-2 p-0" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${TRAY.photoPicker.thumbPx}px, 1fr))` }}>
          {photos.map((photo) => (
            <li key={photo.id}>
              <button
                type="button"
                data-testid={`photo-choice-${photo.id}`}
                disabled={busy}
                onClick={() => request?.onPick(photo.id)}
                className="block aspect-square w-full overflow-hidden rounded-md border-0 bg-[var(--book-paper-warm)] p-0 outline-offset-2 focus-visible:outline-2 focus-visible:outline-[var(--book-focus)]"
              >
                <img src={api.attachments.url(photo.id, undefined, 'thumb')} alt={photo.label} loading="lazy" className="block h-full w-full object-cover" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}
