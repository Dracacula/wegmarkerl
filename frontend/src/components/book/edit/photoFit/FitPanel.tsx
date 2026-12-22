import type { CSSProperties } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { COVER_TINT } from '../../config/elementTint';
import { FIT_SHAPES, FIT_SIZES, type FitShape, type FitSize } from '../../config/photoFit';
import { PAGE_RATIO } from '../../config/stage';
import type { ElementRect } from '../../domain/geometry';
import { presetOf } from '../../domain/photoFit';
import { ControlGroup, PictureTile } from '../TrayControls';
import { SQUARE_CHIP, ZoomControl } from '../ZoomControl';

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

interface Props {
  zoom: number;
  onZoom(zoom: number): void;
  onReset(): void;
  /** Where the photo lands on the page; absent where the place sets shape and size. */
  box?: ElementRect;
  frameRatio: number;
  onResize(change: { shape: FitShape } | { size: FitSize }): void;
  index: number;
  total: number;
  onStep(by: number): void;
  /** The photo goes into a cover's window. */
  cover: boolean;
}

/** Zoom, then the frame's shape and size, or the way through a gallery's photos. */
export function FitPanel({ zoom, onZoom, onReset, box, frameRatio, onResize, index, total, onStep, cover }: Props) {
  const { t } = useTranslation();
  const preset = box ? presetOf(box) : {};
  return (
    <div className="flex flex-col gap-3 border-t border-[var(--book-rule)] bg-[var(--book-tray)] p-3 text-[var(--book-ink)] sm:w-[262px] sm:flex-none sm:border-l sm:border-t-0 sm:p-4">
      <ZoomControl zoom={zoom} onZoom={onZoom} onReset={onReset} />
      {box ? (
        <div className="flex gap-4 sm:flex-col sm:gap-3">
          <div className="flex flex-col gap-3">
            <ControlGroup title={t('book.photoFit.shape')} value={preset.shape && t(`book.photoFit.shapes.${preset.shape}`)} layout="tiles">
              {FIT_SHAPES.map(({ id }) => (
                <PictureTile key={id} testId={`fit-shape-${id}`} label={t(`book.photoFit.shapes.${id}`)} on={preset.shape === id} tint={COVER_TINT} touch={false} picture={<ShapePicture shape={id} />} onPick={() => onResize({ shape: id })} />
              ))}
            </ControlGroup>
            <ControlGroup title={t('book.photoFit.size')} value={preset.size && t(`book.photoFit.sizes.${preset.size}`)} layout="tiles">
              {FIT_SIZES.map(({ id }) => (
                <PictureTile key={id} testId={`fit-size-${id}`} label={t(`book.photoFit.sizes.${id}`)} on={preset.size === id} tint={COVER_TINT} touch={false} picture={<SizePicture size={id} ratio={frameRatio} />} onPick={() => onResize({ size: id })} />
              ))}
            </ControlGroup>
          </div>
          <PagePreview box={box} />
        </div>
      ) : (
        <>
          {total > 1 && (
            <div className="flex items-center gap-2 text-xs font-medium text-[var(--book-ink-2)]">
              <button type="button" data-testid="fit-previous" aria-label={t('book.photoFit.previous')} onClick={() => onStep(-1)} className={SQUARE_CHIP}>
                <ChevronLeft aria-hidden="true" width={16} height={16} />
              </button>
              <span aria-live="polite" className="flex-1 text-center">{t('book.photoFit.position', { number: index + 1, total })}</span>
              <button type="button" data-testid="fit-next" aria-label={t('book.photoFit.next')} onClick={() => onStep(1)} className={SQUARE_CHIP}>
                <ChevronRight aria-hidden="true" width={16} height={16} />
              </button>
            </div>
          )}
          <p className="m-0 text-xs leading-[1.4] text-[var(--book-ink-3)]">{t(cover ? 'book.photoFit.coverNote' : 'book.photoFit.galleryNote')}</p>
        </>
      )}
    </div>
  );
}
