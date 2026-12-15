import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { Compass, Globe2, ImagePlus, Pencil } from 'lucide-react';
import { Button } from '@/components/ui';
import { api } from '@/lib/api';
import type { JournalImageDto, JournalTripDto } from '@/lib/types';
import { cn } from '@/lib/utils';
import {
  countryStampAngle,
  formatVisitDateRange,
  getCountryName,
} from './atlasMath';
import type { CountriesDataset } from './countriesData';
import {
  MAX_JOURNAL_NOTE_LENGTH,
  computeJournalYearRange,
  findTripFirstPageIndex,
  formatJournalCountryList,
  getFirstUnderFoilCountry,
  getStoryStops,
  isTripUnderFoil,
  splitJournalNote,
  type JournalPage,
} from './journalPagination';
import {
  drawJournalMapPlate,
  drawUnderFoilPageSheet,
} from './journalPlateRenderer';
import type { JournalSaveStatus } from './useJournal';

const POLAROID_ANGLES = [-2.2, 1.7, -1.3] as const;

export interface JournalPageContentProps {
  page: JournalPage;
  trips: readonly JournalTripDto[];
  pages: readonly JournalPage[];
  dataset: CountriesDataset;
  scratchedCount: number;
  isDark: boolean;
  locale: string;
  single: boolean;
  renderScale?: number;
  isInteractive: boolean;
  draftNotes: ReadonlyMap<string, string>;
  saveStatusByTrip: ReadonlyMap<string, JournalSaveStatus>;
  uploadingTripId: string | null;
  onNoteChange: (tripId: string, text: string) => void;
  onNoteBlur: (tripId: string) => void;
  onRetrySave: (tripId: string) => void;
  onOpenNoteSheet: (tripId: string) => void;
  onSelectTrip: (tripId: string) => void;
  onScratchCountry: (code: string) => void;
  onUploadPhotos: (tripId: string, files: File[]) => void;
  onOpenLightbox: (image: JournalImageDto, tripTitle: string) => void;
  onBackToMap: () => void;
  shouldSuppressClick: () => boolean;
}

function SaveStatusBadge({
  status,
  onRetry,
  shouldSuppressClick,
}: {
  status: JournalSaveStatus | undefined;
  onRetry?: () => void;
  shouldSuppressClick?: () => boolean;
}) {
  const { t } = useTranslation();
  if (!status || status === 'idle') return null;
  if (status === 'saving') {
    return (
      <span className="text-[11px] font-medium text-[var(--ink-muted)]">
        {t('atlas.journal.saving')}
      </span>
    );
  }
  if (status === 'saved') {
    return (
      <span className="text-[11px] font-medium text-[var(--route-ink)]">
        {t('atlas.journal.saved')}
      </span>
    );
  }
  if (onRetry) {
    return (
      <button
        type="button"
        onClick={() => {
          if (shouldSuppressClick?.()) return;
          onRetry();
        }}
        className="text-[11px] font-semibold text-[var(--danger-ink)] hover:underline cursor-pointer"
      >
        {t('atlas.retry')}
      </button>
    );
  }
  return (
    <span className="text-[11px] font-medium text-[var(--danger-ink)]">
      {t('atlas.retry')}
    </span>
  );
}

function TitlePageBody({
  trips,
  scratchedCount,
  single,
  isInteractive,
  onBackToMap,
  shouldSuppressClick,
}: {
  trips: readonly JournalTripDto[];
  scratchedCount: number;
  single: boolean;
  isInteractive: boolean;
  onBackToMap: () => void;
  shouldSuppressClick: () => boolean;
}) {
  const { t } = useTranslation();
  const yearRange = useMemo(() => computeJournalYearRange(trips), [trips]);

  const yearLabel = yearRange
    ? yearRange.minYear === yearRange.maxYear
      ? String(yearRange.minYear)
      : t('atlas.journal.yearRange', {
          start: yearRange.minYear,
          end: yearRange.maxYear,
        })
    : null;

  return (
    <div
      className={cn(
        'h-full flex flex-col items-center justify-center text-center',
        single ? 'px-6 py-8' : 'px-10 py-12'
      )}
    >
      <div
        className={cn(
          'rounded-[var(--radius-card)] bg-[var(--route-primary)] text-[var(--ink-inverse)] inline-flex items-center justify-center shadow-sm mb-5',
          single ? 'h-12 w-12' : 'h-14 w-14'
        )}
        aria-hidden="true"
      >
        <Compass className={single ? 'h-6 w-6' : 'h-7 w-7'} />
      </div>

      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[var(--route-ink)] mb-2">
        {t('app.name')}
      </p>

      <h1
        className={cn(
          'font-semibold tracking-tight text-[var(--ink-primary)]',
          single ? 'text-2xl' : 'text-[30px] leading-tight'
        )}
      >
        {t('atlas.journal.title')}
      </h1>

      <div
        className="w-16 h-px bg-[var(--border-strong)] my-5"
        aria-hidden="true"
      />

      {trips.length === 0 ? (
        <div className="space-y-3 max-w-[260px]">
          <p className="text-sm font-medium text-[var(--ink-primary)]">
            {t('atlas.journal.emptyTitle')}
          </p>
          <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
            {t('atlas.journal.emptyDescription')}
          </p>
          {isInteractive && (
            <div className="pt-2">
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  if (shouldSuppressClick()) return;
                  onBackToMap();
                }}
              >
                <Globe2 className="h-4 w-4" aria-hidden="true" />
                <span>{t('atlas.backToMap')}</span>
              </Button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-sm font-medium text-[var(--ink-secondary)] font-numeric tabular-nums">
            {t('atlas.journal.tripCount', { count: trips.length })}
            <span className="mx-2 text-[var(--ink-faint)]" aria-hidden="true">
              ·
            </span>
            {t('atlas.journal.scratchedCount', { count: scratchedCount })}
          </p>
          {yearLabel && (
            <p className="text-base font-semibold tracking-wide text-[var(--ink-muted)] font-numeric tabular-nums">
              {yearLabel}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function TocPageBody({
  trips,
  pages,
  locale,
  single,
  isInteractive,
  onSelectTrip,
  shouldSuppressClick,
}: {
  trips: readonly JournalTripDto[];
  pages: readonly JournalPage[];
  locale: string;
  single: boolean;
  isInteractive: boolean;
  onSelectTrip: (tripId: string) => void;
  shouldSuppressClick: () => boolean;
}) {
  const { t } = useTranslation();

  return (
    <div
      className={cn(
        'h-full flex flex-col',
        single ? 'px-5 pt-6 pb-10' : 'px-8 pt-8 pb-12'
      )}
    >
      <div className="shrink-0 mb-4">
        <h2
          className={cn(
            'font-semibold tracking-tight text-[var(--ink-primary)]',
            single ? 'text-lg' : 'text-xl'
          )}
        >
          {t('atlas.journal.contentsHeading')}
        </h2>
        <p className="text-xs text-[var(--ink-muted)] mt-1">
          {t('atlas.journal.contentsSubtitle')}
        </p>
      </div>

      {trips.length === 0 ? (
        <p className="text-xs text-[var(--ink-muted)] mt-4">
          {t('atlas.journal.contentsEmpty')}
        </p>
      ) : (
        <ol className="flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-1.5 pr-1">
          {trips.map((trip) => {
            const firstIdx = findTripFirstPageIndex(pages, trip.tripId);
            const pageNum = firstIdx >= 0 ? firstIdx + 1 : 3;
            const underFoil = isTripUnderFoil(trip);
            const dateRange = formatVisitDateRange(
              trip.startDate,
              trip.endDate,
              locale
            );

            const rowContent = (
              <>
                <span className="min-w-0 flex items-baseline gap-2 truncate">
                  <span
                    className={cn(
                      'truncate text-sm',
                      underFoil
                        ? 'journal-gold-strip'
                        : 'font-medium text-[var(--ink-primary)]'
                    )}
                  >
                    {trip.title}
                  </span>
                  {!single && dateRange && (
                    <span className="shrink-0 text-[11px] text-[var(--ink-muted)] font-numeric tabular-nums">
                      {dateRange}
                    </span>
                  )}
                </span>
                <span
                  className="flex-1 min-w-3 border-b border-dotted border-[var(--ink-faint)]/60 mx-2 self-end mb-1"
                  aria-hidden="true"
                />
                <span className="shrink-0 text-xs font-semibold text-[var(--ink-secondary)] font-numeric tabular-nums">
                  {pageNum}
                </span>
              </>
            );

            return (
              <li key={trip.tripId}>
                {isInteractive ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (shouldSuppressClick()) return;
                      onSelectTrip(trip.tripId);
                    }}
                    className="w-full flex items-center text-left py-1.5 px-1.5 -mx-1.5 rounded-[var(--radius-inner)] atlas-interactive cursor-pointer"
                  >
                    {rowContent}
                  </button>
                ) : (
                  <div className="w-full flex items-center text-left py-1.5 px-1.5 -mx-1.5">
                    {rowContent}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

function MapPageBody({
  trip,
  dataset,
  isDark,
  locale,
  single,
  renderScale,
}: {
  trip: JournalTripDto;
  dataset: CountriesDataset;
  isDark: boolean;
  locale: string;
  single: boolean;
  renderScale: number;
}) {
  const { t } = useTranslation();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const countryNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of trip.countries) {
      map.set(c.code, getCountryName(c.code, locale));
    }
    return map;
  }, [trip.countries, locale]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const draw = () => {
      drawJournalMapPlate(canvas, { dataset, trip, isDark, countryNames, renderScale });
    };
    draw();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [dataset, trip, isDark, single, countryNames, renderScale]);

  const countryCaption = useMemo(
    () =>
      formatJournalCountryList(
        trip.countries.map((c) => c.code),
        locale
      ),
    [trip.countries, locale]
  );

  const dateRange = useMemo(
    () => formatVisitDateRange(trip.startDate, trip.endDate, locale),
    [trip.startDate, trip.endDate, locale]
  );

  return (
    <div
      className={cn(
        'h-full flex flex-col justify-center',
        single ? 'px-5 pt-7 pb-10' : 'px-8 pt-9 pb-12'
      )}
    >
      <div className="relative">
        <div className="journal-plate-wrap">
          <canvas
            ref={canvasRef}
            width={single ? 296 : 396}
            height={single ? 248 : 340}
            aria-label={t('atlas.journal.mapCanvasAria', { trip: trip.title })}
            className={cn(
              'block w-full',
              single ? 'aspect-[6/5] max-h-[55dvh]' : 'h-[340px]'
            )}
          />
        </div>

        {/* Overlapping tilted stamps in lower-right corner */}
        <div
          className={cn(
            'absolute flex flex-wrap-reverse justify-end items-end gap-1.5 max-w-[82%] pointer-events-none z-[3]',
            single ? '-bottom-4 right-1' : '-bottom-5 right-2'
          )}
        >
          {trip.countries.map((country, idx) => {
            const angle = countryStampAngle(country.code);
            const name = getCountryName(country.code, locale);
            const inkColor =
              idx % 2 === 0 ? 'var(--route-ink)' : 'var(--walk-ink)';

            if (country.isFirstVisit) {
              return (
                <div
                  key={country.code}
                  data-stamp-kind="first"
                  data-country-code={country.code}
                  className="journal-stamp-first"
                  style={{
                    color: inkColor,
                    transform: `rotate(${angle.toFixed(1)}deg)`,
                  }}
                >
                  <span className="text-[9px] font-bold uppercase tracking-[0.14em]">
                    {t('atlas.firstVisit')}
                  </span>
                  <span
                    className={cn(
                      'font-semibold tracking-tight mt-0.5',
                      single ? 'text-xs' : 'text-[13px]'
                    )}
                  >
                    {name}
                  </span>
                  {dateRange && (
                    <span className="text-[10px] font-numeric tabular-nums opacity-85 mt-0.5">
                      {dateRange}
                    </span>
                  )}
                </div>
              );
            }

            return (
              <div
                key={country.code}
                data-stamp-kind="repeat"
                data-country-code={country.code}
                className="journal-stamp-repeat"
                style={{
                  color: inkColor,
                  transform: `rotate(${angle.toFixed(1)}deg)`,
                }}
              >
                <span className="text-[11px] font-semibold tracking-tight">
                  {name}
                </span>
                {dateRange && (
                  <span className="text-[9px] font-numeric tabular-nums opacity-85">
                    {dateRange}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {countryCaption && (
        <p
          className={cn(
            'text-center text-xs font-medium text-[var(--ink-secondary)] mt-8 px-2',
            single && 'mt-6 text-[11px]'
          )}
        >
          {countryCaption}
        </p>
      )}
    </div>
  );
}

function StoryPageBody({
  trip,
  locale,
  single,
  isInteractive,
  noteText,
  saveStatus,
  isUploading,
  onNoteChange,
  onNoteBlur,
  onRetrySave,
  onOpenNoteSheet,
  onUploadPhotos,
  shouldSuppressClick,
}: {
  trip: JournalTripDto;
  locale: string;
  single: boolean;
  isInteractive: boolean;
  noteText: string;
  saveStatus: JournalSaveStatus | undefined;
  isUploading: boolean;
  onNoteChange: (tripId: string, text: string) => void;
  onNoteBlur: (tripId: string) => void;
  onRetrySave: (tripId: string) => void;
  onOpenNoteSheet: (tripId: string) => void;
  onUploadPhotos: (tripId: string, files: File[]) => void;
  shouldSuppressClick: () => boolean;
}) {
  const { t } = useTranslation();
  const [focusedInPlace, setFocusedInPlace] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stopsSlice = useMemo(() => getStoryStops(trip.stops), [trip.stops]);
  const split = useMemo(
    () => splitJournalNote(noteText, trip.stops.length, single),
    [noteText, trip.stops.length, single]
  );
  const dateRange = useMemo(
    () => formatVisitDateRange(trip.startDate, trip.endDate, locale),
    [trip.startDate, trip.endDate, locale]
  );

  // Reset in-place focus flag if trip changes
  useEffect(() => {
    setFocusedInPlace(false);
  }, [trip.tripId]);

  const showDirectTextarea = isInteractive && (!split.hasOverflow || focusedInPlace);
  const showFirstPhotoButton =
    isInteractive && trip.images.length === 0 && trip.canUploadPhotos;

  return (
    <div
      className={cn(
        'h-full flex flex-col',
        single ? 'px-5 pt-5 pb-9' : 'px-8 pt-7 pb-11'
      )}
    >
      <div className="shrink-0">
        <h2
          className={cn(
            'font-semibold tracking-tight text-[var(--ink-primary)] truncate',
            single ? 'text-base' : 'text-xl'
          )}
        >
          {trip.title}
        </h2>
        {dateRange && (
          <p className="text-xs text-[var(--ink-muted)] font-numeric tabular-nums mt-0.5">
            {dateRange}
          </p>
        )}
      </div>

      {stopsSlice.visible.length > 0 && (
        <ul
          className={cn(
            'shrink-0 relative space-y-1 pl-4',
            single ? 'mt-2.5 mb-2.5' : 'mt-4 mb-4'
          )}
        >
          <span
            aria-hidden="true"
            className="absolute left-[5px] top-2 bottom-2 w-px bg-[var(--route-primary)]/35"
          />
          {stopsSlice.visible.map((stop, idx) => {
            const countryLabel = stop.countryCode
              ? getCountryName(stop.countryCode, locale)
              : '';
            return (
              <li
                key={`${stop.title}-${idx}`}
                className="relative flex items-baseline justify-between gap-2 text-xs leading-5"
              >
                <span
                  aria-hidden="true"
                  className="absolute -left-[13px] top-[6px] h-[6px] w-[6px] rounded-full bg-[var(--route-primary)]"
                />
                <span className="font-medium text-[var(--ink-primary)] truncate">
                  {stop.title}
                </span>
                {countryLabel && (
                  <span className="shrink-0 text-[11px] text-[var(--ink-muted)]">
                    {countryLabel}
                  </span>
                )}
              </li>
            );
          })}
          {stopsSlice.overflowCount > 0 && (
            <li className="text-[11px] italic text-[var(--ink-muted)] pt-0.5">
              {t('atlas.journal.andMoreStops', {
                count: stopsSlice.overflowCount,
              })}
            </li>
          )}
        </ul>
      )}

      <div className="flex items-center justify-between gap-2 shrink-0 mb-1">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-muted)]">
            {t('atlas.journal.notesHeading')}
          </span>
          <SaveStatusBadge
            status={saveStatus}
            onRetry={isInteractive ? () => onRetrySave(trip.tripId) : undefined}
            shouldSuppressClick={shouldSuppressClick}
          />
        </div>
        {isInteractive && split.hasOverflow && !focusedInPlace && (
          <button
            type="button"
            onClick={() => {
              if (shouldSuppressClick()) return;
              onOpenNoteSheet(trip.tripId);
            }}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--route-ink)] hover:underline cursor-pointer"
          >
            <Pencil className="h-3 w-3" aria-hidden="true" />
            <span>{t('atlas.journal.editNote')}</span>
          </button>
        )}
      </div>

      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        <div className="journal-ruled flex-1 min-h-0 overflow-hidden">
          {showDirectTextarea ? (
            <textarea
              value={noteText}
              maxLength={MAX_JOURNAL_NOTE_LENGTH}
              onFocus={() => setFocusedInPlace(true)}
              onBlur={() => {
                setFocusedInPlace(false);
                onNoteBlur(trip.tripId);
              }}
              onChange={(e) => onNoteChange(trip.tripId, e.target.value)}
              placeholder={t('atlas.journal.notePlaceholder')}
              aria-label={t('atlas.journal.noteAriaLabel', {
                trip: trip.title,
              })}
              className="journal-ruled-input h-full w-full"
            />
          ) : (
            <div className="h-full overflow-hidden flex flex-col justify-between">
              <p className="text-[14px] leading-[32px] text-[var(--ink-primary)] whitespace-pre-wrap break-words m-0 flex-1 min-h-0 overflow-y-auto overscroll-contain">
                {split.storyText || (
                  <span className="text-[var(--ink-faint)]">
                    {t('atlas.journal.notePlaceholder')}
                  </span>
                )}
              </p>
              {isInteractive && split.hasOverflow && (
                <button
                  type="button"
                  onClick={() => {
                    if (shouldSuppressClick()) return;
                    onOpenNoteSheet(trip.tripId);
                  }}
                  className="shrink-0 self-end text-[11px] font-medium text-[var(--route-ink)] hover:underline bg-[var(--journal-paper)] px-1 cursor-pointer"
                >
                  {t('atlas.journal.continuesOnNextPage')}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {showFirstPhotoButton && (
        <div className="shrink-0 pt-2 flex justify-start">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="sr-only"
            aria-label={t('atlas.journal.addPhoto')}
            onChange={(e) => {
              const picked = Array.from(e.target.files ?? []);
              e.target.value = '';
              if (picked.length > 0) {
                onUploadPhotos(trip.tripId, picked);
              }
            }}
          />
          <button
            type="button"
            disabled={isUploading}
            onClick={() => {
              if (shouldSuppressClick()) return;
              fileInputRef.current?.click();
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--radius-control)] border border-dashed border-[var(--border-strong)] text-xs font-medium text-[var(--ink-secondary)] atlas-interactive cursor-pointer disabled:opacity-60"
          >
            <ImagePlus className="h-3.5 w-3.5 text-[var(--route-ink)]" aria-hidden="true" />
            <span>
              {isUploading
                ? t('atlas.journal.uploadingPhoto')
                : t('atlas.journal.addPhoto')}
            </span>
          </button>
        </div>
      )}
    </div>
  );
}

function PhotosPageBody({
  trip,
  page,
  single,
  isInteractive,
  isUploading,
  onUploadPhotos,
  onOpenLightbox,
  shouldSuppressClick,
}: {
  trip: JournalTripDto;
  page: Extract<JournalPage, { kind: 'photos' }>;
  single: boolean;
  isInteractive: boolean;
  isUploading: boolean;
  onUploadPhotos: (tripId: string, files: File[]) => void;
  onOpenLightbox: (image: JournalImageDto, tripTitle: string) => void;
  shouldSuppressClick: () => boolean;
}) {
  const { t } = useTranslation();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const visibleImages = trip.images.slice(
    page.photoOffset,
    page.photoOffset + page.photoCount
  );
  const showAddTile = page.isLastPhotoPage && trip.canUploadPhotos;

  return (
    <div
      className={cn(
        'h-full flex flex-col',
        single ? 'px-5 pt-5 pb-9' : 'px-8 pt-7 pb-11'
      )}
    >
      <h2
        className={cn(
          'shrink-0 font-semibold tracking-tight text-[var(--ink-primary)]',
          single ? 'text-sm mb-3' : 'text-base mb-5'
        )}
      >
        {t('atlas.journal.photosHeading')}
      </h2>

      <div
        className={cn(
          'grid grid-cols-2 content-start flex-1 min-h-0',
          single ? 'gap-3' : 'gap-5'
        )}
      >
        {visibleImages.map((img, idx) => {
          const angle = POLAROID_ANGLES[idx % POLAROID_ANGLES.length];
          const caption = img.label || trip.title;
          const polaroidStyle = {
            '--polaroid-angle': `${angle}deg`,
          } as CSSProperties;
          const inner = (
            <>
              <span
                className="journal-photo-mount journal-photo-mount-bl"
                aria-hidden="true"
              />
              <span
                className="journal-photo-mount journal-photo-mount-br"
                aria-hidden="true"
              />
              <div
                className={cn(
                  'atlas-image-frame w-full bg-[var(--surface-inset)]',
                  single ? 'aspect-[4/3] min-h-[120px]' : 'h-[158px]'
                )}
              >
                <img
                  src={api.attachments.url(img.id)}
                  alt={caption}
                  loading="lazy"
                  draggable={false}
                  className="w-full h-full object-cover block"
                />
              </div>
              <span
                className={cn(
                  'block truncate text-[var(--ink-secondary)] font-medium',
                  single
                    ? 'text-[10px] px-1 py-1.5'
                    : 'text-[11px] px-1 py-2'
                )}
              >
                {caption}
              </span>
            </>
          );

          if (!isInteractive) {
            return (
              <div
                key={img.id}
                className="journal-polaroid"
                style={polaroidStyle}
              >
                {inner}
              </div>
            );
          }

          return (
            <button
              key={img.id}
              type="button"
              onClick={() => {
                if (shouldSuppressClick()) return;
                onOpenLightbox(img, trip.title);
              }}
              aria-label={t('atlas.journal.openPhotoAria', { label: caption })}
              className="journal-polaroid"
              style={polaroidStyle}
            >
              {inner}
            </button>
          );
        })}

        {showAddTile && (
          <div className="flex">
            {isInteractive && (
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                className="sr-only"
                aria-label={t('atlas.journal.addPhoto')}
                onChange={(e) => {
                  const picked = Array.from(e.target.files ?? []);
                  e.target.value = '';
                  if (picked.length > 0) {
                    onUploadPhotos(trip.tripId, picked);
                  }
                }}
              />
            )}
            {isInteractive ? (
              <button
                type="button"
                disabled={isUploading}
                onClick={() => {
                  if (shouldSuppressClick()) return;
                  fileInputRef.current?.click();
                }}
                className={cn(
                  'w-full rounded-[var(--radius-control)] border-2 border-dashed border-[var(--border-strong)] bg-[var(--journal-paper)]/70 flex flex-col items-center justify-center gap-2 text-center p-3 text-[var(--ink-secondary)] atlas-interactive cursor-pointer disabled:opacity-60',
                  single ? 'min-h-[160px]' : 'min-h-[196px]'
                )}
              >
                <ImagePlus
                  className={cn(
                    'text-[var(--route-ink)]',
                    single ? 'h-5 w-5' : 'h-6 w-6'
                  )}
                  aria-hidden="true"
                />
                <span className="text-xs font-semibold">
                  {isUploading
                    ? t('atlas.journal.uploadingPhoto')
                    : t('atlas.journal.addPhoto')}
                </span>
              </button>
            ) : (
              <div
                className={cn(
                  'w-full rounded-[var(--radius-control)] border-2 border-dashed border-[var(--border-strong)] bg-[var(--journal-paper)]/70 flex flex-col items-center justify-center gap-2 text-center p-3 text-[var(--ink-secondary)]',
                  single ? 'min-h-[160px]' : 'min-h-[196px]'
                )}
              >
                <ImagePlus
                  className={cn(
                    'text-[var(--route-ink)]',
                    single ? 'h-5 w-5' : 'h-6 w-6'
                  )}
                  aria-hidden="true"
                />
                <span className="text-xs font-semibold">
                  {t('atlas.journal.addPhoto')}
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function NotesPageBody({
  trip,
  page,
  single,
  isInteractive,
  noteText,
  saveStatus,
  onNoteChange,
  onNoteBlur,
  onRetrySave,
  onOpenNoteSheet,
  shouldSuppressClick,
}: {
  trip: JournalTripDto;
  page: Extract<JournalPage, { kind: 'notes' }>;
  single: boolean;
  isInteractive: boolean;
  noteText: string;
  saveStatus: JournalSaveStatus | undefined;
  onNoteChange: (tripId: string, text: string) => void;
  onNoteBlur: (tripId: string) => void;
  onRetrySave: (tripId: string) => void;
  onOpenNoteSheet: (tripId: string) => void;
  shouldSuppressClick: () => boolean;
}) {
  const { t } = useTranslation();
  const [focusedInPlace, setFocusedInPlace] = useState(false);

  const split = useMemo(
    () => splitJournalNote(noteText, trip.stops.length, single),
    [noteText, trip.stops.length, single]
  );

  // Reset in-place focus flag if trip or page changes.
  useEffect(() => {
    setFocusedInPlace(false);
  }, [trip.tripId, page.pageNumber]);

  const allowDirectTextarea =
    isInteractive && !page.isPadding && (focusedInPlace || (!split.hasOverflow && !noteText));

  return (
    <div
      className={cn(
        'h-full flex flex-col',
        single ? 'px-5 pt-5 pb-9' : 'px-8 pt-7 pb-11'
      )}
    >
      <div className="shrink-0 flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-muted)]">
            {t('atlas.journal.moreNotesHeading')}
          </h2>
          {!page.isPadding && (
            <SaveStatusBadge
              status={saveStatus}
              onRetry={isInteractive ? () => onRetrySave(trip.tripId) : undefined}
              shouldSuppressClick={shouldSuppressClick}
            />
          )}
        </div>

        {isInteractive && !allowDirectTextarea && (
          <button
            type="button"
            onClick={() => {
              if (shouldSuppressClick()) return;
              onOpenNoteSheet(trip.tripId);
            }}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--route-ink)] hover:underline cursor-pointer"
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('atlas.journal.editNote')}</span>
          </button>
        )}
      </div>

      <div className="journal-ruled flex-1 min-h-0 overflow-hidden">
        {page.isPadding ? (
          isInteractive ? (
            <button
              type="button"
              onClick={() => {
                if (shouldSuppressClick()) return;
                onOpenNoteSheet(trip.tripId);
              }}
              className="h-full w-full text-left flex items-start cursor-pointer bg-transparent border-0 p-0"
            >
              <span className="text-[14px] leading-[32px] text-[var(--ink-faint)] italic">
                {t('atlas.journal.moreNotesPlaceholder')}
              </span>
            </button>
          ) : (
            <p className="text-[14px] leading-[32px] text-[var(--ink-faint)] italic m-0">
              {t('atlas.journal.moreNotesPlaceholder')}
            </p>
          )
        ) : allowDirectTextarea ? (
          <textarea
            value={noteText}
            maxLength={MAX_JOURNAL_NOTE_LENGTH}
            onFocus={() => setFocusedInPlace(true)}
            onBlur={() => {
              setFocusedInPlace(false);
              onNoteBlur(trip.tripId);
            }}
            onChange={(e) => onNoteChange(trip.tripId, e.target.value)}
            placeholder={t('atlas.journal.moreNotesPlaceholder')}
            aria-label={t('atlas.journal.noteAriaLabel', {
              trip: trip.title,
            })}
            className="journal-ruled-input h-full w-full"
          />
        ) : split.hasOverflow ? (
          <p className="text-[14px] leading-[32px] text-[var(--ink-primary)] whitespace-pre-wrap break-words m-0 h-full overflow-y-auto overscroll-contain">
            {split.overflowText}
          </p>
        ) : isInteractive ? (
          <button
            type="button"
            onClick={() => {
              if (shouldSuppressClick()) return;
              onOpenNoteSheet(trip.tripId);
            }}
            className="h-full w-full text-left flex items-start cursor-pointer bg-transparent border-0 p-0"
          >
            <span className="text-[14px] leading-[32px] text-[var(--ink-faint)] italic">
              {t('atlas.journal.moreNotesPlaceholder')}
            </span>
          </button>
        ) : (
          <p className="text-[14px] leading-[32px] text-[var(--ink-faint)] italic m-0">
            {t('atlas.journal.moreNotesPlaceholder')}
          </p>
        )}
      </div>
    </div>
  );
}

function UnderFoilSheet({
  trip,
  isDark,
  locale,
  single,
  renderScale,
  isInteractive,
  onScratchCountry,
  shouldSuppressClick,
}: {
  trip: JournalTripDto;
  isDark: boolean;
  locale: string;
  single: boolean;
  renderScale: number;
  isInteractive: boolean;
  onScratchCountry: (code: string) => void;
  shouldSuppressClick: () => boolean;
}) {
  const { t } = useTranslation();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const subtitle = t('atlas.journal.stillUnderFoil');

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const draw = () => {
      drawUnderFoilPageSheet(canvas, {
        tripTitle: trip.title,
        subtitle,
        isDark,
        renderScale,
      });
    };
    draw();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [trip.title, subtitle, isDark, single, renderScale]);

  const targetCode = getFirstUnderFoilCountry(trip);
  const countryName = targetCode ? getCountryName(targetCode, locale) : '';
  const ctaLabel = t('atlas.journal.scratchOnGlobe', { country: countryName });

  return (
    <div className="journal-foil-overlay" data-testid="journal-under-foil-sheet">
      <canvas
        ref={canvasRef}
        width={single ? 360 : 480}
        height={single ? 480 : 640}
        aria-hidden="true"
        className="block w-full h-full"
      />
      {isInteractive && targetCode ? (
        <button
          type="button"
          onClick={() => {
            if (shouldSuppressClick()) return;
            onScratchCountry(targetCode);
          }}
          className="journal-foil-cta"
        >
          <span className="sr-only">
            {`${trip.title}, ${subtitle}. `}
          </span>
          <span className="journal-foil-pill">
            <Globe2 className="h-4 w-4 text-[var(--route-ink)] shrink-0" aria-hidden="true" />
            <span>{ctaLabel}</span>
          </span>
        </button>
      ) : (
        targetCode && (
          <div className="journal-foil-cta pointer-events-none" aria-hidden="true">
            <span className="journal-foil-pill">
              <Globe2 className="h-4 w-4 text-[var(--route-ink)] shrink-0" aria-hidden="true" />
              <span>{ctaLabel}</span>
            </span>
          </div>
        )
      )}
    </div>
  );
}

export function JournalPageContent({
  page,
  trips,
  pages,
  dataset,
  scratchedCount,
  isDark,
  locale,
  single,
  renderScale = 1,
  isInteractive,
  draftNotes,
  saveStatusByTrip,
  uploadingTripId,
  onNoteChange,
  onNoteBlur,
  onRetrySave,
  onOpenNoteSheet,
  onSelectTrip,
  onScratchCountry,
  onUploadPhotos,
  onOpenLightbox,
  onBackToMap,
  shouldSuppressClick,
}: JournalPageContentProps) {
  const trip = 'tripIndex' in page ? trips[page.tripIndex] : undefined;
  const underFoil = Boolean(trip && isTripUnderFoil(trip));
  const bodyInteractive = isInteractive && !underFoil;

  const setInertRef = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    el.inert = true;
    el.setAttribute('inert', '');
  }, []);

  const noteText = trip ? (draftNotes.get(trip.tripId) ?? trip.note) : '';
  const saveStatus = trip ? saveStatusByTrip.get(trip.tripId) : undefined;
  const isUploading = Boolean(trip && uploadingTripId === trip.tripId);

  let body: React.ReactNode = null;
  if (page.kind === 'title') {
    body = (
      <TitlePageBody
        trips={trips}
        scratchedCount={scratchedCount}
        single={single}
        isInteractive={bodyInteractive}
        onBackToMap={onBackToMap}
        shouldSuppressClick={shouldSuppressClick}
      />
    );
  } else if (page.kind === 'toc') {
    body = (
      <TocPageBody
        trips={trips}
        pages={pages}
        locale={locale}
        single={single}
        isInteractive={bodyInteractive}
        onSelectTrip={onSelectTrip}
        shouldSuppressClick={shouldSuppressClick}
      />
    );
  } else if (trip && page.kind === 'map') {
    body = (
      <MapPageBody
        trip={trip}
        dataset={dataset}
        isDark={isDark}
        locale={locale}
        single={single}
        renderScale={renderScale}
      />
    );
  } else if (trip && page.kind === 'story') {
    body = (
      <StoryPageBody
        trip={trip}
        locale={locale}
        single={single}
        isInteractive={bodyInteractive}
        noteText={noteText}
        saveStatus={saveStatus}
        isUploading={isUploading}
        onNoteChange={onNoteChange}
        onNoteBlur={onNoteBlur}
        onRetrySave={onRetrySave}
        onOpenNoteSheet={onOpenNoteSheet}
        onUploadPhotos={onUploadPhotos}
        shouldSuppressClick={shouldSuppressClick}
      />
    );
  } else if (trip && page.kind === 'photos') {
    body = (
      <PhotosPageBody
        trip={trip}
        page={page}
        single={single}
        isInteractive={bodyInteractive}
        isUploading={isUploading}
        onUploadPhotos={onUploadPhotos}
        onOpenLightbox={onOpenLightbox}
        shouldSuppressClick={shouldSuppressClick}
      />
    );
  } else if (trip && page.kind === 'notes') {
    body = (
      <NotesPageBody
        trip={trip}
        page={page}
        single={single}
        isInteractive={bodyInteractive}
        noteText={noteText}
        saveStatus={saveStatus}
        onNoteChange={onNoteChange}
        onNoteBlur={onNoteBlur}
        onRetrySave={onRetrySave}
        onOpenNoteSheet={onOpenNoteSheet}
        shouldSuppressClick={shouldSuppressClick}
      />
    );
  }

  return (
    <div
      className="relative h-full w-full"
      data-page-kind={page.kind}
      data-page-number={page.pageNumber}
    >
      {underFoil && trip ? (
        <>
          <div
            ref={setInertRef}
            aria-hidden="true"
            inert={true}
            className="relative z-0 isolate h-full w-full pointer-events-none select-none"
          >
            {body}
          </div>
          <UnderFoilSheet
            trip={trip}
            isDark={isDark}
            locale={locale}
            single={single}
            renderScale={renderScale}
            isInteractive={isInteractive}
            onScratchCountry={onScratchCountry}
            shouldSuppressClick={shouldSuppressClick}
          />
        </>
      ) : (
        <>
          {body}
          <span
            aria-hidden="true"
            className="absolute bottom-2.5 inset-x-0 text-center text-[11px] font-medium text-[var(--ink-faint)] font-numeric tabular-nums pointer-events-none"
          >
            {page.pageNumber}
          </span>
        </>
      )}
    </div>
  );
}
