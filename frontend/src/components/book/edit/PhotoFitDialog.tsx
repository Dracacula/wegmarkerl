import { useRef, useState, type CSSProperties } from 'react';
import { ChevronLeft, ChevronRight, CircleAlert, LoaderCircle, TriangleAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, DialogBody, DialogCloseButton, DialogContent, DialogFooter, DialogHeader, DialogRoot, DialogTitle } from '@/components/ui';
import { FIT_SHAPES, FIT_SIZES, PHOTO_FIT, type FitShape, type FitSize } from '../config/photoFit';
import { COVER_TINT } from '../config/elementTint';
import { COVER_FACE, COVER_STYLE } from '../config/frontMatter';
import { PAGE_RATIO } from '../config/stage';
import type { PhotoElement } from '../domain/chapterTypes';
import type { ElementRect } from '../domain/geometry';
import { boxFor, boxRatio, centreFit, fitImageStyle, isBlurry, parsePhotoFit, pictureIn, placeBox, presetOf, resizeBox, shapeNear, type PhotoFit, type Size } from '../domain/photoFit';
import { CAPTION_STYLE, hasCaptionLine, PhotoFrame } from '../render/elements/PhotoFrame';
import { CoverWindowStage, type CoverSubject } from './CoverWindowStage';
import { ControlGroup, PictureTile } from './TrayControls';
import { useFitGestures } from './useFitGestures';
import { SQUARE_CHIP, ZoomControl } from './ZoomControl';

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

const SHAPE_PICTURE: Record<FitShape, CSSProperties> = {
  portrait: { width: 15, height: 20 },
  landscape: { width: 22, height: 16.5 },
  square: { width: 18, height: 18 },
};

function ShapePicture({ shape }: { shape: FitShape }) {
  return (
    <span aria-hidden="true" className="grid h-6 w-[30px] place-items-center">
      <i className="block rounded-[2px] border-[1.5px] border-current" style={SHAPE_PICTURE[shape]} />
    </span>
  );
}

function SizePicture({ size, ratio }: { size: FitSize; ratio: number }) {
  const share = FIT_SIZES.find((s) => s.id === size)!.share;
  return (
    <span aria-hidden="true" className="grid h-6 w-[30px] place-items-center">
      <i className="block h-6 w-[17px] bg-[var(--book-paper)] p-0.5 shadow-[0_0_0_1px_var(--book-rule-strong)]">
        <i className="block max-h-full bg-[var(--book-brass)]" style={{ width: `${share * 100}%`, aspectRatio: ratio }} />
      </i>
    </span>
  );
}

function PagePreview({ box }: { box: ElementRect }) {
  const { t } = useTranslation();
  const { size } = presetOf(box);
  const share = t('book.photoFit.share', { percent: Math.round((box.w * box.h) / 100) });
  return (
    <div className="flex min-w-0 flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
      <div aria-hidden="true" className="relative w-[84px] flex-none overflow-hidden bg-[var(--book-paper)] shadow-[0_0_0_1px_var(--book-rule-strong)] sm:w-[60px]" style={{ aspectRatio: PAGE_RATIO }}>
        <i className="absolute left-[6%] top-[4%] h-[3px] w-[45%] rounded-[1px] bg-[var(--book-ink-3)]" />
        <i data-testid="fit-page-preview" className="absolute border-[1.5px] border-dashed border-[var(--book-brass)] bg-[var(--book-brass-soft)]" style={{ left: `${box.x}%`, top: `${box.y}%`, width: `${box.w}%`, height: `${box.h}%` }} />
      </div>
      <span className="text-[11px] font-medium leading-[1.35] text-[var(--book-ink-2)]">{size ? `${t(`book.photoFit.sizeHint.${size}`)}, ${share}` : share}</span>
    </div>
  );
}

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
  const preset = box ? presetOf(box) : {};

  const boxRef = useRef<HTMLDivElement>(null);
  const openingRef = useRef<HTMLDivElement>(null);
  const setFit = (next: PhotoFit) => setFits((all) => ({ ...all, [item.id]: next }));
  const ratio = photo ? photo.w / photo.h : frameRatio;
  const { moving, zoomTo, opening, handlers } = useFitGestures({ openingRef, boxRef, ratio, openingRatio: frameRatio, fit, onFit: setFit });

  const resize = (change: { shape: FitShape } | { size: FitSize }) => {
    if (!box) return;
    setPickedSize(resizeBox(box, change));
    if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) boxRef.current?.animate?.([{ opacity: 0.4 }, { opacity: 1 }], { duration: 160, easing: 'cubic-bezier(.23,1,.32,1)' });
  };

  const cutOff = (): CSSProperties => {
    const outer = boxRef.current?.getBoundingClientRect();
    const inner = openingRef.current?.getBoundingClientRect();
    if (!photo || !outer || !inner) return { display: 'none' };
    const p = pictureIn(opening(), ratio, fit);
    return { left: inner.left - outer.left + p.left, top: inner.top - outer.top + p.top, width: p.w, height: p.h, opacity: moving ? PHOTO_FIT.cutOffOpacity : 0 };
  };

  const blurry = photo !== undefined && isBlurry(photo, frameRatio, fit, box?.w ?? (cover ? PHOTO_FIT.coverWindowPct : PHOTO_FIT.textWidthPct * FIT_SIZES[0].share));
  const done = () => onDone({ fits: Object.fromEntries(items.map((i) => [i.id, parsePhotoFit(fits[i.id])])), box });
  const pad = PHOTO_FIT.stagePaddingPx;
  const boxW = cover ? `${PHOTO_FIT.coverWindowShare * 100}cqw` : `min(100cqw - ${pad}px, (100cqh - ${pad}px) * ${frameRatio})`;
  const step = (by: number) => setIndex((index + by + items.length) % items.length);

  const image = (
    <img
      key={item.id}
      data-testid="fit-image"
      src={item.src}
      alt={item.label}
      draggable={false}
      className="pointer-events-none block h-full w-full object-cover"
      style={fitImageStyle(fit)}
      onLoad={(e) => {
        const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
        if (w > 0 && h > 0) setPhotos((all) => ({ ...all, [item.id]: { w, h } }));
      }}
    />
  );

  return (
    <>
      <DialogBody hasFooter>
        <div className="overflow-hidden rounded-[var(--radius-card)] shadow-[0_0_0_1px_var(--border-subtle)] sm:flex">
          <div className={`grid min-w-0 flex-1 overflow-hidden [container-type:size] sm:h-auto sm:min-h-[372px] ${cover ? 'h-[296px] items-end justify-items-center bg-[image:var(--book-weave)] bg-[var(--book-desk)] pb-3 sm:pb-6' : 'h-[248px] place-items-center bg-[var(--book-paper)]'}`}>
            <div
              ref={boxRef}
              data-testid="fit-photo"
              tabIndex={0}
              role="group"
              aria-label={t('book.photoFit.stage')}
              {...handlers}
              className={`relative flex-none touch-none select-none outline-offset-2 focus-visible:outline-2 focus-visible:outline-[var(--book-focus)] ${moving ? 'cursor-grabbing' : 'cursor-grab'}`}
              style={{ width: boxW, aspectRatio: frameRatio, '--ju': `calc(${boxW} / ${box?.w ?? 40})` } as CSSProperties}
            >
              {cover && <CoverWindowStage cover={cover} />}
              <img aria-hidden="true" alt="" src={item.src} draggable={false} className="pointer-events-none absolute max-w-none transition-opacity duration-[140ms] motion-reduce:transition-none" style={cutOff()} />
              <div className="absolute inset-0">
                {cover ? (
                  <div ref={openingRef} className="relative h-full w-full overflow-hidden" style={{ boxShadow: COVER_STYLE.windowShadow }}>
                    {image}
                    <span aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ boxShadow: COVER_STYLE.windowInset }} />
                  </div>
                ) : (
                  <PhotoFrame
                    frame={element ? element.frame : 'clean'}
                    openingRef={openingRef}
                    caption={element && hasCaptionLine(element, false) ? <p className="truncate text-center text-[var(--book-print-ink)]" style={CAPTION_STYLE}>{element.caption || '\u00a0'}</p> : undefined}
                  >
                    {image}
                  </PhotoFrame>
                )}
              </div>
            </div>
          </div>
          <div className="flex flex-col gap-3 border-t border-[var(--book-rule)] bg-[var(--book-tray)] p-3 text-[var(--book-ink)] sm:w-[262px] sm:flex-none sm:border-l sm:border-t-0 sm:p-4">
            <ZoomControl zoom={fit.zoom} onZoom={(zoom) => zoomTo(zoom)} onReset={() => setFit(centreFit())} />
            {box ? (
              <div className="flex gap-4 sm:flex-col sm:gap-3">
                <div className="flex flex-col gap-3">
                  <ControlGroup title={t('book.photoFit.shape')} value={preset.shape && t(`book.photoFit.shapes.${preset.shape}`)} className="flex gap-2">
                    {FIT_SHAPES.map(({ id }) => (
                      <PictureTile key={id} testId={`fit-shape-${id}`} label={t(`book.photoFit.shapes.${id}`)} on={preset.shape === id} tint={COVER_TINT} touch={false} picture={<ShapePicture shape={id} />} onPick={() => resize({ shape: id })} />
                    ))}
                  </ControlGroup>
                  <ControlGroup title={t('book.photoFit.size')} value={preset.size && t(`book.photoFit.sizes.${preset.size}`)} className="flex gap-2">
                    {FIT_SIZES.map(({ id }) => (
                      <PictureTile key={id} testId={`fit-size-${id}`} label={t(`book.photoFit.sizes.${id}`)} on={preset.size === id} tint={COVER_TINT} touch={false} picture={<SizePicture size={id} ratio={frameRatio} />} onPick={() => resize({ size: id })} />
                    ))}
                  </ControlGroup>
                </div>
                <PagePreview box={box} />
              </div>
            ) : (
              <>
                {items.length > 1 && (
                  <div className="flex items-center gap-2 text-xs font-medium text-[var(--book-ink-2)]">
                    <button type="button" data-testid="fit-previous" aria-label={t('book.photoFit.previous')} onClick={() => step(-1)} className={SQUARE_CHIP}>
                      <ChevronLeft aria-hidden="true" width={16} height={16} />
                    </button>
                    <span aria-live="polite" className="flex-1 text-center">{t('book.photoFit.position', { number: index + 1, total: items.length })}</span>
                    <button type="button" data-testid="fit-next" aria-label={t('book.photoFit.next')} onClick={() => step(1)} className={SQUARE_CHIP}>
                      <ChevronRight aria-hidden="true" width={16} height={16} />
                    </button>
                  </div>
                )}
                <p className="m-0 text-xs leading-[1.4] text-[var(--book-ink-3)]">{t(cover ? 'book.photoFit.coverNote' : 'book.photoFit.galleryNote')}</p>
              </>
            )}
          </div>
        </div>
        <div data-testid="fit-status" className="mt-3 min-h-14 text-[13px] leading-[1.4] text-[var(--ink-muted)] sm:min-h-10">
          {upload === 'failed' ? (
            <div role="alert" className="flex items-center gap-2 rounded-[var(--radius-control)] bg-[var(--danger-soft)] px-3 py-2 text-[var(--danger-ink)]">
              <CircleAlert aria-hidden="true" className="size-4 flex-none" />
              <span className="flex-1">{t('book.photoFit.failed')}</span>
              <Button variant="secondary" size="sm" onClick={onRetry}>{t('book.photoFit.retry')}</Button>
            </div>
          ) : upload === 'busy' ? (
            <div role="status" className="flex items-center gap-2">
              <LoaderCircle aria-hidden="true" className="size-4 flex-none animate-spin motion-reduce:animate-none" />
              {t('book.photoFit.uploadHint')}
            </div>
          ) : blurry ? (
            <div role="status" data-testid="fit-blurry" className="flex items-center gap-2 rounded-[var(--radius-control)] bg-[var(--walk-accent-soft)] px-3 py-2 text-[var(--warning-ink)]">
              <TriangleAlert aria-hidden="true" className="size-4 flex-none" />
              {t(box ? 'book.photoFit.blurry' : 'book.photoFit.blurryTile')}
            </div>
          ) : (
            <>
              <span className="hidden pointer-coarse:inline">{t('book.photoFit.hintTouch')}</span>
              <span className="pointer-coarse:hidden">{t('book.photoFit.hintMouse')}</span>
            </>
          )}
        </div>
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
