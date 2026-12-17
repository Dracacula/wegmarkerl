import { useTranslation } from 'react-i18next';
import {
  Anchor,
  Compass,
  Globe2,
  Mountain,
  Sailboat,
} from 'lucide-react';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import {
  COVER_CLOTH_PALETTES,
  FOIL_ACCENT_PALETTES,
  SPINE_BAND_HEX,
  type ExtendedCoverEmblem,
  type HardcoverDesign,
} from './bookDesign';
import type { JournalYearRange } from './journalPagination';

export interface HardcoverFrontProps {
  design: HardcoverDesign;
  isDark: boolean;
  tripCount: number;
  countryCount: number;
  yearRange: JournalYearRange | null;
  designMode?: boolean;
  onChangeDesign?: (patch: Partial<HardcoverDesign>) => void;
  onOpenBook?: () => void;
}

export function CoverEmblemIcon({
  emblem,
  monogram,
  className,
}: {
  emblem: ExtendedCoverEmblem;
  monogram?: string;
  className?: string;
}) {
  if (emblem === 'none') return null;
  if (emblem === 'monogram') {
    const letters = (monogram?.trim() || 'TJ').slice(0, 3).toUpperCase();
    return (
      <span
        className={cn(
          'inline-flex items-center justify-center rounded-full border border-current font-serif font-semibold tracking-[0.14em]',
          className
        )}
      >
        {letters}
      </span>
    );
  }
  switch (emblem) {
    case 'globe':
      return <Globe2 className={className} aria-hidden="true" />;
    case 'anchor':
      return <Anchor className={className} aria-hidden="true" />;
    case 'mountains':
      return <Mountain className={className} aria-hidden="true" />;
    case 'sailboat':
      return <Sailboat className={className} aria-hidden="true" />;
    case 'compass':
    default:
      return <Compass className={className} aria-hidden="true" />;
  }
}

/**
 * Unbranded personal hardcover front surface.
 * Supports 4 style presets, cloth + quarter-bound spine band, foil/deboss accents,
 * 3 plate styles, emblems/monogram/photo window, custom spine text, and metadata ledger.
 * Zero app branding appears anywhere on the cover.
 */
export function HardcoverFront({
  design,
  isDark,
  tripCount,
  countryCount,
  yearRange,
  designMode = false,
  onChangeDesign,
  onOpenBook,
}: HardcoverFrontProps) {
  const { t } = useTranslation();
  const cloth = COVER_CLOTH_PALETTES[design.coverColor] ?? COVER_CLOTH_PALETTES.forest;
  const foil = FOIL_ACCENT_PALETTES[design.accentColor] ?? FOIL_ACCENT_PALETTES.gold;

  const coverBg = isDark ? cloth.bgDark : cloth.bg;
  const showSpineBand = design.spineColor !== 'none';
  const spineBg =
    design.spineColor === 'match'
      ? cloth.edge
      : design.spineColor === 'none'
        ? 'transparent'
        : SPINE_BAND_HEX[design.spineColor] ?? cloth.edge;

  const yearLabel = yearRange
    ? yearRange.minYear === yearRange.maxYear
      ? String(yearRange.minYear)
      : `${yearRange.minYear}–${yearRange.maxYear}`
    : String(new Date().getFullYear());

  const resolvedTitle =
    design.title.trim() || t('atlas.journal.titlePageHeading');
  const resolvedSubtitle = design.subtitle.trim();
  const resolvedAuthor = design.authorName.trim();
  const resolvedSpineText = design.spineText.trim();

  const coverPhotoUrl = design.coverPhotoAttachmentId
    ? api.attachments.url(design.coverPhotoAttachmentId)
    : null;

  const useFoilInk = design.goldFoil && design.plateStyle !== 'plate';
  const primaryTextColor =
    design.plateStyle === 'plate'
      ? cloth.plateInk
      : useFoilInk
        ? foil.solid
        : cloth.inkOnCloth;

  const mutedTextColor =
    design.plateStyle === 'plate'
      ? 'rgba(26, 36, 42, 0.68)'
      : cloth.mutedOnCloth;

  const debossShadow = design.embossed
    ? cloth.isLight
      ? '0 1px 0 rgba(255,255,255,0.65), 0 -1px 1px rgba(0,0,0,0.22)'
      : '0 1px 0 rgba(255,255,255,0.16), 0 -1px 2px rgba(0,0,0,0.58)'
    : 'none';

  const isField = design.stylePreset === 'field';
  const isEditorial = design.stylePreset === 'editorial';
  const isKeepsake = design.stylePreset === 'keepsake';

  return (
    <div
      data-testid="journal-hardcover-front"
      className="relative w-full h-full rounded-r-[14px] rounded-l-[5px] overflow-hidden select-none flex"
      style={{
        backgroundColor: coverBg,
        backgroundImage:
          'var(--journal-linen-pattern), linear-gradient(155deg, rgb(255 255 255 / 0.09) 0%, transparent 42%, rgb(0 0 0 / 0.22) 100%)',
        boxShadow:
          'inset 0 1px 0 rgb(255 255 255 / 0.16), inset -2px 0 6px rgb(0 0 0 / 0.18), 0 18px 40px -14px rgb(10 18 24 / 0.42)',
      }}
    >
      {/* Subtle cartographic contour overlay */}
      {design.showContours && (
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none opacity-45"
          style={{
            backgroundImage: 'var(--contour-pattern)',
            backgroundSize: '260px 260px',
            mixBlendMode: cloth.isLight ? 'multiply' : 'screen',
          }}
        />
      )}

      {/* Quarter-bound left spine cloth band & hinge crease */}
      <div
        className="relative shrink-0 h-full flex flex-col items-center justify-between py-6 z-[2]"
        style={{
          width: showSpineBand ? 54 : 20,
          backgroundColor: showSpineBand ? spineBg : 'transparent',
          backgroundImage: showSpineBand
            ? 'var(--journal-linen-pattern), linear-gradient(90deg, rgb(0 0 0 / 0.24) 0%, rgb(255 255 255 / 0.06) 24%, transparent 65%, rgb(0 0 0 / 0.26) 100%)'
            : 'linear-gradient(90deg, rgb(0 0 0 / 0.22) 0%, transparent 100%)',
          borderRight: showSpineBand
            ? `1px solid ${design.goldFoil ? foil.subtle : 'rgba(0,0,0,0.28)'}`
            : 'none',
        }}
      >
        {/* Subtle vertical spine embossing text (strictly user-provided, zero app branding) */}
        {showSpineBand && resolvedSpineText && (
          <span
            className="text-[10px] uppercase tracking-[0.26em] font-semibold whitespace-nowrap opacity-80"
            style={{
              writingMode: 'vertical-rl',
              transform: 'rotate(180deg)',
              color: design.goldFoil ? foil.solid : cloth.inkOnCloth,
              textShadow: debossShadow,
            }}
          >
            {resolvedSpineText}
          </span>
        )}
        {/* Brass spine groove highlight */}
        <div
          aria-hidden="true"
          className="absolute top-0 bottom-0 right-[6px] w-[2px] pointer-events-none"
          style={{
            background:
              'linear-gradient(90deg, rgb(0 0 0 / 0.32), rgb(255 255 255 / 0.12))',
          }}
        />
      </div>

      {/* Main Cover Board Face */}
      <div className="relative flex-1 min-w-0 h-full p-7 sm:p-8 flex flex-col justify-between z-[2]">
        {/* Outer foil or stitched frame border */}
        {design.plateStyle === 'frame' && (
          <div
            aria-hidden="true"
            className="absolute inset-4 rounded-[8px] pointer-events-none"
            style={{
              border: `1.5px solid ${design.goldFoil ? foil.subtle : cloth.mutedOnCloth}`,
            }}
          />
        )}

        {/* Top Row: Year / Vol badge */}
        <div className="flex items-center justify-between gap-2 min-h-[22px]">
          {design.showYearBadge ? (
            <span
              className="text-[10px] uppercase tracking-[0.24em] font-numeric tabular-nums font-semibold"
              style={{
                color: design.goldFoil ? foil.solid : cloth.mutedOnCloth,
                textShadow: debossShadow,
              }}
            >
              {yearLabel}
            </span>
          ) : (
            <span />
          )}

          {design.emblem !== 'none' && isEditorial && (
            <span style={{ color: design.goldFoil ? foil.solid : cloth.inkOnCloth }}>
              <CoverEmblemIcon
                emblem={design.emblem}
                monogram={design.monogram}
                className="h-6 w-6 text-[10px]"
              />
            </span>
          )}
        </div>

        {/* Centerpiece: Cover Photo Window / Inset Plate / Embossed Typography */}
        <div
          className={cn(
            'my-auto flex flex-col',
            isEditorial || isField ? 'items-start text-left' : 'items-center text-center'
          )}
        >
          {/* Optional Photo Window (inset archival mat) */}
          {coverPhotoUrl && (
            <div
              className={cn(
                'mb-5 overflow-hidden border shadow-md',
                isKeepsake ? 'w-full aspect-[16/10] rounded-[6px]' : 'w-44 h-32 rounded-[4px]'
              )}
              style={{
                borderColor: design.goldFoil ? foil.solid : 'rgba(255,255,255,0.28)',
                padding: 4,
                backgroundColor: cloth.plateBg,
              }}
            >
              <img
                src={coverPhotoUrl}
                alt={resolvedTitle}
                className="w-full h-full object-cover rounded-[2px]"
                draggable={false}
              />
            </div>
          )}

          {/* Title Block Container (Inset Paper Plate vs Direct Cloth Emboss) */}
          <div
            className={cn(
              'w-full transition-colors',
              design.plateStyle === 'plate'
                ? 'rounded-[6px] px-6 py-7 shadow-md border'
                : 'px-2 py-3'
            )}
            style={
              design.plateStyle === 'plate'
                ? {
                    backgroundColor: cloth.plateBg,
                    borderColor: design.goldFoil ? foil.solid : 'rgba(21,34,43,0.16)',
                    boxShadow:
                      '0 6px 18px rgb(0 0 0 / 0.24), inset 0 0 0 3px transparent, inset 0 0 0 4px rgba(181,135,58,0.25)',
                  }
                : undefined
            }
          >
            {/* Emblem / Monogram above title (non-editorial) */}
            {design.emblem !== 'none' && !isEditorial && (
              <div
                className={cn(
                  'mb-4 flex',
                  isField ? 'justify-start' : 'justify-center'
                )}
                style={{
                  color:
                    design.plateStyle === 'plate'
                      ? cloth.plateInk
                      : design.goldFoil
                        ? foil.solid
                        : cloth.inkOnCloth,
                }}
              >
                <CoverEmblemIcon
                  emblem={design.emblem}
                  monogram={design.monogram}
                  className={cn(
                    design.emblem === 'monogram' ? 'h-11 w-11 text-xs' : 'h-8 w-8'
                  )}
                />
              </div>
            )}

            {/* Cover Title */}
            {designMode && onChangeDesign ? (
              <input
                type="text"
                value={design.title}
                onChange={(e) => onChangeDesign({ title: e.target.value })}
                onPointerDown={(e) => e.stopPropagation()}
                placeholder={t('atlas.journal.titlePageHeading')}
                maxLength={80}
                aria-label={t('journal.cover.titleLabel')}
                className={cn(
                  'w-full bg-transparent border-0 outline-none font-serif font-semibold leading-[1.12] tracking-tight',
                  isEditorial || isField ? 'text-left' : 'text-center',
                  'placeholder:opacity-60 focus-visible:ring-1 focus-visible:ring-[var(--journal-handle-brass)] rounded px-1'
                )}
                style={{
                  fontSize: isEditorial ? 32 : 28,
                  color: primaryTextColor,
                  textShadow: design.plateStyle === 'plate' ? 'none' : debossShadow,
                }}
              />
            ) : (
              <h1
                className={cn(
                  'font-serif font-semibold leading-[1.12] tracking-tight break-words',
                  isEditorial || isField ? 'text-left' : 'text-center'
                )}
                style={{
                  fontSize: isEditorial ? 32 : 28,
                  color: primaryTextColor,
                  textShadow: design.plateStyle === 'plate' ? 'none' : debossShadow,
                }}
              >
                {resolvedTitle}
              </h1>
            )}

            {/* Hairline rule */}
            <div
              className={cn(
                'my-3.5 h-px',
                isEditorial || isField ? 'w-14' : 'w-16 mx-auto'
              )}
              style={{
                backgroundColor:
                  design.plateStyle === 'plate'
                    ? 'rgba(26, 36, 42, 0.22)'
                    : design.goldFoil
                      ? foil.subtle
                      : cloth.mutedOnCloth,
              }}
            />

            {/* Cover Subtitle */}
            {designMode && onChangeDesign ? (
              <input
                type="text"
                value={design.subtitle}
                onChange={(e) => onChangeDesign({ subtitle: e.target.value })}
                onPointerDown={(e) => e.stopPropagation()}
                placeholder={t('journal.cover.subtitlePlaceholder')}
                maxLength={80}
                aria-label={t('journal.cover.subtitleLabel')}
                className={cn(
                  'w-full bg-transparent border-0 outline-none text-xs tracking-[0.06em]',
                  isEditorial || isField ? 'text-left' : 'text-center',
                  'placeholder:opacity-50 focus-visible:ring-1 focus-visible:ring-[var(--journal-handle-brass)] rounded px-1'
                )}
                style={{ color: mutedTextColor }}
              />
            ) : (
              resolvedSubtitle && (
                <p
                  className={cn(
                    'text-xs tracking-[0.06em] leading-relaxed',
                    isEditorial || isField ? 'text-left' : 'text-center'
                  )}
                  style={{ color: mutedTextColor }}
                >
                  {resolvedSubtitle}
                </p>
              )
            )}

            {/* Author Byline */}
            {designMode && onChangeDesign ? (
              <input
                type="text"
                value={design.authorName}
                onChange={(e) => onChangeDesign({ authorName: e.target.value })}
                onPointerDown={(e) => e.stopPropagation()}
                placeholder={t('journal.cover.authorPlaceholder')}
                maxLength={60}
                aria-label={t('journal.cover.authorLabel')}
                className={cn(
                  'mt-3 w-full bg-transparent border-0 outline-none text-[11px] uppercase tracking-[0.18em] font-medium',
                  isEditorial || isField ? 'text-left' : 'text-center',
                  'placeholder:opacity-45 focus-visible:ring-1 focus-visible:ring-[var(--journal-handle-brass)] rounded px-1'
                )}
                style={{ color: mutedTextColor }}
              />
            ) : (
              resolvedAuthor && (
                <p
                  className={cn(
                    'mt-3 text-[11px] uppercase tracking-[0.18em] font-medium',
                    isEditorial || isField ? 'text-left' : 'text-center'
                  )}
                  style={{ color: mutedTextColor }}
                >
                  {resolvedAuthor}
                </p>
              )
            )}
          </div>
        </div>

        {/* Bottom Metadata Footer & Open Affordance */}
        <div className="space-y-3">
          {design.metadataLayout === 'ledger' && (
            <div
              className="grid grid-cols-2 gap-3 pt-3 border-t text-left font-numeric tabular-nums"
              style={{
                borderColor: design.goldFoil ? foil.subtle : 'rgba(255,255,255,0.16)',
                color: cloth.inkOnCloth,
              }}
            >
              <div>
                <div className="text-lg font-serif font-semibold leading-none">
                  {tripCount}
                </div>
                <div
                  className="text-[10px] uppercase tracking-[0.16em] mt-1"
                  style={{ color: cloth.mutedOnCloth }}
                >
                  {t('atlas.journal.titlePageTrips', { count: tripCount })}
                </div>
              </div>
              <div
                className="border-l pl-3"
                style={{
                  borderColor: design.goldFoil ? foil.subtle : 'rgba(255,255,255,0.16)',
                }}
              >
                <div className="text-lg font-serif font-semibold leading-none">
                  {countryCount}
                </div>
                <div
                  className="text-[10px] uppercase tracking-[0.16em] mt-1"
                  style={{ color: cloth.mutedOnCloth }}
                >
                  {t('atlas.journal.titlePageCountries', { count: countryCount })}
                </div>
              </div>
            </div>
          )}

          {design.metadataLayout === 'inline' && (
            <div
              className="text-[11px] uppercase tracking-[0.16em] font-numeric tabular-nums text-center"
              style={{ color: cloth.mutedOnCloth }}
            >
              {t('atlas.journal.titlePageTrips', { count: tripCount })} ·{' '}
              {t('atlas.journal.titlePageCountries', { count: countryCount })}
            </div>
          )}

          {!designMode && onOpenBook && (
            <div className="flex justify-center pt-1">
              <button
                type="button"
                data-no-book-swipe="true"
                onClick={onOpenBook}
                className="inline-flex items-center gap-2 text-[11px] uppercase tracking-[0.2em] font-semibold px-4 py-2 rounded-md border transition-opacity hover:opacity-100 opacity-85 cursor-pointer"
                style={{
                  color: design.goldFoil ? foil.solid : cloth.inkOnCloth,
                  borderColor: design.goldFoil ? foil.subtle : cloth.mutedOnCloth,
                  backgroundColor: 'rgba(0,0,0,0.14)',
                }}
              >
                <span>{t('journal.cover.openJournal')}</span>
                <span aria-hidden="true">→</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Tactile brass corner protectors for archival/keepsake covers */}
      {(design.stylePreset === 'archival' || design.stylePreset === 'keepsake') &&
        design.goldFoil && (
          <>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-0 right-0 w-5 h-5 border-t-2 border-r-2 rounded-tr-[14px] opacity-55"
              style={{ borderColor: foil.solid }}
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 right-0 w-5 h-5 border-b-2 border-r-2 rounded-br-[14px] opacity-55"
              style={{ borderColor: foil.solid }}
            />
          </>
        )}
    </div>
  );
}
