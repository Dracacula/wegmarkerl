import { useTranslation } from 'react-i18next';
import { Sparkles } from 'lucide-react';
import { api } from '@/lib/api';
import type { JournalTripDto } from '@/lib/types';
import { cn } from '@/lib/utils';
import { formatVisitDateRange } from '@/components/atlas/atlasMath';
import type { CountriesDataset } from '@/components/atlas/countriesData';
import type {
  HardcoverDesign,
  Page1AuthorDesign,
  Page2IndexDesign,
} from './bookDesign';
import type { JournalElement } from './journalDocument';
import {
  formatJournalCountryList,
  isTripUnderFoil,
  type JournalYearRange,
} from './journalPagination';
import { CoverEmblemIcon } from './HardcoverFront';
import { CanvasPage, type PhotoLightboxItem } from './CanvasPage';
import { resolveInnerBookTheme, type InnerBookTheme } from './bookTheme';
import type { ToolboxDragPayload } from './ToolboxVisualCards';

/* ============================================================================
 * Page 1 — Author & Personal Intro (Zero app branding)
 * ========================================================================== */

export interface Page1AuthorPageProps {
  design: Page1AuthorDesign;
  coverDesign: HardcoverDesign;
  tripCount: number;
  countryCount: number;
  totalStopsCount: number;
  yearRange: JournalYearRange | null;
  dataset: CountriesDataset | null;
  isDark: boolean;
  locale: string;
  designMode: boolean;
  canEdit?: boolean;
  selectedElementId: string | null;
  onSelectElement: (elementId: string | null, anchorNode: HTMLElement | null) => void;
  onChangeDesign: (updater: (prev: Page1AuthorDesign) => Page1AuthorDesign) => void;
  onOpenPhotoLightbox?: (item: PhotoLightboxItem) => void;
  onDropToolboxItem?: (payload: ToolboxDragPayload, xPct: number, yPct: number) => void;
}

export function Page1AuthorPage({
  design,
  coverDesign,
  tripCount,
  countryCount,
  totalStopsCount,
  yearRange,
  dataset,
  isDark,
  locale,
  designMode,
  canEdit = true,
  selectedElementId,
  onSelectElement,
  onChangeDesign,
  onOpenPhotoLightbox,
  onDropToolboxItem,
}: Page1AuthorPageProps) {
  const { t } = useTranslation();
  const innerTheme: InnerBookTheme = resolveInnerBookTheme(coverDesign, isDark);
  const heading =
    design.heading.trim() ||
    coverDesign.title.trim() ||
    t('atlas.journal.titlePageHeading');
  const author =
    design.authorName.trim() || coverDesign.authorName.trim();
  const dedication = design.dedication.trim();
  const yearLabel = yearRange
    ? yearRange.minYear === yearRange.maxYear
      ? String(yearRange.minYear)
      : `${yearRange.minYear} – ${yearRange.maxYear}`
    : String(new Date().getFullYear());

  const photoUrl = design.photoAttachmentId
    ? api.attachments.url(design.photoAttachmentId)
    : null;

  const isEditorial = design.layout === 'editorial';
  const isColophon = design.layout === 'colophon';
  const isScrapbook = design.layout === 'scrapbook';

  return (
    <div
      data-testid="journal-page-1-author"
      className="relative w-full h-full overflow-hidden"
      style={{
        backgroundColor: innerTheme.endpaperBg,
        backgroundImage: innerTheme.endpaperPattern,
        backgroundSize: '64px 64px',
      }}
    >
      {/* Endpaper inset archival plate */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-4 rounded-[3px] z-0"
        style={{
          backgroundColor: innerTheme.paperBg,
          opacity: 0.84,
          border: `1px solid ${innerTheme.ornamentColor}40`,
          boxShadow:
            innerTheme.frameStyle === 'double-archival'
              ? `inset 0 0 0 3px ${innerTheme.paperBg}, inset 0 0 0 4px ${innerTheme.ornamentColor}30`
              : undefined,
        }}
      />

      {/* Structured Editorial Base */}
      <div
        className={cn(
          'relative w-full h-full px-10 py-11 flex flex-col justify-between z-[1]',
          isEditorial || isColophon ? 'items-start text-left' : 'items-center text-center'
        )}
      >
        {/* Top Year / Ex Libris Rule */}
        <div
          className={cn(
            'w-full flex items-center gap-3 text-[10px] uppercase tracking-[0.22em] text-[var(--ink-muted)] font-numeric tabular-nums',
            isEditorial || isColophon ? 'justify-between' : 'justify-center'
          )}
        >
          <span>{t('journal.frontMatter.exLibris')}</span>
          <span aria-hidden="true">·</span>
          <span>{yearLabel}</span>
        </div>

        {/* Center Author / Dedication Composition */}
        <div
          className={cn(
            'my-auto w-full flex flex-col',
            isEditorial || isColophon
              ? 'items-start text-left'
              : 'items-center text-center',
            isScrapbook && 'mt-6 mb-auto'
          )}
        >
          {design.showEmblem && coverDesign.emblem !== 'none' && (
            <div className="mb-5 text-[var(--route-ink)] opacity-85">
              <CoverEmblemIcon
                emblem={coverDesign.emblem}
                monogram={coverDesign.monogram}
                className={
                  coverDesign.emblem === 'monogram'
                    ? 'h-12 w-12 text-xs'
                    : 'h-8 w-8'
                }
              />
            </div>
          )}

          {photoUrl && (
            <div className="mb-5 w-40 h-28 rounded-[3px] p-1.5 bg-[var(--journal-plate-border)] border border-[var(--journal-plate-matte)] shadow-[var(--journal-photo-shadow)] overflow-hidden">
              <img
                src={photoUrl}
                alt={heading}
                className="w-full h-full object-cover"
                draggable={false}
              />
            </div>
          )}

          {designMode ? (
            <input
              type="text"
              data-no-book-swipe="true"
              value={design.heading}
              onChange={(e) =>
                onChangeDesign((prev) => ({ ...prev, heading: e.target.value }))
              }
              placeholder={coverDesign.title.trim() || t('atlas.journal.titlePageHeading')}
              maxLength={80}
              aria-label={t('journal.frontMatter.page1HeadingLabel')}
              className={cn(
                'w-full bg-transparent border-0 outline-none font-serif font-semibold text-[var(--ink-primary)] leading-[1.15] tracking-tight focus-visible:ring-1 focus-visible:ring-[var(--journal-handle-brass)] rounded px-1',
                isEditorial || isColophon ? 'text-left' : 'text-center'
              )}
              style={{ fontSize: isEditorial ? 32 : 26 }}
            />
          ) : (
            <h1
              className="font-serif font-semibold text-[var(--ink-primary)] leading-[1.15] tracking-tight break-words w-full"
              style={{ fontSize: isEditorial ? 32 : 26 }}
            >
              {heading}
            </h1>
          )}

          <div
            className={cn(
              'my-4 h-px bg-[var(--journal-rule-strong,var(--journal-rule))]',
              isEditorial || isColophon ? 'w-14' : 'w-16'
            )}
          />

          {designMode ? (
            <input
              type="text"
              data-no-book-swipe="true"
              value={design.authorName}
              onChange={(e) =>
                onChangeDesign((prev) => ({
                  ...prev,
                  authorName: e.target.value,
                }))
              }
              placeholder={t('journal.frontMatter.authorPlaceholder')}
              maxLength={60}
              aria-label={t('journal.frontMatter.authorLabel')}
              className={cn(
                'w-full bg-transparent border-0 outline-none text-xs uppercase tracking-[0.18em] font-semibold text-[var(--ink-secondary)] placeholder:text-[var(--ink-muted)]/55 focus-visible:ring-1 focus-visible:ring-[var(--journal-handle-brass)] rounded px-1',
                isEditorial || isColophon ? 'text-left' : 'text-center'
              )}
            />
          ) : (
            author && (
              <p className="text-xs uppercase tracking-[0.18em] font-semibold text-[var(--ink-secondary)]">
                {author}
              </p>
            )
          )}

          {designMode ? (
            <textarea
              data-no-book-swipe="true"
              value={design.dedication}
              onChange={(e) =>
                onChangeDesign((prev) => ({
                  ...prev,
                  dedication: e.target.value,
                }))
              }
              placeholder={t('journal.frontMatter.dedicationPlaceholder')}
              maxLength={280}
              rows={3}
              aria-label={t('journal.frontMatter.dedicationLabel')}
              className={cn(
                'mt-4 w-full max-w-[320px] bg-transparent border-0 outline-none resize-none font-serif italic text-sm text-[var(--ink-secondary)] placeholder:text-[var(--ink-muted)]/55 leading-relaxed focus-visible:ring-1 focus-visible:ring-[var(--journal-handle-brass)] rounded px-1',
                isEditorial || isColophon ? 'text-left' : 'text-center'
              )}
            />
          ) : (
            dedication && (
              <p className="mt-4 max-w-[320px] font-serif italic text-sm text-[var(--ink-secondary)] leading-relaxed whitespace-pre-line">
                {dedication}
              </p>
            )
          )}
        </div>

        {/* Bottom Journey Ledger */}
        {design.showStats ? (
          <div className="w-full pt-4 border-t border-[var(--journal-rule)] grid grid-cols-3 gap-2 text-center font-numeric tabular-nums">
            <div>
              <div className="font-serif text-lg font-semibold text-[var(--ink-primary)] leading-none">
                {tripCount}
              </div>
              <div className="text-[10px] uppercase tracking-[0.14em] text-[var(--ink-muted)] mt-1">
                {t('journal.frontMatter.statJourneys')}
              </div>
            </div>
            <div className="border-x border-[var(--journal-rule)]">
              <div className="font-serif text-lg font-semibold text-[var(--ink-primary)] leading-none">
                {countryCount}
              </div>
              <div className="text-[10px] uppercase tracking-[0.14em] text-[var(--ink-muted)] mt-1">
                {t('journal.frontMatter.statCountries')}
              </div>
            </div>
            <div>
              <div className="font-serif text-lg font-semibold text-[var(--ink-primary)] leading-none">
                {totalStopsCount}
              </div>
              <div className="text-[10px] uppercase tracking-[0.14em] text-[var(--ink-muted)] mt-1">
                {t('journal.frontMatter.statStops')}
              </div>
            </div>
          </div>
        ) : (
          <div className="h-4" />
        )}
      </div>

      {/* Freeform Scrapbook Overlay Layer on Page 1 */}
      <div className="absolute inset-0 z-[2] pointer-events-none">
        <CanvasPage
          pageDoc={{ id: 'front-page-1', elements: design.elements }}
          trip={null}
          dataset={dataset}
          isDark={isDark}
          locale={locale}
          overlayOnly
          designMode={designMode}
          canEdit={canEdit}
          side="left"
          selectedElementId={selectedElementId}
          onSelectElement={onSelectElement}
          onChangeElements={(updater) =>
            onChangeDesign((prev) => ({
              ...prev,
              elements: updater(prev.elements),
            }))
          }
          onOpenPhotoLightbox={onOpenPhotoLightbox}
          onDropToolboxItem={onDropToolboxItem}
        />
      </div>

      <div className="journal-folio-strip">1</div>
    </div>
  );
}

/* ============================================================================
 * Page 2 — Index / Contents (Zero app branding)
 * ========================================================================== */

export interface IndexTripEntry {
  trip: JournalTripDto;
  startPageNumber: number;
  startPageIndex: number;
}

export interface Page2IndexPageProps {
  design: Page2IndexDesign;
  coverDesign?: HardcoverDesign;
  entries: readonly IndexTripEntry[];
  dataset: CountriesDataset | null;
  isDark: boolean;
  locale: string;
  designMode: boolean;
  canEdit?: boolean;
  selectedElementId: string | null;
  onSelectElement: (elementId: string | null, anchorNode: HTMLElement | null) => void;
  onChangeDesign: (updater: (prev: Page2IndexDesign) => Page2IndexDesign) => void;
  onJumpToPage: (pageIndex: number) => void;
  onOpenPhotoLightbox?: (item: PhotoLightboxItem) => void;
  onDropToolboxItem?: (payload: ToolboxDragPayload, xPct: number, yPct: number) => void;
}

export function Page2IndexPage({
  design,
  coverDesign,
  entries,
  dataset,
  isDark,
  locale,
  designMode,
  canEdit = true,
  selectedElementId,
  onSelectElement,
  onChangeDesign,
  onJumpToPage,
  onOpenPhotoLightbox,
  onDropToolboxItem,
}: Page2IndexPageProps) {
  const { t } = useTranslation();
  const innerTheme = coverDesign
    ? resolveInnerBookTheme(coverDesign, isDark)
    : null;
  const heading = design.heading.trim() || t('atlas.journal.tocHeading');
  const subtitle = design.subtitle.trim();

  const isGrid = design.layout === 'grid';
  const isTimeline = design.layout === 'timeline';
  const isLedger = design.layout === 'ledger';

  return (
    <div
      data-testid="journal-page-2-index"
      className="relative w-full h-full overflow-hidden"
      style={
        innerTheme
          ? {
              backgroundColor: innerTheme.endpaperBg,
              backgroundImage: innerTheme.endpaperPattern,
              backgroundSize: '64px 64px',
            }
          : undefined
      }
    >
      {innerTheme && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-4 rounded-[3px] z-0"
          style={{
            backgroundColor: innerTheme.paperBg,
            opacity: 0.88,
            border: `1px solid ${innerTheme.ornamentColor}36`,
          }}
        />
      )}

      <div className="relative w-full h-full px-9 py-10 flex flex-col z-[1]">
        {/* Index Header */}
        <header className="pb-3.5 border-b border-[var(--journal-rule-strong,var(--journal-rule))] mb-4">
          {designMode ? (
            <>
              <input
                type="text"
                data-no-book-swipe="true"
                value={design.heading}
                onChange={(e) =>
                  onChangeDesign((prev) => ({ ...prev, heading: e.target.value }))
                }
                placeholder={t('atlas.journal.tocHeading')}
                maxLength={60}
                aria-label={t('journal.frontMatter.page2HeadingLabel')}
                className="w-full bg-transparent border-0 outline-none font-serif text-xl font-semibold text-[var(--ink-primary)] focus-visible:ring-1 focus-visible:ring-[var(--journal-handle-brass)] rounded px-0.5"
              />
              <input
                type="text"
                data-no-book-swipe="true"
                value={design.subtitle}
                onChange={(e) =>
                  onChangeDesign((prev) => ({
                    ...prev,
                    subtitle: e.target.value,
                  }))
                }
                placeholder={t('journal.frontMatter.indexSubtitlePlaceholder')}
                maxLength={90}
                aria-label={t('journal.frontMatter.indexSubtitleLabel')}
                className="mt-1 w-full bg-transparent border-0 outline-none text-[11px] text-[var(--ink-muted)] placeholder:text-[var(--ink-muted)]/55 focus-visible:ring-1 focus-visible:ring-[var(--journal-handle-brass)] rounded px-0.5"
              />
            </>
          ) : (
            <>
              <h2 className="font-serif text-xl font-semibold text-[var(--ink-primary)] tracking-tight">
                {heading}
              </h2>
              {subtitle && (
                <p className="mt-0.5 text-[11px] text-[var(--ink-muted)]">
                  {subtitle}
                </p>
              )}
            </>
          )}
        </header>

        {/* Entries List / Grid / Timeline / Ledger */}
        {entries.length === 0 ? (
          <div className="flex-1 flex items-center justify-center text-center px-6">
            <p className="font-serif italic text-sm text-[var(--ink-muted)]">
              {t('atlas.journal.emptyTitle')}
            </p>
          </div>
        ) : (
          <div
            data-no-book-swipe="true"
            className={cn(
              'flex-1 min-h-0 overflow-y-auto overscroll-contain atlas-scroll pr-1',
              isGrid ? 'grid grid-cols-2 gap-2.5 content-start' : 'space-y-1.5'
            )}
          >
            {entries.map((entry, idx) => {
              const underFoil = isTripUnderFoil(entry.trip);
              const dateRange = formatVisitDateRange(
                entry.trip.startDate,
                entry.trip.endDate,
                locale
              );
              const countriesText = formatJournalCountryList(
                entry.trip.countries.map((c) => c.code),
                locale
              );
              const firstImage = entry.trip.images[0];

              const metaParts: string[] = [];
              if (design.showDates && dateRange) metaParts.push(dateRange);
              if (design.showCountries && countriesText) metaParts.push(countriesText);
              if (design.showStopCounts && entry.trip.stops.length > 0) {
                metaParts.push(
                  t('journal.frontMatter.stopsCount', {
                    count: entry.trip.stops.length,
                  })
                );
              }

              if (isGrid) {
                return (
                  <button
                    key={entry.trip.tripId}
                    type="button"
                    onClick={() => onJumpToPage(entry.startPageIndex)}
                    className="group text-left rounded-md border border-[var(--journal-rule)] bg-[var(--journal-paper-warm,var(--journal-paper))]/60 hover:border-[var(--journal-handle-brass)] p-2.5 flex flex-col justify-between gap-2 transition-colors cursor-pointer"
                  >
                    {design.showThumbnails && firstImage && (
                      <div className="w-full h-16 rounded-[2px] overflow-hidden bg-[var(--journal-plate-bg)]">
                        <img
                          src={api.attachments.url(firstImage.id)}
                          alt={entry.trip.title}
                          className="w-full h-full object-cover"
                          loading="lazy"
                        />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-serif text-xs font-semibold text-[var(--ink-primary)] truncate group-hover:text-[var(--route-ink)]">
                          {entry.trip.title}
                        </span>
                        {underFoil && (
                          <Sparkles
                            className="h-3 w-3 text-[var(--walk-ink)] shrink-0"
                            aria-hidden="true"
                          />
                        )}
                      </div>
                      {metaParts.length > 0 && (
                        <div className="text-[10px] text-[var(--ink-muted)] truncate mt-0.5 font-numeric tabular-nums">
                          {metaParts.join(' · ')}
                        </div>
                      )}
                    </div>
                    {design.showPageNumbers && (
                      <div className="text-[10px] font-numeric tabular-nums text-[var(--ink-muted)] border-t border-[var(--journal-rule)] pt-1">
                        p. {entry.startPageNumber}
                      </div>
                    )}
                  </button>
                );
              }

              return (
                <button
                  key={entry.trip.tripId}
                  type="button"
                  onClick={() => onJumpToPage(entry.startPageIndex)}
                  className={cn(
                    'group w-full text-left py-2 px-1.5 rounded-md hover:bg-[var(--surface-hover)] transition-colors cursor-pointer flex items-start gap-2.5',
                    isLedger && 'border-b border-[var(--journal-rule)] rounded-none',
                    isTimeline && 'pl-3 border-l border-[var(--route-primary)]/40 rounded-none'
                  )}
                >
                  {design.showThumbnails && firstImage ? (
                    <img
                      src={api.attachments.url(firstImage.id)}
                      alt=""
                      className="h-9 w-9 rounded-[2px] object-cover shrink-0 border border-[var(--journal-plate-matte)]"
                      loading="lazy"
                    />
                  ) : (
                    <span className="text-[10px] font-numeric tabular-nums text-[var(--ink-muted)] pt-0.5 w-4 shrink-0">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-2">
                      <span className="font-serif text-sm font-medium text-[var(--ink-primary)] truncate group-hover:text-[var(--route-ink)]">
                        {entry.trip.title}
                      </span>
                      {underFoil && (
                        <Sparkles
                          className="h-3 w-3 text-[var(--walk-ink)] shrink-0 self-center"
                          aria-hidden="true"
                        />
                      )}
                      {design.showDottedLeaders && design.showPageNumbers && (
                        <span
                          aria-hidden="true"
                          className="flex-1 border-b border-dotted border-[var(--journal-rule-strong,var(--journal-rule))] min-w-[16px] -translate-y-1"
                        />
                      )}
                      {design.showPageNumbers && (
                        <span className="text-xs font-numeric tabular-nums font-medium text-[var(--ink-secondary)] shrink-0">
                          {entry.startPageNumber}
                        </span>
                      )}
                    </div>
                    {metaParts.length > 0 && (
                      <div className="text-[11px] text-[var(--ink-muted)] truncate mt-0.5 font-numeric tabular-nums">
                        {metaParts.join(' · ')}
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Freeform Scrapbook Overlay Layer on Page 2 */}
      <div className="absolute inset-0 z-[2] pointer-events-none">
        <CanvasPage
          pageDoc={{ id: 'front-page-2', elements: design.elements }}
          trip={null}
          dataset={dataset}
          isDark={isDark}
          locale={locale}
          overlayOnly
          designMode={designMode}
          canEdit={canEdit}
          side="right"
          selectedElementId={selectedElementId}
          onSelectElement={onSelectElement}
          onChangeElements={(updater: (prev: JournalElement[]) => JournalElement[]) =>
            onChangeDesign((prev) => ({
              ...prev,
              elements: updater(prev.elements),
            }))
          }
          onOpenPhotoLightbox={onOpenPhotoLightbox}
          onDropToolboxItem={onDropToolboxItem}
        />
      </div>

      <div className="journal-folio-strip">2</div>
    </div>
  );
}
