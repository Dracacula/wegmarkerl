import { useRef, useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, DialogBody, DialogCloseButton, DialogContent, DialogFooter, DialogHeader, DialogRoot, DialogTitle } from '@/components/ui';
import { FIT_SIZES, PHOTO_FIT, type FitShape, type FitSize } from '../config/photoFit';
import { COVER_FACE } from '../config/frontMatter';
import { REDUCED_MOTION_QUERY } from '../config/motion';
import type { PhotoElement } from '../domain/chapterTypes';
import type { ElementRect } from '../domain/geometry';
import { boxFor, boxRatio, centreFit, isBlurry, parsePhotoFit, placeBox, resizeBox, shapeNear, type PhotoFit, type Size } from '../domain/photoFit';
import type { CoverSubject } from './CoverWindowStage';
import { FitPanel } from './photoFit/FitPanel';
import { FitStage } from './photoFit/FitStage';
import { FitStatus } from './photoFit/FitStatus';
import { useFitGestures } from './useFitGestures';

export interface FitItem {
  id: string;
  src: string;
  label: string;
  fit?: PhotoFit;
  /** Width over height of a gallery tile, which its layout sets. */
  tileRatio?: number;
}

export interface PhotoFitSubject {
  items: readonly FitItem[];
  index: number;
  /** The element the photo goes into. Absent for gallery tiles, whose layout sets their shape and size. */
  element?: PhotoElement;
  /** The photo goes into the window of this cover, which has one shape and size. */
  cover?: CoverSubject;
  /** The place is the app's own choice, so shape and size start from the photo instead of the element. */
  presets?: boolean;
}

export interface PhotoFitResult {
  fits: Record<string, PhotoFit | undefined>;
  box?: ElementRect;
}

export type UploadStatus = 'busy' | 'failed' | 'done';

interface Props {
  subject: PhotoFitSubject | null;
  upload?: UploadStatus;
  onRetry?(): void;
  /** Returns to the photo choice; absent when the step was opened for a photo already on the page. */
  onBack?(): void;
  onDone(result: PhotoFitResult): void;
  onClose(): void;
}

const RESHAPE_FADE = { from: 0.4, timing: { duration: 160, easing: 'cubic-bezier(.23,1,.32,1)' } } as const;

function FitStep({ subject, upload, onRetry, onBack, onDone }: Omit<Props, 'subject' | 'onClose'> & { subject: PhotoFitSubject }) {
  const { t } = useTranslation();
  const { items, element, cover } = subject;
  const [index, setIndex] = useState(subject.index);
  const item = items[index];
  const [fits, setFits] = useState<Record<string, PhotoFit>>(() => Object.fromEntries(items.map((i) => [i.id, i.fit ?? centreFit()])));
  const fit = fits[item.id];
  const [photos, setPhotos] = useState<Record<string, Size>>({});
  const photo = photos[item.id];
  const [pickedSize, setPickedSize] = useState<Size | null>(null);

  const automatic = subject.presets ? boxFor(photo ? shapeNear(photo.w / photo.h) : 'landscape', 'medium') : element;
  const size = pickedSize ?? automatic;
  const box = element && size ? placeBox({ x: element.x, y: element.y, w: element.w, h: element.h }, { w: size.w, h: size.h }) : undefined;
  const frameRatio = box ? boxRatio(box) : cover ? COVER_FACE.windowRatio : (item.tileRatio ?? PHOTO_FIT.tileFallbackRatio);

  const boxRef = useRef<HTMLDivElement>(null);
  const openingRef = useRef<HTMLDivElement>(null);
  const setFit = (next: PhotoFit) => setFits((all) => ({ ...all, [item.id]: next }));
  const ratio = photo ? photo.w / photo.h : frameRatio;
  const { moving, zoomTo, opening, handlers } = useFitGestures({ openingRef, boxRef, ratio, openingRatio: frameRatio, fit, onFit: setFit });

  const resize = (change: { shape: FitShape } | { size: FitSize }) => {
    if (!box) return;
    setPickedSize(resizeBox(box, change));
    if (!window.matchMedia?.(REDUCED_MOTION_QUERY).matches) boxRef.current?.animate?.([{ opacity: RESHAPE_FADE.from }, { opacity: 1 }], RESHAPE_FADE.timing);
  };

  const blurry = photo !== undefined && isBlurry(photo, frameRatio, fit, box?.w ?? (cover ? PHOTO_FIT.coverWindowPct : PHOTO_FIT.textWidthPct * FIT_SIZES[0].share));
  const done = () => onDone({ fits: Object.fromEntries(items.map((i) => [i.id, parsePhotoFit(fits[i.id])])), box });
  const step = (by: number) => setIndex((index + by + items.length) % items.length);

  return (
    <>
      <DialogBody hasFooter>
        <div className="overflow-hidden rounded-[var(--radius-card)] shadow-[0_0_0_1px_var(--border-subtle)] sm:flex">
          <FitStage
            boxRef={boxRef}
            openingRef={openingRef}
            item={item}
            fit={fit}
            photo={photo}
            ratio={ratio}
            frameRatio={frameRatio}
            box={box}
            element={element}
            cover={cover}
            moving={moving}
            opening={opening}
            handlers={handlers}
            onPhoto={(size) => setPhotos((all) => ({ ...all, [item.id]: size }))}
          />
          <FitPanel zoom={fit.zoom} onZoom={(zoom) => zoomTo(zoom)} onReset={() => setFit(centreFit())} box={box} frameRatio={frameRatio} onResize={resize} index={index} total={items.length} onStep={step} cover={!!cover} />
        </div>
        <FitStatus upload={upload} blurry={blurry} box={box} onRetry={onRetry} />
      </DialogBody>
      <DialogFooter>
        {onBack && <Button variant="secondary" onClick={onBack}>{t('book.photoFit.back')}</Button>}
        <Button variant="primary" data-testid="fit-done" disabled={upload === 'busy' || upload === 'failed'} onClick={done}>
          {upload === 'busy' && <LoaderCircle aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />}
          {t(upload === 'busy' ? 'book.photoFit.uploading' : onBack ? 'book.photoFit.place' : 'book.photoFit.done')}
        </Button>
      </DialogFooter>
    </>
  );
}

/** Moves and zooms a photo inside its frame and picks the frame's shape and size. Nothing is cut: the file stays whole. */
export function PhotoFitDialog({ subject, onClose, ...step }: Props) {
  const { t } = useTranslation();
  return (
    <DialogRoot open={subject !== null} onOpenChange={(next) => !next && onClose()}>
      {subject && (
        <DialogContent size="lg" aria-describedby={undefined} data-testid="photo-fit-dialog">
          <DialogHeader>
            <DialogTitle>{t('book.photoFit.title')}</DialogTitle>
            <DialogCloseButton aria-label={t('book.photoFit.close')} />
          </DialogHeader>
          <FitStep subject={subject} {...step} />
        </DialogContent>
      )}
    </DialogRoot>
  );
}
