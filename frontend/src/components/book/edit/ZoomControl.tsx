import type { CSSProperties } from 'react';
import { RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PHOTO_FIT } from '../config/photoFit';

const CHIP =
  'relative inline-flex flex-none cursor-pointer items-center justify-center rounded-md border-0 bg-[var(--book-pop)] text-xs font-medium text-[var(--book-ink)] shadow-[0_0_0_1px_var(--book-rule-strong)] outline-offset-2 focus-visible:outline-2 focus-visible:outline-[var(--book-focus)] disabled:cursor-default disabled:opacity-40';
export const SQUARE_CHIP = `${CHIP} size-11 p-0 sm:size-8 pointer-coarse:size-11`;

export function ZoomControl({ zoom, onZoom, onReset }: { zoom: number; onZoom(zoom: number): void; onReset(): void }) {
  const { t, i18n } = useTranslation();
  const { minZoom, maxZoom, sliderStep, buttonStep } = PHOTO_FIT;
  const shown = `${zoom.toLocaleString(i18n.language, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}×`;
  const fill = { '--fill': `${((zoom - minZoom) / (maxZoom - minZoom)) * 100}%` } as CSSProperties;
  return (
    <div role="group" aria-label={t('book.photoFit.zoom')} className="flex min-w-0 flex-col gap-1.5">
      <span className="flex items-center gap-1 text-[11px] font-medium leading-[11px] text-[var(--book-ink-3)]">
        {t('book.photoFit.zoom')}
        <b className="font-numeric text-xs font-medium leading-[11px] text-[var(--book-ink-2)]">{shown}</b>
        <button type="button" data-testid="fit-reset" onClick={onReset} className={`${CHIP} ml-auto min-h-7 gap-1.5 px-[9px] py-1 pointer-coarse:after:absolute pointer-coarse:after:-inset-y-2 pointer-coarse:after:inset-x-0`}>
          <RotateCcw aria-hidden="true" width={14} height={14} />
          {t('book.photoFit.reset')}
        </button>
      </span>
      <div className="flex items-center gap-2">
        <button type="button" data-testid="fit-zoom-out" aria-label={t('book.photoFit.zoomOut')} disabled={zoom <= minZoom} onClick={() => onZoom(zoom - buttonStep)} className={SQUARE_CHIP}>
          <ZoomOut aria-hidden="true" width={16} height={16} />
        </button>
        <input type="range" data-testid="fit-zoom" className="book-zoom-slider min-w-0 flex-1" min={minZoom} max={maxZoom} step={sliderStep} value={zoom} aria-label={t('book.photoFit.zoom')} aria-valuetext={shown} onChange={(e) => onZoom(Number(e.target.value))} style={fill} />
        <button type="button" data-testid="fit-zoom-in" aria-label={t('book.photoFit.zoomIn')} disabled={zoom >= maxZoom} onClick={() => onZoom(zoom + buttonStep)} className={SQUARE_CHIP}>
          <ZoomIn aria-hidden="true" width={16} height={16} />
        </button>
      </div>
    </div>
  );
}
