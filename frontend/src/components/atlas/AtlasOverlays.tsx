import { Minus, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, IconButton } from '@/components/ui';
import type { AtlasCountryDto } from '@/lib/types';
import { cn } from '@/lib/utils';
import { countryStampAngle, formatVisitDateRange, getCountryName } from './atlasMath';

export interface OverlayUnderFoilPin {
  code: string;
  x: number;
  y: number;
  canScratch: boolean;
  screenWidth: number;
}

export interface OverlayStampPin {
  code: string;
  x: number;
  y: number;
  screenWidth: number;
}

export interface AtlasOverlaysProps {
  countriesByCode: ReadonlyMap<string, AtlasCountryDto>;
  underFoilPins: readonly OverlayUnderFoilPin[];
  stampPins: readonly OverlayStampPin[];
  activeScratchableCode: string | null;
  activeProgress: number;
  justRevealedCode: string | null;
  usingFallbackStyle: boolean;
  locale: string;
  reducedMotion: boolean;
  onFlyToCountry: (code: string) => void;
  onRevealCountry: (code: string) => void;
  onOpenJournal: (tripId?: string) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
}

const STAMP_MIN_SCREEN_WIDTH = 76;
const STAMP_MIN_SCALE = 0.72;
const STAMP_MAX_SCALE = 1.05;
const STAMP_REFERENCE_WIDTH = 170;

const OVERLAY_KEYFRAMES_CSS = `
@media (prefers-reduced-motion: no-preference) {
  @keyframes atlas-waiting-pulse {
    0% {
      transform: scale(0.95);
      opacity: 0.7;
    }
    70% {
      transform: scale(2.15);
      opacity: 0;
    }
    100% {
      transform: scale(2.15);
      opacity: 0;
    }
  }

  @keyframes atlas-stamp-land {
    0% {
      transform: scale(1.18);
      opacity: 0.85;
    }
    100% {
      transform: scale(1);
      opacity: 1;
    }
  }
}
`;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function AtlasOverlays({
  countriesByCode,
  underFoilPins,
  stampPins,
  activeScratchableCode,
  activeProgress,
  justRevealedCode,
  usingFallbackStyle,
  locale,
  reducedMotion,
  onFlyToCountry,
  onRevealCountry,
  onOpenJournal,
  onZoomIn,
  onZoomOut,
}: AtlasOverlaysProps) {
  const { t } = useTranslation();

  const waitingPins = underFoilPins.filter((pin) => !pin.canScratch);
  const visibleStamps = stampPins.filter((pin) => pin.screenWidth >= STAMP_MIN_SCREEN_WIDTH);

  const clampedProgress = clamp(Number.isFinite(activeProgress) ? activeProgress : 0, 0, 1);
  const progressPercent = Math.round(clampedProgress * 100);
  const activeCountryName = activeScratchableCode
    ? getCountryName(activeScratchableCode, locale)
    : '';

  const revealedAnnouncement = justRevealedCode
    ? t('atlas.revealedAnnouncement', {
        country: getCountryName(justRevealedCode, locale),
        defaultValue: '{{country}} revealed',
      })
    : '';

  return (
    <>
      <style>{OVERLAY_KEYFRAMES_CSS}</style>

      {/* Polite screen-reader live region, kept mounted so announcements always fire */}
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {revealedAnnouncement}
      </div>

      {/* Map-plane pins and passport stamps */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden z-10">
        {/* Pulsing waiting circles for UnderFoil countries below scratchable zoom */}
        {waitingPins.map((pin) => {
          const countryName = getCountryName(pin.code, locale);
          return (
            <button
              key={`waiting-${pin.code}`}
              type="button"
              onClick={() => onFlyToCountry(pin.code)}
              aria-label={t('atlas.flyToCountry', {
                country: countryName,
                defaultValue: 'Fly to {{country}}',
              })}
              style={{
                transform: `translate3d(${pin.x}px, ${pin.y}px, 0) translate(-50%, -50%)`,
              }}
              className={cn(
                'pointer-events-auto group absolute top-0 left-0',
                'min-h-[44px] min-w-[44px] px-1 py-1',
                'inline-flex flex-col items-center justify-center gap-1',
                'bg-transparent border-0 rounded-[var(--radius-control)] cursor-pointer select-none'
              )}
            >
              <span className="relative inline-flex items-center justify-center h-4 w-4">
                {!reducedMotion && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 rounded-full bg-[#DCAD42]/65"
                    style={{
                      animation: 'atlas-waiting-pulse 2.2s var(--ease-out) infinite',
                    }}
                  />
                )}
                <span
                  aria-hidden="true"
                  className={cn(
                    'relative h-3.5 w-3.5 rounded-full bg-[#8C5C0E]',
                    'ring-[2.5px] ring-[var(--surface)] shadow-sm',
                    'transition-transform duration-150 ease-[var(--ease-out)]',
                    'group-hover:scale-110 group-active:scale-95'
                  )}
                />
              </span>
              <span
                className={cn(
                  'px-2 py-0.5 rounded-[var(--radius-pill)]',
                  'bg-[var(--surface)]/95 text-[var(--ink-primary)]',
                  'border border-transparent shadow-[var(--elevation-card)]',
                  'text-[11px] font-semibold leading-tight whitespace-nowrap',
                  'transition-colors duration-150 ease-[var(--ease-out)]',
                  'group-hover:bg-[var(--surface-elevated)]'
                )}
              >
                {countryName}
              </span>
            </button>
          );
        })}

        {/* Tilted vintage passport stamps for Scratched countries above width threshold */}
        {visibleStamps.map((pin) => {
          const countryDto = countriesByCode.get(pin.code);
          const firstVisit = countryDto?.firstVisit ?? null;
          const countryName = getCountryName(pin.code, locale);
          const dateRange = firstVisit
            ? formatVisitDateRange(firstVisit.startDate, firstVisit.endDate, locale)
            : '';
          const angle = countryStampAngle(pin.code);
          const scale = clamp(
            pin.screenWidth / STAMP_REFERENCE_WIDTH,
            STAMP_MIN_SCALE,
            STAMP_MAX_SCALE
          );
          const isJustRevealed = justRevealedCode === pin.code && !reducedMotion;

          return (
            <button
              key={`stamp-${pin.code}`}
              type="button"
              onClick={() => onOpenJournal(firstVisit?.tripId)}
              aria-label={t('atlas.openJournalFor', {
                country: countryName,
                defaultValue: 'Open {{country}} in journal',
              })}
              style={{
                transform: `translate3d(${pin.x}px, ${pin.y}px, 0) translate(-50%, -50%) rotate(${angle}deg) scale(${scale})`,
              }}
              className={cn(
                'pointer-events-auto group absolute top-0 left-0 p-0 border-0 bg-transparent',
                'rounded-[7px] cursor-pointer select-none'
              )}
            >
              <span
                style={
                  isJustRevealed
                    ? { animation: 'atlas-stamp-land 220ms var(--ease-out) both' }
                    : undefined
                }
                className={cn(
                  'block rounded-[6px] p-[3px]',
                  'bg-[var(--atlas-stamp-bg)] backdrop-blur-[2px]',
                  'border border-[var(--atlas-stamp-border)] text-[var(--route-ink)] shadow-sm',
                  'transition-[transform,box-shadow] duration-150 ease-[var(--ease-out)]',
                  'group-hover:shadow-md group-active:scale-[0.97]'
                )}
              >
                <span className="block rounded-[4px] border border-[var(--route-primary)]/30 px-2 py-1 text-center">
                  <span className="block text-[9px] font-medium tracking-[0.06em] uppercase leading-tight opacity-80 whitespace-nowrap">
                    {t('atlas.firstVisit', { defaultValue: 'First visit' })}
                  </span>
                  <span className="block text-[13px] font-semibold leading-tight text-[var(--ink-primary)] whitespace-nowrap mt-0.5">
                    {countryName}
                  </span>
                  {dateRange && (
                    <span className="block text-[10px] font-numeric tabular-nums leading-tight opacity-85 whitespace-nowrap mt-0.5">
                      {dateRange}
                    </span>
                  )}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {/* Compact bottom scratch progress pill (above coin/legend on <md; centered at bottom on md+) */}
      {activeScratchableCode && (
        <div
          className={cn(
            'pointer-events-none absolute z-20 flex justify-center',
            'bottom-[92px] sm:bottom-[108px] inset-x-3',
            'md:bottom-4 md:inset-x-auto md:left-1/2 md:-translate-x-1/2 md:max-w-[calc(100vw-360px)]'
          )}
        >
          <div
            data-testid="atlas-scratch-progress-pill"
            className={cn(
              'pointer-events-auto inline-flex items-center gap-2 max-w-full overflow-hidden',
              'bg-[var(--surface)]/95 backdrop-blur-sm border border-[var(--border-subtle)]/70',
              'rounded-[var(--radius-pill)] shadow-[var(--elevation-popover)]',
              'px-2.5 py-1.5'
            )}
          >
            <span className="font-semibold text-xs text-[var(--ink-primary)] min-w-0 shrink truncate max-w-[100px] sm:max-w-[140px]">
              {activeCountryName}
            </span>
            <div
              role="progressbar"
              aria-label={activeCountryName}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progressPercent}
              className="w-16 sm:w-20 h-1.5 rounded-full bg-[var(--surface-inset)] overflow-hidden shrink-0"
            >
              <div
                className={cn(
                  'h-full rounded-full',
                  reducedMotion
                    ? 'transition-none'
                    : 'transition-[width] duration-120 ease-[var(--ease-out)]'
                )}
                style={{
                  width: `${progressPercent}%`,
                  backgroundImage: 'linear-gradient(90deg, #DCAD42 0%, var(--route-primary) 100%)',
                }}
              />
            </div>
            <span className="text-[11px] font-numeric tabular-nums font-medium text-[var(--ink-muted)] w-7 text-end shrink-0">
              {progressPercent}%
            </span>
            <Button
              variant="secondary"
              size="sm"
              className="h-7 sm:h-7 coarse:h-8 px-2.5 text-xs rounded-[var(--radius-pill)] shrink-0"
              onClick={() => onRevealCountry(activeScratchableCode)}
            >
              {t('atlas.revealForMe', { defaultValue: 'Reveal for me' })}
            </Button>
          </div>
        </div>
      )}

      {/* Right-side rail: zoom buttons sit top-right on <md and stack cleanly above legend on md+ */}
      <div
        className={cn(
          'pointer-events-none absolute z-20 flex flex-col items-end gap-2',
          'top-3 bottom-3 end-3 justify-between',
          'sm:top-5 sm:bottom-5 sm:end-5',
          'md:top-auto md:bottom-5 md:end-5 md:justify-end'
        )}
      >
        <div className="pointer-events-auto flex flex-col items-end gap-2">
          {usingFallbackStyle && (
            <div
              className={cn(
                'rounded-[var(--radius-pill)] bg-[var(--surface)]/90 backdrop-blur-sm',
                'border border-transparent shadow-[var(--elevation-card)]',
                'px-2.5 py-1 text-[11px] font-medium text-[var(--ink-muted)]'
              )}
            >
              {t('atlas.outlineMode', { defaultValue: 'Outline globe' })}
            </div>
          )}

          <div
            className={cn(
              'flex flex-col rounded-[var(--radius-card)] overflow-hidden',
              'bg-[var(--surface)]/95 backdrop-blur-sm border border-transparent',
              'shadow-[var(--elevation-popover)] divide-y divide-[var(--border-subtle)]'
            )}
          >
            <IconButton
              variant="secondary"
              aria-label={t('atlas.zoomIn', { defaultValue: 'Zoom in' })}
              onClick={onZoomIn}
              className="rounded-none border-0 shadow-none bg-transparent h-9 w-9 text-[var(--ink-primary)]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
            </IconButton>
            <IconButton
              variant="secondary"
              aria-label={t('atlas.zoomOut', { defaultValue: 'Zoom out' })}
              onClick={onZoomOut}
              className="rounded-none border-0 shadow-none bg-transparent h-9 w-9 text-[var(--ink-primary)]"
            >
              <Minus className="h-4 w-4" aria-hidden="true" />
            </IconButton>
          </div>
        </div>

        <div
          className={cn(
            'pointer-events-auto bg-[var(--surface)]/95 backdrop-blur-sm border border-transparent',
            'rounded-[var(--radius-card)] shadow-[var(--elevation-popover)]',
            'px-2 py-1.5 sm:px-3 sm:py-2 text-[11px] sm:text-xs text-[var(--ink-secondary)]'
          )}
        >
          <ul className="m-0 p-0 list-none space-y-1 sm:space-y-1.5">
            <li className="flex items-center gap-1.5 sm:gap-2 whitespace-nowrap">
              <span
                aria-hidden="true"
                className="h-3 w-3.5 rounded-[3px] bg-[var(--route-primary)] shrink-0"
              />
              <span>{t('atlas.legendScratched', { defaultValue: 'Scratched' })}</span>
            </li>
            <li className="flex items-center gap-1.5 sm:gap-2 whitespace-nowrap">
              <span
                aria-hidden="true"
                className="h-3 w-3.5 rounded-[3px] border border-[#8C5C0E]/80 shrink-0"
                style={{
                  backgroundImage:
                    'linear-gradient(135deg, #F8E196 0%, #DCAD42 48%, #B88420 74%, #F2D67B 100%)',
                }}
              />
              <span>{t('atlas.legendUnderFoil', { defaultValue: 'Under foil' })}</span>
            </li>
            <li className="flex items-center gap-1.5 sm:gap-2 whitespace-nowrap">
              <span
                aria-hidden="true"
                className="h-3 w-3.5 rounded-[3px] border border-dashed border-[var(--ink-secondary)] bg-transparent shrink-0"
              />
              <span>{t('atlas.legendPlanned', { defaultValue: 'Trip planned' })}</span>
            </li>
          </ul>
        </div>
      </div>
    </>
  );
}
