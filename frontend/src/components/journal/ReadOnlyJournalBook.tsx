import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { api } from '@/lib/api';
import type { JournalTripDto, SharedJournalDto } from '@/lib/types';
import { useBreakpoint } from '@/lib/useBreakpoint';
import type { CountriesDataset } from '@/components/atlas/countriesData';
import { createDefaultBookDesign, type HardcoverDesign } from './bookDesign';
import { resolveInnerBookTheme } from './bookTheme';
import { BookEngine, type BookEngineHandle } from './BookEngine';
import { parseJournalDocument } from './journalDocument';
import { buildSingleChapterPages } from './journalPagination';
import { CanvasPage, type PhotoLightboxItem } from './CanvasPage';

export interface ReadOnlyJournalBookProps {
  sharedJournal: SharedJournalDto;
  shareToken: string;
  dataset: CountriesDataset;
  isDark: boolean;
  locale: string;
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);
  return reduced;
}

/**
 * Public Read-Only Single-Chapter Journal Book (used by SharedTripViewer).
 * Extracted from JournalStudio for clean Single Responsibility.
 */
export function ReadOnlyJournalBook({
  sharedJournal,
  shareToken,
  dataset,
  isDark,
  locale,
}: ReadOnlyJournalBookProps) {
  const { t } = useTranslation();
  const breakpoint = useBreakpoint();
  const isSpread = breakpoint === 'desktop';
  const reducedMotion = usePrefersReducedMotion();
  const bookRef = useRef<BookEngineHandle | null>(null);
  const [currentPageIndex, setCurrentPageIndex] = useState(0);
  const [lightboxItem, setLightboxItem] = useState<PhotoLightboxItem | null>(null);

  const syntheticTrip: JournalTripDto = useMemo(
    () => ({
      tripId: sharedJournal.tripId,
      title: sharedJournal.title,
      startDate: sharedJournal.startDate,
      endDate: sharedJournal.endDate,
      isActive: sharedJournal.isActive,
      currentDayNumber: sharedJournal.currentDayNumber,
      days: sharedJournal.days,
      countries: sharedJournal.countries,
      stops: sharedJournal.stops,
      note: '',
      imageAttachmentIds: sharedJournal.images.map((i) => i.id),
      images: sharedJournal.images,
      canUploadPhotos: false,
    }),
    [sharedJournal]
  );

  const doc = useMemo(
    () => parseJournalDocument(sharedJournal.documentJson),
    [sharedJournal.documentJson]
  );

  const pages = useMemo(
    () => buildSingleChapterPages(syntheticTrip, doc),
    [doc, syntheticTrip]
  );

  const defaultCover: HardcoverDesign = useMemo(
    () => createDefaultBookDesign().cover,
    []
  );

  const innerTheme = useMemo(
    () => resolveInnerBookTheme(defaultCover, isDark),
    [defaultCover, isDark]
  );

  const normalizedPageIndex = useMemo(() => {
    if (pages.length === 0) return 0;
    const clamped = Math.max(0, Math.min(pages.length - 1, currentPageIndex));
    return isSpread ? clamped - (clamped % 2) : clamped;
  }, [currentPageIndex, isSpread, pages.length]);

  const renderPage = useCallback(
    (pageIndex: number, side: 'left' | 'right' | 'single') => {
      const page = pages[pageIndex];
      if (!page) return null;
      if (page.kind === 'chapter-padding') {
        return (
          <div className="relative w-full h-full flex items-center justify-center">
            <div className="w-16 h-px bg-[var(--journal-rule)]" />
            <div className="journal-folio-strip">{page.pageNumber}</div>
          </div>
        );
      }
      if (page.kind !== 'chapter-page') return null;

      return (
        <CanvasPage
          pageDoc={page.pageDoc}
          trip={syntheticTrip}
          dataset={dataset}
          isDark={isDark}
          locale={locale}
          shareToken={shareToken}
          pageNumber={page.pageNumber}
          isChapterStart={page.isChapterStart}
          innerTheme={innerTheme}
          designMode={false}
          canEdit={false}
          side={side}
          selectedElementId={null}
          onSelectElement={() => {}}
          onChangeElements={() => {}}
          onOpenPhotoLightbox={setLightboxItem}
        />
      );
    },
    [dataset, innerTheme, isDark, locale, pages, shareToken, syntheticTrip]
  );

  return (
    <div className="relative flex-1 min-h-0 flex flex-col overflow-hidden">
      <BookEngine
        ref={bookRef}
        pageCount={pages.length}
        currentPageIndex={normalizedPageIndex}
        isCoverClosed={false}
        hasCover={false}
        isSpread={isSpread}
        reducedMotion={reducedMotion}
        isDark={isDark}
        coverDesign={defaultCover}
        renderPage={renderPage}
        onPageIndexChange={setCurrentPageIndex}
        onCoverClosedChange={() => {}}
        prevAriaLabel={t('atlas.journal.prevPage')}
        nextAriaLabel={t('atlas.journal.nextPage')}
      />

      {lightboxItem && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxItem(null)}
          className="fixed inset-0 z-[90] bg-black/80 backdrop-blur-sm flex flex-col items-center justify-center p-4"
        >
          <button
            type="button"
            aria-label={t('app.close')}
            onClick={() => setLightboxItem(null)}
            className="absolute top-4 right-4 h-10 w-10 rounded-full bg-white/15 text-white hover:bg-white/25 inline-flex items-center justify-center cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
          <img
            src={api.attachments.url(lightboxItem.attachmentId, shareToken)}
            alt={lightboxItem.label}
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[82dvh] rounded-lg shadow-2xl object-contain"
          />
          {lightboxItem.label && (
            <p className="mt-3 font-serif italic text-sm text-white/90 text-center max-w-xl">
              {lightboxItem.label}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
