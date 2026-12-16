import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Compass, FilePlus2, Globe2 } from 'lucide-react';
import { Button } from '@/components/ui';
import type {
  JournalBookCoverDto,
  JournalImageDto,
  JournalTripDto,
} from '@/lib/types';
import { cn } from '@/lib/utils';
import { formatVisitDateRange } from './atlasMath';
import type { CountriesDataset } from './countriesData';
import type { JournalElement } from './journalDocument';
import {
  computeJournalYearRange,
  findTripFirstPageIndex,
  type JournalPage,
} from './journalPagination';
import {
  JournalCanvasPage,
  type JournalToolDropPayload,
  type QuickAddPositionContext,
} from './JournalCanvasPage';

export interface JournalPageContentProps {
  page: JournalPage;
  trips: readonly JournalTripDto[];
  pages: readonly JournalPage[];
  cover?: JournalBookCoverDto;
  dataset: CountriesDataset;
  scratchedCount: number;
  isDark: boolean;
  locale: string;
  single: boolean;
  renderScale?: number;
  isInteractive: boolean;
  readOnly?: boolean;
  designMode?: boolean;
  shareToken?: string;
  selectedElementId?: string | null;
  editingNoteId?: string | null;
  onSelectElement?: (elementId: string | null) => void;
  onSetEditingNoteId?: (elementId: string | null) => void;
  onMutatePageElements?: (
    tripId: string,
    pageId: string,
    updater: (elements: readonly JournalElement[]) => JournalElement[],
    options?: { recordHistory?: boolean; immediate?: boolean }
  ) => void;
  onGestureStart?: (tripId: string) => void;
  onGestureEnd?: (tripId: string) => void;
  onDropTool?: (
    tripId: string,
    pageId: string,
    payload: JournalToolDropPayload,
    dropPosPct: { x: number; y: number }
  ) => void;
  onDuplicateElement?: (tripId: string, pageId: string, elementId: string) => void;
  onRequestQuickAddAt?: (tripId: string, ctx: QuickAddPositionContext) => void;
  onAddBlankPage?: (tripId: string) => void;
  onSelectTrip?: (tripId: string) => void;
  onOpenLightbox?: (image: JournalImageDto, tripTitle: string) => void;
  onBackToMap?: () => void;
  shouldSuppressClick?: () => boolean;
}

function TitlePageBody({
  trips,
  cover,
  scratchedCount,
  single,
  isInteractive,
  onBackToMap,
  shouldSuppressClick,
}: {
  trips: readonly JournalTripDto[];
  cover?: JournalBookCoverDto;
  scratchedCount: number;
  single: boolean;
  isInteractive: boolean;
  onBackToMap?: () => void;
  shouldSuppressClick?: () => boolean;
}) {
  const { t } = useTranslation();
  const yearRange = useMemo(() => computeJournalYearRange(trips), [trips]);

  const defaultYearLabel = yearRange
    ? yearRange.minYear === yearRange.maxYear
      ? String(yearRange.minYear)
      : t('atlas.journal.yearRange', {
          start: yearRange.minYear,
          end: yearRange.maxYear,
        })
    : null;
  const displayTitle = cover?.title?.trim() || t('atlas.journal.title');
  const yearLabel = cover?.subtitle?.trim() || defaultYearLabel;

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
        {displayTitle}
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
          {isInteractive && onBackToMap && (
            <div className="pt-2">
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  if (shouldSuppressClick?.()) return;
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
  onSelectTrip?: (tripId: string) => void;
  shouldSuppressClick?: () => boolean;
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
            const dateRange = formatVisitDateRange(
              trip.startDate,
              trip.endDate,
              locale
            );

            const rowContent = (
              <>
                <span className="min-w-0 flex items-baseline gap-2 truncate">
                  <span className="truncate text-sm font-medium text-[var(--ink-primary)]">
                    {trip.title}
                  </span>
                  {trip.isActive && (
                    <span className="shrink-0 rounded-full bg-[var(--route-primary-soft)] text-[var(--route-ink)] px-1.5 py-0.5 text-[10px] font-semibold">
                      {t('atlas.journal.activeBadge')}
                    </span>
                  )}
                  {trip.isUpcoming && (
                    <span className="shrink-0 rounded-full bg-[var(--surface-inset)] border border-[var(--border-subtle)] text-[var(--ink-secondary)] px-1.5 py-0.5 text-[10px] font-semibold">
                      {t('atlas.journal.upcomingBadge')}
                    </span>
                  )}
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
                {isInteractive && onSelectTrip ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (shouldSuppressClick?.()) return;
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

export function JournalPageContent({
  page,
  trips,
  pages,
  cover,
  dataset,
  scratchedCount,
  isDark,
  locale,
  single,
  renderScale = 1,
  isInteractive,
  readOnly = false,
  designMode = false,
  shareToken,
  selectedElementId = null,
  editingNoteId = null,
  onSelectElement,
  onSetEditingNoteId,
  onMutatePageElements,
  onGestureStart,
  onGestureEnd,
  onDropTool,
  onDuplicateElement,
  onRequestQuickAddAt,
  onAddBlankPage,
  onSelectTrip,
  onOpenLightbox,
  onBackToMap,
  shouldSuppressClick,
}: JournalPageContentProps) {
  const { t } = useTranslation();
  const trip = 'tripIndex' in page ? trips[page.tripIndex] : undefined;
  const canEditTrip = Boolean(
    !readOnly && trip && (trip.activeChapter ? trip.activeChapter.canEdit : true)
  );

  let body: React.ReactNode = null;
  if (page.kind === 'title') {
    body = (
      <TitlePageBody
        trips={trips}
        cover={cover}
        scratchedCount={scratchedCount}
        single={single}
        isInteractive={isInteractive}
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
        isInteractive={isInteractive}
        onSelectTrip={onSelectTrip}
        shouldSuppressClick={shouldSuppressClick}
      />
    );
  } else if (trip && page.kind === 'chapter-page') {
    const isLeftSlot = page.chapterPageIndex % 2 === 0;
    const partnerPage = pages.find(
      (candidate) =>
        candidate.kind === 'chapter-page' &&
        candidate.tripId === page.tripId &&
        candidate.chapterPageIndex ===
          (isLeftSlot ? page.chapterPageIndex + 1 : page.chapterPageIndex - 1)
    );
    body = (
      <JournalCanvasPage
        trip={trip}
        pageDoc={page.pageDoc}
        dataset={dataset}
        isDark={isDark}
        locale={locale}
        renderScale={renderScale}
        isInteractive={isInteractive}
        readOnly={readOnly || !canEditTrip}
        designMode={designMode && canEditTrip}
        isChapterOpenerRight={page.isChapterOpenerRight}
        shareToken={shareToken}
        selectedElementId={selectedElementId}
        editingNoteId={editingNoteId}
        partnerStraddlePageDoc={
          partnerPage && partnerPage.kind === 'chapter-page'
            ? partnerPage.pageDoc
            : null
        }
        partnerStraddleSide={isLeftSlot ? 'right' : 'left'}
        onSelectElement={onSelectElement}
        onSetEditingNoteId={onSetEditingNoteId}
        onMutatePageElements={
          onMutatePageElements
            ? (pageId, updater, opts) =>
                onMutatePageElements(trip.tripId, pageId, updater, opts)
            : undefined
        }
        onDuplicateElement={
          onDuplicateElement
            ? (pageId, elementId) =>
                onDuplicateElement(trip.tripId, pageId, elementId)
            : undefined
        }
        onRequestQuickAddAt={
          onRequestQuickAddAt
            ? (ctx) => onRequestQuickAddAt(trip.tripId, ctx)
            : undefined
        }
        onGestureStart={
          onGestureStart ? () => onGestureStart(trip.tripId) : undefined
        }
        onGestureEnd={onGestureEnd ? () => onGestureEnd(trip.tripId) : undefined}
        onDropTool={
          onDropTool
            ? (pageId, payload, dropPosPct) =>
                onDropTool(trip.tripId, pageId, payload, dropPosPct)
            : undefined
        }
        onOpenLightbox={onOpenLightbox}
        shouldSuppressClick={shouldSuppressClick}
      />
    );
  } else if (trip && page.kind === 'chapter-padding') {
    body = (
      <div className="h-full w-full flex items-center justify-center p-8">
        {designMode && canEditTrip && isInteractive && onAddBlankPage && (
          <button
            type="button"
            onClick={() => onAddBlankPage(trip.tripId)}
            className="rounded-2xl border-2 border-dashed border-[var(--journal-handle-brass)]/50 hover:border-[var(--journal-handle-brass)] hover:bg-[var(--journal-drop-zone)] px-5 py-4 flex flex-col items-center gap-2 text-xs font-medium text-[var(--ink-secondary)] cursor-pointer transition-colors"
          >
            <FilePlus2
              className="h-5 w-5 text-[var(--journal-handle-brass)]"
              aria-hidden="true"
            />
            <span>{t('atlas.journal.toolbox.addBlankPage')}</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      className="relative h-full w-full"
      data-page-kind={page.kind}
      data-page-number={page.pageNumber}
    >
      {body}
      <span
        aria-hidden="true"
        className="absolute bottom-2.5 inset-x-0 text-center text-[11px] font-medium text-[var(--ink-faint)] font-numeric tabular-nums pointer-events-none"
      >
        {page.pageNumber}
      </span>
    </div>
  );
}
