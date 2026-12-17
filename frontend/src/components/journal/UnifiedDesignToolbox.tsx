import React, { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Briefcase,
  Camera,
  CheckSquare,
  Compass,
  FilePlus2,
  FileText,
  Film,
  GripHorizontal,
  Image as ImageIcon,
  Map as MapIcon,
  MapPin,
  Minus as MinusIcon,
  Plus,
  Sparkles,
  Stamp,
  Tag,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { api } from '@/lib/api';
import type { JournalTripDto } from '@/lib/types';
import { cn } from '@/lib/utils';
import { getCountryName } from '@/components/atlas/atlasMath';
import {
  BOOK_STYLE_PRESETS,
  COVER_CLOTH_PALETTES,
  FOIL_ACCENT_PALETTES,
  RIBBON_PALETTES,
  SPINE_BAND_HEX,
  type BookDesignState,
  type BookmarkRibbonColor,
  type BookPaperPattern,
  type BookPaperTone,
  type BookStylePreset,
  type CoverMetadataLayout,
  type CoverPlateStyle,
  type ExtendedCoverColor,
  type ExtendedCoverEmblem,
  type FoilAccentColor,
  type FrontPage1Layout,
  type FrontPage2Layout,
  type HardcoverDesign,
  type Page1AuthorDesign,
  type Page2IndexDesign,
  type SpineBandColor,
} from './bookDesign';
import {
  countElementsByType,
  isStampCountryPlaced,
  STICKER_COLOR_VARIANT_IDS,
  type JournalDocumentV1,
  type JournalElementType,
  type NoteVariant,
  type PhotoFrameStyle,
  type StickerColorVariant,
  type TicketMode,
  type WeatherCondition,
} from './journalDocument';
import {
  ARCHIVAL_INK_PALETTE,
  NOTE_FONT_FAMILIES,
  NOTE_PAPER_TINTS,
  type ArchivalInkId,
  type NoteFontFamilyId,
  type NotePaperTintId,
} from '@/components/book/config/palettes';
import { NOTE_DESIGNS, resolveNoteDesign } from '@/components/book/config/noteDesigns';
import { STAMP_DESIGNS, type StampDesignId } from '@/components/book/config/stampDesigns';
import {
  DIVIDER_STYLE_OPTIONS,
  GALLERY_LAYOUT_OPTIONS,
  LOCATION_PIN_STYLE_OPTIONS,
  MAP_STYLE_OPTIONS,
  PHOTO_FRAME_OPTIONS,
  PHOTO_STRIP_STYLE_OPTIONS,
  QUOTE_STYLE_OPTIONS,
  STATS_STYLE_OPTIONS,
  STOPS_LAYOUT_OPTIONS,
  TICKET_MODE_OPTIONS,
  WEATHER_CONDITION_OPTIONS,
  type DividerStyleId,
  type GalleryLayoutId,
  type LocationPinStyleId,
  type MapStyleId,
  type PhotoStripStyleId,
  type QuoteStyleId,
  type StatsStyleId,
  type StopsLayoutId,
} from '@/components/book/config/elementStyles';
import { STICKER_CATALOG, STICKER_COLOR_VARIANTS, StickerGraphic } from '@/components/book/render/elements/StickerPack';
import {
  attachToolboxDragData,
  MiniBookPresetPreview,
  MiniGalleryPreview,
  MiniKeepsakePreview,
  MiniMapPreview,
  MiniNotePreview,
  MiniPage1LayoutPreview,
  MiniPage2LayoutPreview,
  MiniPaperPatternSwatch,
  MiniPhotoStackPreview,
  MiniStampPreview,
  MiniStopsPreview,
  type ToolboxDragPayload,
} from './ToolboxVisualCards';
import type { FloatingPoint } from './hooks/useFloatingToolbox';

export type ToolboxContextMode = 'cover' | 'front-matter' | 'chapter';

export interface UnifiedDesignToolboxProps {
  designMode: boolean;
  toolboxOpen: boolean;
  isSpread: boolean;
  isDark?: boolean;
  contextMode: ToolboxContextMode;
  bookDesign: BookDesignState;
  allTrips: readonly JournalTripDto[];
  activeTrip: JournalTripDto | null;
  activeDoc: JournalDocumentV1 | null;
  locale?: string;
  canDeleteCurrentPage: boolean;
  isUploadingPhoto: boolean;
  panelPos: FloatingPoint;
  handlePos: FloatingPoint;
  onStartPanelDrag: (e: React.PointerEvent<HTMLElement>) => void;
  onStartHandleDrag: (e: React.PointerEvent<HTMLElement>) => void;
  onExpandToolbox: () => void;
  onMinimizeToolbox: () => void;
  onStartPointerPlace?: (
    payload: ToolboxDragPayload,
    startEvent: React.PointerEvent<HTMLElement>
  ) => void;
  onUpdateCover: (patch: Partial<HardcoverDesign>) => void;
  onUpdatePage1: (updater: (prev: Page1AuthorDesign) => Page1AuthorDesign) => void;
  onUpdatePage2: (updater: (prev: Page2IndexDesign) => Page2IndexDesign) => void;
  onAddFrontMatterElement: (
    page: 'page1' | 'page2',
    kind: 'note' | 'quote' | 'sticker' | 'photo' | 'divider',
    options?: Partial<ToolboxDragPayload>
  ) => void;
  onAddChapterElement: (
    kind: JournalElementType,
    options?: Partial<ToolboxDragPayload>
  ) => void;
  onUploadPhotoFiles: (files: File[]) => void;
  onAddPage: () => void;
  onDeletePage: () => void;
  onAutoArrangePage?: () => void;
  onAutoFillChapter?: () => void;
}

const COVER_COLORS: ExtendedCoverColor[] = [
  'forest',
  'burgundy',
  'navy',
  'charcoal',
  'terracotta',
  'ochre',
  'slate',
  'linen',
];

const SPINE_COLORS: SpineBandColor[] = [
  'charcoal',
  'leather',
  'forest',
  'burgundy',
  'navy',
  'linen',
  'match',
  'none',
];

const FOIL_COLORS: FoilAccentColor[] = ['gold', 'silver', 'copper', 'ivory', 'ink'];
const RIBBON_COLORS: BookmarkRibbonColor[] = [
  'ochre',
  'crimson',
  'forest',
  'navy',
  'slate',
  'none',
];
const PAPER_TONES: BookPaperTone[] = ['ivory', 'cotton', 'sandstone', 'slate'];
const PAPER_PATTERNS: BookPaperPattern[] = ['cotton', 'dot-grid', 'ruled', 'laid'];
const EMBLEMS: ExtendedCoverEmblem[] = [
  'compass',
  'globe',
  'mountains',
  'anchor',
  'sailboat',
  'monogram',
  'none',
];

export function UnifiedDesignToolbox({
  designMode,
  toolboxOpen,
  isSpread,
  isDark = false,
  contextMode,
  bookDesign,
  allTrips,
  activeTrip,
  activeDoc,
  locale = 'en',
  canDeleteCurrentPage,
  isUploadingPhoto,
  panelPos,
  handlePos,
  onStartPanelDrag,
  onStartHandleDrag,
  onExpandToolbox,
  onMinimizeToolbox,
  onStartPointerPlace,
  onUpdateCover,
  onUpdatePage1,
  onUpdatePage2,
  onAddFrontMatterElement,
  onAddChapterElement,
  onUploadPhotoFiles,
  onAddPage,
  onDeletePage,
  onAutoArrangePage,
  onAutoFillChapter,
}: UnifiedDesignToolboxProps) {
  const { t } = useTranslation();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [frontTab, setFrontTab] = useState<'page1' | 'page2' | 'decorate'>('page1');
  const [chapterTab, setChapterTab] = useState<'elements' | 'keepsakes' | 'page'>(
    'elements'
  );
  const [showPhotoDrawer, setShowPhotoDrawer] = useState(false);

  const [mapStyleChoice, setMapStyleChoice] = useState<MapStyleId>('taped');
  const [stampStyleChoice, setStampStyleChoice] = useState<StampDesignId>('round');
  const [stampInkChoice, setStampInkChoice] = useState<ArchivalInkId>('terracotta');

  const [noteVariantChoice, setNoteVariantChoice] = useState<NoteVariant>('lined');
  const [noteShowHeadingChoice, setNoteShowHeadingChoice] = useState<boolean>(true);
  const [noteTintChoice, setNoteTintChoice] = useState<NotePaperTintId>('yellow');
  const [noteFontChoice, setNoteFontChoice] = useState<NoteFontFamilyId>('serif');

  const [stopsScopeChoice, setStopsScopeChoice] = useState<{
    scope: 'all' | 'day';
    dayId?: string | null;
    dayNumber?: number | null;
  }>({ scope: 'all' });
  const [stopsLayoutChoice, setStopsLayoutChoice] = useState<StopsLayoutId>('list');

  const [galleryScopeChoice, setGalleryScopeChoice] = useState<{
    scope: 'all' | 'day';
    dayId?: string | null;
    dayNumber?: number | null;
  }>({ scope: 'all' });
  const [galleryLayoutChoice, setGalleryLayoutChoice] =
    useState<GalleryLayoutId>('grid');

  const [photoFrameChoice, setPhotoFrameChoice] =
    useState<PhotoFrameStyle>('polaroid');
  const [stickerColorChoice, setStickerColorChoice] =
    useState<StickerColorVariant>('terracotta');

  const [statsStyleChoice, setStatsStyleChoice] = useState<StatsStyleId>('ledger');
  const [statsUnitChoice, setStatsUnitChoice] = useState<'km' | 'mi'>('km');
  const [quoteStyleChoice, setQuoteStyleChoice] = useState<QuoteStyleId>('serif');
  const [ticketModeChoice, setTicketModeChoice] = useState<TicketMode>('train');
  const [weatherCondChoice, setWeatherCondChoice] =
    useState<WeatherCondition>('partly-cloudy');
  const [weatherUnitChoice, setWeatherUnitChoice] = useState<'C' | 'F'>('C');
  const [locationPinStyleChoice, setLocationPinStyleChoice] =
    useState<LocationPinStyleId>('badge');
  const [dividerStyleChoice, setDividerStyleChoice] =
    useState<DividerStyleId>('ribbon');
  const [dividerInkChoice, setDividerInkChoice] =
    useState<ArchivalInkId>('terracotta');
  const [photoStripStyleChoice, setPhotoStripStyleChoice] =
    useState<PhotoStripStyleId>('classic');

  const allTripImages = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ id: string; label: string }> = [];
    for (const tr of allTrips) {
      for (const img of tr.images) {
        if (!seen.has(img.id)) {
          seen.add(img.id);
          list.push({ id: img.id, label: img.label });
        }
      }
    }
    return list;
  }, [allTrips]);

  const activeTripDays = useMemo(() => {
    return (activeTrip?.days ?? []).filter(
      (d) => d.kind === 'Day' && typeof d.dayNumber === 'number'
    );
  }, [activeTrip?.days]);

  if (!designMode) return null;

  const mapUsed = activeDoc ? countElementsByType(activeDoc, 'map') >= 1 : false;
  const firstCountryCode = activeTrip?.countries[0]?.code;
  const activeTripImageIds = (activeTrip?.images ?? []).map((i) => i.id);

  const selectedNoteSpec = resolveNoteDesign(noteVariantChoice);

  const selectNoteVariant = (variant: NoteVariant) => {
    const spec = resolveNoteDesign(variant);
    setNoteVariantChoice(variant);
    setNoteShowHeadingChoice(spec.defaultShowHeading);
    setNoteTintChoice(spec.defaultTint);
  };

  const triggerAddChapter = (
    kind: JournalElementType,
    options?: Partial<ToolboxDragPayload>
  ) => {
    onAddChapterElement(kind, options);
    if (!isSpread) {
      onMinimizeToolbox();
    }
  };

  const handlePointerStart = (
    payload: ToolboxDragPayload,
    e: React.PointerEvent<HTMLElement>
  ) => {
    if (!onStartPointerPlace) return;
    if (e.pointerType === 'mouse') return;
    onStartPointerPlace(payload, e);
  };

  if (!toolboxOpen) {
    return (
      <button
        type="button"
        data-testid="journal-toolbox-floating-handle"
        data-no-book-swipe="true"
        onPointerDown={onStartHandleDrag}
        onClick={onExpandToolbox}
        aria-label={t('journal.toolbox.openHandle')}
        title={t('journal.toolbox.title')}
        style={{
          position: 'fixed',
          left: handlePos.x,
          top: handlePos.y,
          zIndex: 62,
          touchAction: 'none',
        }}
        className="h-12 w-12 rounded-2xl border border-[#DFD8C8] dark:border-white/15 bg-[#FAF6EE]/96 dark:bg-[#1A242B]/96 text-[var(--route-ink)] shadow-[0_10px_28px_rgba(20,16,10,0.24)] backdrop-blur-md flex items-center justify-center cursor-grab active:cursor-grabbing hover:border-[var(--journal-handle-brass)] hover:scale-[1.04] transition-transform select-none"
      >
        <Briefcase className="h-5 w-5" aria-hidden="true" />
      </button>
    );
  }

  const cardSurface =
    'w-full rounded-[14px] border border-[#E5DFD2] dark:border-white/10 bg-white/95 dark:bg-[#202C34]/95 shadow-[0_1px_2px_rgba(24,20,14,0.04)] transition-all';
  const interactiveCard = cn(
    cardSurface,
    'hover:border-[var(--journal-handle-brass)] hover:shadow-[0_3px_10px_rgba(28,22,14,0.07)]'
  );
  const sectionMicro =
    'text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-muted)] mb-1.5';

  const contextSubtitle =
    contextMode === 'cover'
      ? t('journal.toolbox.coverStudio')
      : contextMode === 'front-matter'
        ? t('journal.toolbox.frontMatterStudio')
        : t('journal.toolbox.dragHint');

  const sharedFileInput = (
    <input
      ref={fileInputRef}
      type="file"
      accept="image/*"
      multiple
      className="hidden"
      onChange={(e) => {
        const files = Array.from(e.target.files ?? []);
        if (files.length > 0) {
          onUploadPhotoFiles(files);
          if (!isSpread) onMinimizeToolbox();
        }
        e.target.value = '';
      }}
    />
  );

  const renderCoverStudio = () => {
    const { cover } = bookDesign;
    return (
      <div className="space-y-2.5">
        <div className={cn(cardSurface, 'p-3 space-y-2')}>
          <div className={sectionMicro}>{t('journal.cover.stylePreset')}</div>
          <div className="grid grid-cols-1 gap-1.5">
            {(['archival', 'editorial', 'field', 'keepsake'] as BookStylePreset[]).map(
              (preset) => {
                const active = cover.stylePreset === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => onUpdateCover(BOOK_STYLE_PRESETS[preset])}
                    className={cn(
                      'w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl border text-left cursor-pointer transition-all',
                      active
                        ? 'border-[var(--journal-handle-brass)] bg-[#F7F2E6] dark:bg-[#273640]'
                        : 'border-[#EAE4D8] dark:border-white/10 hover:border-[var(--journal-handle-brass)]/60'
                    )}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--ink-primary)]">
                        {t(`journal.cover.presets.${preset}`)}
                      </div>
                      <div className="text-[10px] text-[var(--ink-muted)] truncate">
                        {t(`journal.cover.presetHints.${preset}`)}
                      </div>
                    </div>
                    <MiniBookPresetPreview preset={preset} />
                  </button>
                );
              }
            )}
          </div>
        </div>

        <div className={cn(cardSurface, 'p-3 space-y-2.5')}>
          <div className={sectionMicro}>{t('journal.cover.paperPattern')}</div>
          <div className="grid grid-cols-4 gap-1.5">
            {PAPER_PATTERNS.map((pt) => {
              const active = (cover.paperPattern ?? 'cotton') === pt;
              return (
                <button
                  key={pt}
                  type="button"
                  onClick={() => onUpdateCover({ paperPattern: pt })}
                  className={cn(
                    'flex flex-col items-center gap-1 p-1 rounded-lg border cursor-pointer transition-colors',
                    active
                      ? 'border-[var(--journal-handle-brass)] bg-[#F7F2E6] dark:bg-[#273640]'
                      : 'border-transparent hover:border-[#E5DFD2] dark:hover:border-white/10'
                  )}
                >
                  <MiniPaperPatternSwatch pattern={pt} active={active} />
                  <span className="text-[10px] font-medium text-[var(--ink-secondary)] truncate max-w-full">
                    {t(`journal.cover.patterns.${pt}`)}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="pt-1 border-t border-[#EEE8DC] dark:border-white/10">
            <div className={sectionMicro}>{t('journal.cover.paperTone')}</div>
            <div className="grid grid-cols-4 gap-1">
              {PAPER_TONES.map((pt) => (
                <button
                  key={pt}
                  type="button"
                  onClick={() => onUpdateCover({ paperTone: pt })}
                  className={cn(
                    'px-1.5 py-1.5 rounded-lg border text-[11px] font-medium capitalize cursor-pointer',
                    cover.paperTone === pt
                      ? 'border-[var(--route-primary)] bg-[var(--route-primary-soft)] text-[var(--route-ink)]'
                      : 'border-[#E6E0D4] dark:border-white/10 hover:bg-[var(--surface-hover)]'
                  )}
                >
                  {pt}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className={cn(cardSurface, 'p-3 space-y-2')}>
          <div className={sectionMicro}>{t('journal.cover.inscription')}</div>
          <input
            type="text"
            value={cover.title}
            onChange={(e) => onUpdateCover({ title: e.target.value })}
            placeholder={t('atlas.journal.titlePageHeading')}
            maxLength={80}
            className="w-full h-8 rounded-lg border border-[var(--border-input)] bg-[#FAF7F1] dark:bg-[#192229] px-2.5 text-xs text-[var(--ink-primary)]"
          />
          <input
            type="text"
            value={cover.subtitle}
            onChange={(e) => onUpdateCover({ subtitle: e.target.value })}
            placeholder={t('journal.cover.subtitlePlaceholder')}
            maxLength={80}
            className="w-full h-8 rounded-lg border border-[var(--border-input)] bg-[#FAF7F1] dark:bg-[#192229] px-2.5 text-xs text-[var(--ink-primary)]"
          />
          <div className="grid grid-cols-2 gap-1.5">
            <input
              type="text"
              value={cover.authorName}
              onChange={(e) => onUpdateCover({ authorName: e.target.value })}
              placeholder={t('journal.cover.authorPlaceholder')}
              maxLength={60}
              className="w-full h-8 rounded-lg border border-[var(--border-input)] bg-[#FAF7F1] dark:bg-[#192229] px-2 text-xs text-[var(--ink-primary)]"
            />
            <input
              type="text"
              value={cover.spineText}
              onChange={(e) => onUpdateCover({ spineText: e.target.value })}
              placeholder={t('journal.cover.spineTextPlaceholder')}
              maxLength={32}
              className="w-full h-8 rounded-lg border border-[var(--border-input)] bg-[#FAF7F1] dark:bg-[#192229] px-2 text-xs text-[var(--ink-primary)]"
            />
          </div>
        </div>

        <div className={cn(cardSurface, 'p-3 space-y-2.5')}>
          <div>
            <div className={sectionMicro}>{t('journal.cover.clothColor')}</div>
            <div className="flex flex-wrap gap-1.5">
              {COVER_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  title={c}
                  aria-label={c}
                  onClick={() => onUpdateCover({ coverColor: c })}
                  className={cn(
                    'h-7 w-7 rounded-lg border-2 cursor-pointer transition-transform',
                    cover.coverColor === c
                      ? 'border-[var(--journal-handle-brass)] scale-105 ring-2 ring-[var(--focus-ring)]'
                      : 'border-black/15'
                  )}
                  style={{ backgroundColor: COVER_CLOTH_PALETTES[c].bg }}
                />
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-1 border-t border-[#EEE8DC] dark:border-white/10">
            <div>
              <div className={sectionMicro}>{t('journal.cover.foilAccent')}</div>
              <div className="flex flex-wrap gap-1.5">
                {FOIL_COLORS.map((fc) => (
                  <button
                    key={fc}
                    type="button"
                    title={fc}
                    aria-label={fc}
                    onClick={() => onUpdateCover({ accentColor: fc })}
                    className={cn(
                      'h-6 w-6 rounded-full border-2 cursor-pointer',
                      cover.accentColor === fc
                        ? 'border-[var(--route-primary)] scale-110'
                        : 'border-black/15'
                    )}
                    style={{ background: FOIL_ACCENT_PALETTES[fc].gradient }}
                  />
                ))}
              </div>
            </div>

            <div>
              <div className={sectionMicro}>{t('journal.cover.ribbon')}</div>
              <div className="flex flex-wrap gap-1.5">
                {RIBBON_COLORS.map((rc) => (
                  <button
                    key={rc}
                    type="button"
                    title={rc}
                    aria-label={rc}
                    onClick={() => onUpdateCover({ ribbonColor: rc })}
                    className={cn(
                      'h-6 w-6 rounded-full border-2 cursor-pointer flex items-center justify-center text-[10px]',
                      cover.ribbonColor === rc
                        ? 'border-[var(--route-primary)] scale-110'
                        : 'border-black/15'
                    )}
                    style={{
                      backgroundColor:
                        rc === 'none' ? 'transparent' : RIBBON_PALETTES[rc].base,
                    }}
                  >
                    {rc === 'none' ? '×' : null}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="pt-1 border-t border-[#EEE8DC] dark:border-white/10">
            <div className={sectionMicro}>{t('journal.cover.spineBand')}</div>
            <div className="flex flex-wrap gap-1">
              {SPINE_COLORS.map((sc) => (
                <button
                  key={sc}
                  type="button"
                  onClick={() => onUpdateCover({ spineColor: sc })}
                  className={cn(
                    'px-2 py-1 rounded-lg border text-[10.5px] font-medium cursor-pointer flex items-center gap-1',
                    cover.spineColor === sc
                      ? 'border-[var(--route-primary)] bg-[var(--route-primary-soft)] text-[var(--route-ink)]'
                      : 'border-[#E6E0D4] dark:border-white/10 hover:bg-[var(--surface-hover)]'
                  )}
                >
                  {sc !== 'match' && sc !== 'none' && (
                    <span
                      className="h-2.5 w-2.5 rounded-full border border-black/20"
                      style={{ backgroundColor: SPINE_BAND_HEX[sc] }}
                    />
                  )}
                  <span className="capitalize">{sc}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className={cn(cardSurface, 'p-3 space-y-2.5')}>
          <div>
            <div className={sectionMicro}>{t('journal.cover.emblem')}</div>
            <div className="flex flex-wrap gap-1">
              {EMBLEMS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => onUpdateCover({ emblem: em })}
                  className={cn(
                    'px-2 py-1 rounded-lg border text-[10.5px] font-medium capitalize cursor-pointer',
                    cover.emblem === em
                      ? 'border-[var(--route-primary)] bg-[var(--route-primary-soft)] text-[var(--route-ink)]'
                      : 'border-[#E6E0D4] dark:border-white/10 hover:bg-[var(--surface-hover)]'
                  )}
                >
                  {em}
                </button>
              ))}
            </div>
            {cover.emblem === 'monogram' && (
              <input
                type="text"
                value={cover.monogram}
                onChange={(e) =>
                  onUpdateCover({
                    monogram: e.target.value.toUpperCase().slice(0, 3),
                  })
                }
                placeholder="AB"
                maxLength={3}
                className="mt-1.5 w-24 h-7 rounded-lg border border-[var(--border-input)] bg-[#FAF7F1] dark:bg-[#192229] px-2 text-xs font-serif uppercase tracking-widest"
              />
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <div className={sectionMicro}>{t('journal.cover.plateStyle')}</div>
              <div className="flex gap-1">
                {(['plate', 'frame', 'none'] as CoverPlateStyle[]).map((ps) => (
                  <button
                    key={ps}
                    type="button"
                    onClick={() => onUpdateCover({ plateStyle: ps })}
                    className={cn(
                      'flex-1 py-1 rounded-lg border text-[10px] font-medium capitalize cursor-pointer',
                      cover.plateStyle === ps
                        ? 'border-[var(--route-primary)] bg-[var(--route-primary-soft)] text-[var(--route-ink)]'
                        : 'border-[#E6E0D4] dark:border-white/10'
                    )}
                  >
                    {ps}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div className={sectionMicro}>{t('journal.cover.metadata')}</div>
              <div className="flex gap-1">
                {(['ledger', 'inline', 'none'] as CoverMetadataLayout[]).map(
                  (ml) => (
                    <button
                      key={ml}
                      type="button"
                      onClick={() => onUpdateCover({ metadataLayout: ml })}
                      className={cn(
                        'flex-1 py-1 rounded-lg border text-[10px] font-medium capitalize cursor-pointer',
                        cover.metadataLayout === ml
                          ? 'border-[var(--route-primary)] bg-[var(--route-primary-soft)] text-[var(--route-ink)]'
                          : 'border-[#E6E0D4] dark:border-white/10'
                      )}
                    >
                      {ml}
                    </button>
                  )
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                ['goldFoil', t('journal.cover.foilFinish')],
                ['embossed', t('journal.cover.debossed')],
                ['showContours', t('journal.cover.contours')],
                ['showYearBadge', t('journal.cover.yearBadge')],
              ] as const
            ).map(([key, label]) => (
              <label
                key={key}
                className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg border border-[#EAE4D8] dark:border-white/10 text-[11px] cursor-pointer"
              >
                <span className="truncate">{label}</span>
                <input
                  type="checkbox"
                  checked={Boolean(cover[key])}
                  onChange={(e) => onUpdateCover({ [key]: e.target.checked })}
                />
              </label>
            ))}
          </div>

          {allTripImages.length > 0 && (
            <div className="pt-1 border-t border-[#EEE8DC] dark:border-white/10">
              <div className="flex items-center justify-between mb-1.5">
                <span className={sectionMicro + ' mb-0'}>
                  {t('journal.cover.photoWindow')}
                </span>
                {cover.coverPhotoAttachmentId && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateCover({ coverPhotoAttachmentId: null })
                    }
                    className="text-[10px] text-[var(--danger)] hover:underline cursor-pointer"
                  >
                    {t('app.remove')}
                  </button>
                )}
              </div>
              <div className="grid grid-cols-4 gap-1.5 max-h-24 overflow-y-auto atlas-scroll">
                {allTripImages.slice(0, 12).map((img) => (
                  <button
                    key={img.id}
                    type="button"
                    onClick={() =>
                      onUpdateCover({
                        coverPhotoAttachmentId:
                          cover.coverPhotoAttachmentId === img.id
                            ? null
                            : img.id,
                      })
                    }
                    className={cn(
                      'aspect-square rounded-lg overflow-hidden border-2 cursor-pointer',
                      cover.coverPhotoAttachmentId === img.id
                        ? 'border-[var(--route-primary)]'
                        : 'border-transparent opacity-85 hover:opacity-100'
                    )}
                  >
                    <img
                      src={api.attachments.url(img.id)}
                      alt={img.label}
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderFrontMatterStudio = () => {
    const { page1, page2 } = bookDesign;
    return (
      <div className="space-y-2.5">
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#EFE9DC] dark:bg-[#131B21]">
          {(['page1', 'page2', 'decorate'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFrontTab(tab)}
              className={cn(
                'py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors',
                frontTab === tab
                  ? 'bg-white dark:bg-[#23313A] text-[var(--ink-primary)] shadow-2xs'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
              )}
            >
              {t(`journal.frontMatter.tabs.${tab}`)}
            </button>
          ))}
        </div>

        {frontTab === 'page1' && (
          <div className="space-y-2.5">
            <div className={cn(cardSurface, 'p-3 space-y-2')}>
              <div className={sectionMicro}>{t('journal.frontMatter.layout')}</div>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  ['classic', 'editorial', 'colophon', 'scrapbook'] as FrontPage1Layout[]
                ).map((layout) => (
                  <button
                    key={layout}
                    type="button"
                    onClick={() => onUpdatePage1((prev) => ({ ...prev, layout }))}
                    className={cn(
                      'flex items-center justify-between gap-2 p-2 rounded-xl border text-left cursor-pointer transition-all',
                      page1.layout === layout
                        ? 'border-[var(--journal-handle-brass)] bg-[#F7F2E6] dark:bg-[#273640]'
                        : 'border-[#EAE4D8] dark:border-white/10 hover:border-[var(--journal-handle-brass)]/60'
                    )}
                  >
                    <span className="text-[11px] font-semibold capitalize text-[var(--ink-primary)]">
                      {layout}
                    </span>
                    <MiniPage1LayoutPreview layout={layout} />
                  </button>
                ))}
              </div>
            </div>

            <div className={cn(cardSurface, 'p-3 space-y-2')}>
              <div className={sectionMicro}>{t('journal.cover.inscription')}</div>
              <input
                type="text"
                value={page1.heading}
                onChange={(e) =>
                  onUpdatePage1((prev) => ({ ...prev, heading: e.target.value }))
                }
                placeholder={t('journal.frontMatter.page1HeadingLabel')}
                maxLength={80}
                className="w-full h-8 rounded-lg border border-[var(--border-input)] bg-[#FAF7F1] dark:bg-[#192229] px-2.5 text-xs"
              />
              <input
                type="text"
                value={page1.authorName}
                onChange={(e) =>
                  onUpdatePage1((prev) => ({ ...prev, authorName: e.target.value }))
                }
                placeholder={t('journal.frontMatter.authorPlaceholder')}
                maxLength={60}
                className="w-full h-8 rounded-lg border border-[var(--border-input)] bg-[#FAF7F1] dark:bg-[#192229] px-2.5 text-xs"
              />
              <textarea
                value={page1.dedication}
                onChange={(e) =>
                  onUpdatePage1((prev) => ({ ...prev, dedication: e.target.value }))
                }
                placeholder={t('journal.frontMatter.dedicationPlaceholder')}
                rows={2}
                maxLength={280}
                className="w-full rounded-lg border border-[var(--border-input)] bg-[#FAF7F1] dark:bg-[#192229] p-2 text-xs resize-none"
              />
              <div className="grid grid-cols-2 gap-1.5 pt-1">
                <label className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg border border-[#EAE4D8] dark:border-white/10 text-[11px] cursor-pointer">
                  <span>{t('journal.frontMatter.showEmblem')}</span>
                  <input
                    type="checkbox"
                    checked={page1.showEmblem}
                    onChange={(e) =>
                      onUpdatePage1((prev) => ({
                        ...prev,
                        showEmblem: e.target.checked,
                      }))
                    }
                  />
                </label>
                <label className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg border border-[#EAE4D8] dark:border-white/10 text-[11px] cursor-pointer">
                  <span>{t('journal.frontMatter.showStats')}</span>
                  <input
                    type="checkbox"
                    checked={page1.showStats}
                    onChange={(e) =>
                      onUpdatePage1((prev) => ({
                        ...prev,
                        showStats: e.target.checked,
                      }))
                    }
                  />
                </label>
              </div>
            </div>
          </div>
        )}

        {frontTab === 'page2' && (
          <div className="space-y-2.5">
            <div className={cn(cardSurface, 'p-3 space-y-2')}>
              <div className={sectionMicro}>{t('journal.frontMatter.layout')}</div>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  ['ruled', 'grid', 'timeline', 'ledger'] as FrontPage2Layout[]
                ).map((layout) => (
                  <button
                    key={layout}
                    type="button"
                    onClick={() => onUpdatePage2((prev) => ({ ...prev, layout }))}
                    className={cn(
                      'flex items-center justify-between gap-2 p-2 rounded-xl border text-left cursor-pointer transition-all',
                      page2.layout === layout
                        ? 'border-[var(--journal-handle-brass)] bg-[#F7F2E6] dark:bg-[#273640]'
                        : 'border-[#EAE4D8] dark:border-white/10 hover:border-[var(--journal-handle-brass)]/60'
                    )}
                  >
                    <span className="text-[11px] font-semibold capitalize text-[var(--ink-primary)]">
                      {layout}
                    </span>
                    <MiniPage2LayoutPreview layout={layout} />
                  </button>
                ))}
              </div>
            </div>

            <div className={cn(cardSurface, 'p-3 space-y-2')}>
              <input
                type="text"
                value={page2.heading}
                onChange={(e) =>
                  onUpdatePage2((prev) => ({ ...prev, heading: e.target.value }))
                }
                placeholder={t('atlas.journal.tocHeading')}
                maxLength={60}
                className="w-full h-8 rounded-lg border border-[var(--border-input)] bg-[#FAF7F1] dark:bg-[#192229] px-2.5 text-xs"
              />
              <input
                type="text"
                value={page2.subtitle}
                onChange={(e) =>
                  onUpdatePage2((prev) => ({ ...prev, subtitle: e.target.value }))
                }
                placeholder={t('journal.frontMatter.indexSubtitlePlaceholder')}
                maxLength={90}
                className="w-full h-8 rounded-lg border border-[var(--border-input)] bg-[#FAF7F1] dark:bg-[#192229] px-2.5 text-xs"
              />

              <div className="grid grid-cols-2 gap-1.5 pt-1">
                {(
                  [
                    ['showDates', t('journal.frontMatter.showDates')],
                    ['showCountries', t('journal.frontMatter.showCountries')],
                    ['showStopCounts', t('journal.frontMatter.showStopCounts')],
                    ['showThumbnails', t('journal.frontMatter.showThumbnails')],
                    ['showPageNumbers', t('journal.frontMatter.showPageNumbers')],
                    ['showDottedLeaders', t('journal.frontMatter.dottedLeaders')],
                  ] as const
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className="flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg border border-[#EAE4D8] dark:border-white/10 text-[11px] cursor-pointer"
                  >
                    <span className="truncate">{label}</span>
                    <input
                      type="checkbox"
                      checked={Boolean(page2[key])}
                      onChange={(e) =>
                        onUpdatePage2((prev) => ({
                          ...prev,
                          [key]: e.target.checked,
                        }))
                      }
                    />
                  </label>
                ))}
              </div>
            </div>
          </div>
        )}

        {frontTab === 'decorate' && (
          <div className="space-y-2.5">
            <div className="text-[11px] text-[var(--ink-muted)] px-1">
              {t('journal.toolbox.dragToAnyPageHint')}
            </div>

            <button
              type="button"
              draggable
              onDragStart={(e) =>
                attachToolboxDragData(e, {
                  kind: 'note',
                  variant: 'sticky',
                  showHeading: false,
                  stickyColor: 'yellow',
                })
              }
              onPointerDown={(e) =>
                handlePointerStart(
                  {
                    kind: 'note',
                    variant: 'sticky',
                    showHeading: false,
                    stickyColor: 'yellow',
                  },
                  e
                )
              }
              onClick={() => {
                onAddFrontMatterElement('page1', 'note', {
                  variant: 'sticky',
                  showHeading: false,
                  stickyColor: 'yellow',
                });
                if (!isSpread) onMinimizeToolbox();
              }}
              className={cn(
                interactiveCard,
                'px-3 py-2.5 flex items-center justify-between gap-3 text-left cursor-grab active:cursor-grabbing'
              )}
            >
              <div className="flex items-center gap-2 min-w-0">
                <FileText className="h-4 w-4 text-[var(--ink-secondary)] shrink-0" />
                <span className="text-[13px] font-semibold text-[var(--ink-primary)] truncate">
                  {t('journal.noteStyle.sticky')}
                </span>
              </div>
              <MiniNotePreview variant="sticky" showHeading={false} />
            </button>

            <button
              type="button"
              draggable
              onDragStart={(e) => attachToolboxDragData(e, { kind: 'quote' })}
              onPointerDown={(e) => handlePointerStart({ kind: 'quote' }, e)}
              onClick={() => {
                onAddFrontMatterElement('page1', 'quote');
                if (!isSpread) onMinimizeToolbox();
              }}
              className={cn(
                interactiveCard,
                'px-3 py-2.5 flex items-center justify-between gap-3 text-left cursor-grab active:cursor-grabbing'
              )}
            >
              <div className="flex items-center gap-2 min-w-0">
                <Sparkles className="h-4 w-4 text-[var(--journal-handle-brass)] shrink-0" />
                <span className="text-[13px] font-semibold text-[var(--ink-primary)] truncate">
                  {t('journal.elements.quote')}
                </span>
              </div>
              <MiniKeepsakePreview kind="quote" />
            </button>

            <div className={cn(cardSurface, 'p-3')}>
              <div className="flex items-center gap-2 mb-2">
                <Tag className="h-4 w-4 text-[var(--ink-secondary)]" />
                <span className="text-[13px] font-semibold text-[var(--ink-primary)]">
                  {t('journal.toolbox.stickersAndTapes')}
                </span>
              </div>
              <div className="flex gap-2 overflow-x-auto pb-1 atlas-scroll">
                {STICKER_CATALOG.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    draggable
                    onDragStart={(e) =>
                      attachToolboxDragData(e, {
                        kind: 'sticker',
                        stickerId: item.id,
                        colorVariant: stickerColorChoice,
                      })
                    }
                    onPointerDown={(e) =>
                      handlePointerStart(
                        {
                          kind: 'sticker',
                          stickerId: item.id,
                          colorVariant: stickerColorChoice,
                        },
                        e
                      )
                    }
                    title={t(item.labelKey)}
                    onClick={() => {
                      onAddFrontMatterElement('page1', 'sticker', {
                        stickerId: item.id,
                        colorVariant: stickerColorChoice,
                      });
                      if (!isSpread) onMinimizeToolbox();
                    }}
                    className="h-12 w-12 shrink-0 p-2 rounded-xl border border-[#E5DFD2] dark:border-white/10 bg-[#FAF7F1] dark:bg-[#1A242B] hover:border-[var(--journal-handle-brass)] cursor-grab active:cursor-grabbing flex items-center justify-center"
                  >
                    <StickerGraphic
                      stickerId={item.id}
                      colorVariant={stickerColorChoice}
                      className="w-full h-full"
                    />
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderChapterStudio = () => {
    const tripCountries = activeTrip?.countries ?? [];

    return (
      <div className="space-y-2.5">
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#EFE9DC] dark:bg-[#131B21]">
          {(
            [
              ['elements', t('journal.toolbox.tabElements')],
              ['keepsakes', t('journal.toolbox.tabKeepsakes')],
              ['page', t('journal.toolbox.tabPage')],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              data-testid={`journal-toolbox-tab-${id}`}
              onClick={() => setChapterTab(id)}
              className={cn(
                'py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer truncate transition-colors',
                chapterTab === id
                  ? 'bg-white dark:bg-[#23313A] text-[var(--ink-primary)] shadow-2xs'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
              )}
            >
              {label}
            </button>
          ))}
        </div>

        {chapterTab === 'elements' && (
          <div className="space-y-2.5">
            <div className={cn(cardSurface, 'p-2.5 space-y-2')}>
              <button
                type="button"
                disabled={mapUsed}
                draggable={!mapUsed}
                onDragStart={(e) => {
                  if (!mapUsed) {
                    attachToolboxDragData(e, {
                      kind: 'map',
                      mapStyle: mapStyleChoice,
                    });
                  }
                }}
                onPointerDown={(e) => {
                  if (!mapUsed) {
                    handlePointerStart({ kind: 'map', mapStyle: mapStyleChoice }, e);
                  }
                }}
                onClick={() => triggerAddChapter('map', { mapStyle: mapStyleChoice })}
                className={cn(
                  'w-full flex items-center justify-between gap-2.5 text-left rounded-xl p-1 -m-1',
                  mapUsed
                    ? 'opacity-60 cursor-not-allowed'
                    : 'cursor-grab active:cursor-grabbing hover:bg-[#F7F2E6]/70 dark:hover:bg-white/5'
                )}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <MapIcon className="h-4 w-4 text-[var(--ink-primary)] shrink-0" />
                    <span className="text-[13px] font-semibold text-[var(--ink-primary)] truncate">
                      {t('journal.elements.map')}
                    </span>
                  </div>
                  <div className="text-[11px] text-[var(--ink-muted)] font-numeric tabular-nums mt-0.5">
                    {mapUsed
                      ? t('journal.toolbox.usedCount', { used: 1, max: 1 })
                      : '(0/1)'}
                  </div>
                </div>
                <MiniMapPreview countryCode={firstCountryCode} style={mapStyleChoice} />
              </button>

              <div className="flex gap-1 pt-1 border-t border-[#EFE9DC] dark:border-white/10">
                {MAP_STYLE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setMapStyleChoice(opt.id)}
                    className={cn(
                      'flex-1 py-1 rounded-md text-[10.5px] font-medium cursor-pointer transition-colors',
                      mapStyleChoice === opt.id
                        ? 'bg-[var(--route-primary-soft)] text-[var(--route-ink)] font-semibold'
                        : 'text-[var(--ink-muted)] hover:bg-[var(--surface-hover)]'
                    )}
                  >
                    {t(opt.labelKey)}
                  </button>
                ))}
              </div>
            </div>

            <div className={cn(cardSurface, 'p-2.5 space-y-2')} data-testid="journal-toolbox-stamps-section">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Stamp className="h-4 w-4 text-[var(--ink-primary)] shrink-0" />
                  <span className="text-[13px] font-semibold text-[var(--ink-primary)] truncate">
                    {t('journal.elements.stamp')}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  {ARCHIVAL_INK_PALETTE.map((ink) => (
                    <button
                      key={ink.id}
                      type="button"
                      aria-label={t(ink.labelKey)}
                      onClick={() => setStampInkChoice(ink.id)}
                      className={cn(
                        'h-4 w-4 rounded-full border cursor-pointer transition-transform',
                        stampInkChoice === ink.id
                          ? 'border-[var(--ink-primary)] scale-115 ring-1 ring-[var(--focus-ring)]'
                          : 'border-black/20'
                      )}
                      style={{ backgroundColor: ink.swatchHex }}
                    />
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap gap-1">
                {STAMP_DESIGNS.map((design) => (
                  <button
                    key={design.id}
                    type="button"
                    data-testid={`journal-toolbox-stamp-style-${design.id}`}
                    onClick={() => setStampStyleChoice(design.id)}
                    className={cn(
                      'px-2 py-1 rounded-md text-[10px] font-medium shrink-0 cursor-pointer border transition-colors',
                      stampStyleChoice === design.id
                        ? 'border-[var(--route-primary)] bg-[var(--route-primary-soft)] text-[var(--route-ink)] font-semibold'
                        : 'border-[#E6E0D4] dark:border-white/10 text-[var(--ink-muted)] hover:bg-[var(--surface-hover)]'
                    )}
                  >
                    {t(design.labelKey)}
                  </button>
                ))}
              </div>

              {tripCountries.length === 0 ? (
                <div className="text-[11px] text-[var(--ink-muted)] italic py-1">
                  {t('journal.toolbox.noCountryStamps')}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-1.5">
                  {tripCountries.map((country) => {
                    const code = country.code.toUpperCase();
                    const placed = activeDoc
                      ? isStampCountryPlaced(activeDoc, code)
                      : false;
                    const countryName = getCountryName(code, locale) || code;
                    const payload: ToolboxDragPayload = {
                      kind: 'stamp',
                      countryCode: code,
                      stampStyle: stampStyleChoice,
                      inkColor: stampInkChoice,
                    };

                    return (
                      <button
                        key={code}
                        type="button"
                        data-testid={`journal-toolbox-stamp-${code}`}
                        disabled={placed}
                        draggable={!placed}
                        onDragStart={(e) => {
                          if (!placed) attachToolboxDragData(e, payload);
                        }}
                        onPointerDown={(e) => {
                          if (!placed) handlePointerStart(payload, e);
                        }}
                        onClick={() => triggerAddChapter('stamp', payload)}
                        className={cn(
                          'flex flex-col items-center gap-1 p-2 rounded-xl border text-center transition-all',
                          placed
                            ? 'border-[#EAE4D8] dark:border-white/10 opacity-55 cursor-not-allowed bg-[#FAF7F1]/50 dark:bg-white/5'
                            : 'border-[#E5DFD2] dark:border-white/12 bg-[#FAF7F1] dark:bg-[#192229] hover:border-[var(--journal-handle-brass)] cursor-grab active:cursor-grabbing'
                        )}
                      >
                        <MiniStampPreview
                          countryCode={code}
                          countryName={countryName}
                          hasUnderFoil={country.state === 'UnderFoil'}
                          stampStyle={stampStyleChoice}
                          inkColor={stampInkChoice}
                          isDark={isDark}
                        />
                        <span className="text-[11px] font-semibold text-[var(--ink-primary)] truncate max-w-full">
                          {countryName}
                        </span>
                        <span className="text-[9.5px] font-mono uppercase tracking-wider text-[var(--ink-muted)]">
                          {placed ? t('journal.toolbox.placed') : code}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className={cn(cardSurface, 'p-2.5 space-y-2')} data-testid="journal-toolbox-notes-section">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <FileText className="h-4 w-4 text-[var(--ink-primary)] shrink-0" />
                  <span className="text-[13px] font-semibold text-[var(--ink-primary)] truncate">
                    {t('journal.elements.note')}
                  </span>
                </div>
                <label className="inline-flex items-center gap-1.5 text-[10.5px] font-medium text-[var(--ink-secondary)] cursor-pointer select-none">
                  <span>{t('journal.toolbar.showHeading')}</span>
                  <input
                    type="checkbox"
                    data-testid="journal-toolbox-note-heading-toggle"
                    checked={noteShowHeadingChoice}
                    onChange={(e) => setNoteShowHeadingChoice(e.target.checked)}
                  />
                </label>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {NOTE_DESIGNS.map((spec) => {
                  const active = noteVariantChoice === spec.id;
                  const payload: ToolboxDragPayload = {
                    kind: 'note',
                    variant: spec.id,
                    showHeading: active
                      ? noteShowHeadingChoice
                      : spec.defaultShowHeading,
                    stickyColor: active ? noteTintChoice : spec.defaultTint,
                    fontFamily: noteFontChoice,
                  };
                  return (
                    <button
                      key={spec.id}
                      type="button"
                      data-testid={`journal-toolbox-note-${spec.id}`}
                      draggable
                      onDragStart={(e) => attachToolboxDragData(e, payload)}
                      onPointerDown={(e) => handlePointerStart(payload, e)}
                      onClick={() => {
                        selectNoteVariant(spec.id);
                        triggerAddChapter('note', {
                          variant: spec.id,
                          showHeading: active
                            ? noteShowHeadingChoice
                            : spec.defaultShowHeading,
                          stickyColor: active ? noteTintChoice : spec.defaultTint,
                          fontFamily: noteFontChoice,
                        });
                      }}
                      className={cn(
                        'flex flex-col items-center gap-1 p-1.5 rounded-xl border cursor-grab active:cursor-grabbing transition-all',
                        active
                          ? 'border-[var(--journal-handle-brass)] bg-[#F7F2E6] dark:bg-[#273640]'
                          : 'border-[#EAE4D8] dark:border-white/10 hover:border-[var(--journal-handle-brass)]/65'
                      )}
                    >
                      <MiniNotePreview
                        variant={spec.id}
                        showHeading={
                          active ? noteShowHeadingChoice : spec.defaultShowHeading
                        }
                        tint={active ? noteTintChoice : spec.defaultTint}
                      />
                      <span className="text-[10px] font-medium text-[var(--ink-primary)] truncate max-w-full">
                        {t(spec.labelKey)}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#EFE9DC] dark:border-white/10">
                <div className="flex items-center gap-1">
                  {selectedNoteSpec.usesPaperTint &&
                    NOTE_PAPER_TINTS.map((tint) => (
                      <button
                        key={tint.id}
                        type="button"
                        aria-label={t(tint.labelKey)}
                        onClick={() => setNoteTintChoice(tint.id)}
                        className={cn(
                          'h-4 w-4 rounded-full border cursor-pointer transition-transform',
                          noteTintChoice === tint.id
                            ? 'border-[var(--route-primary)] scale-115'
                            : 'border-black/20'
                        )}
                        style={{ backgroundColor: tint.bgHex }}
                      />
                    ))}
                </div>
                <div className="flex items-center gap-1">
                  {NOTE_FONT_FAMILIES.map((font) => (
                    <button
                      key={font.id}
                      type="button"
                      onClick={() => setNoteFontChoice(font.id)}
                      className={cn(
                        'px-1.5 py-0.5 rounded text-[10px] font-medium cursor-pointer',
                        noteFontChoice === font.id
                          ? 'bg-[var(--route-primary-soft)] text-[var(--route-ink)] font-semibold'
                          : 'text-[var(--ink-muted)] hover:bg-[var(--surface-hover)]'
                      )}
                    >
                      {t(font.labelKey)}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className={cn(cardSurface, 'p-2.5 space-y-2')}>
              <button
                type="button"
                draggable
                onDragStart={(e) =>
                  attachToolboxDragData(e, {
                    kind: 'stops',
                    scope: stopsScopeChoice.scope,
                    dayId: stopsScopeChoice.dayId,
                    dayNumber: stopsScopeChoice.dayNumber,
                    stopsLayout: stopsLayoutChoice,
                  })
                }
                onPointerDown={(e) =>
                  handlePointerStart(
                    {
                      kind: 'stops',
                      scope: stopsScopeChoice.scope,
                      dayId: stopsScopeChoice.dayId,
                      dayNumber: stopsScopeChoice.dayNumber,
                      stopsLayout: stopsLayoutChoice,
                    },
                    e
                  )
                }
                onClick={() =>
                  triggerAddChapter('stops', {
                    scope: stopsScopeChoice.scope,
                    dayId: stopsScopeChoice.dayId,
                    dayNumber: stopsScopeChoice.dayNumber,
                    stopsLayout: stopsLayoutChoice,
                  })
                }
                className="w-full flex items-center justify-between gap-2.5 text-left cursor-grab active:cursor-grabbing rounded-xl p-1 -m-1 hover:bg-[#F7F2E6]/70 dark:hover:bg-white/5"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <MapPin className="h-4 w-4 text-[var(--ink-primary)] shrink-0" />
                    <span className="text-[13px] font-semibold text-[var(--ink-primary)] truncate">
                      {t('journal.elements.stops')}
                    </span>
                  </div>
                  <div className="text-[11px] text-[var(--ink-muted)] mt-0.5">
                    {stopsScopeChoice.scope === 'day' && stopsScopeChoice.dayNumber
                      ? t('journal.toolbox.dayShort', {
                          day: stopsScopeChoice.dayNumber,
                        })
                      : t('journal.toolbox.allDays')}
                  </div>
                </div>
                <MiniStopsPreview layout={stopsLayoutChoice} />
              </button>

              <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-[#EFE9DC] dark:border-white/10">
                <div className="flex gap-1 overflow-x-auto atlas-scroll">
                  <button
                    type="button"
                    onClick={() => setStopsScopeChoice({ scope: 'all' })}
                    className={cn(
                      'px-2 py-0.5 rounded-md text-[10px] font-medium shrink-0 cursor-pointer',
                      stopsScopeChoice.scope === 'all'
                        ? 'bg-[var(--route-primary-soft)] text-[var(--route-ink)] font-semibold'
                        : 'text-[var(--ink-muted)] hover:bg-[var(--surface-hover)]'
                    )}
                  >
                    {t('journal.toolbox.allDays')}
                  </button>
                  {activeTripDays.map((d) => (
                    <button
                      key={d.dayId}
                      type="button"
                      onClick={() =>
                        setStopsScopeChoice({
                          scope: 'day',
                          dayId: d.dayId,
                          dayNumber: d.dayNumber ?? null,
                        })
                      }
                      className={cn(
                        'px-2 py-0.5 rounded-md text-[10px] font-medium shrink-0 cursor-pointer',
                        stopsScopeChoice.scope === 'day' &&
                          stopsScopeChoice.dayId === d.dayId
                          ? 'bg-[var(--route-primary-soft)] text-[var(--route-ink)] font-semibold'
                          : 'text-[var(--ink-muted)] hover:bg-[var(--surface-hover)]'
                      )}
                    >
                      {t('journal.toolbox.dayShort', { day: d.dayNumber })}
                    </button>
                  ))}
                </div>
                <div className="flex gap-0.5 shrink-0">
                  {STOPS_LAYOUT_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setStopsLayoutChoice(opt.id)}
                      className={cn(
                        'px-1.5 py-0.5 rounded text-[10px] font-medium cursor-pointer',
                        stopsLayoutChoice === opt.id
                          ? 'bg-[#EFE9DC] dark:bg-white/15 text-[var(--ink-primary)]'
                          : 'text-[var(--ink-muted)]'
                      )}
                    >
                      {t(opt.labelKey)}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className={cn(cardSurface, 'p-2.5 space-y-2')}>
              <button
                type="button"
                draggable
                onDragStart={(e) =>
                  attachToolboxDragData(e, {
                    kind: 'gallery',
                    scope: galleryScopeChoice.scope,
                    dayId: galleryScopeChoice.dayId,
                    dayNumber: galleryScopeChoice.dayNumber,
                    galleryLayout: galleryLayoutChoice,
                  })
                }
                onPointerDown={(e) =>
                  handlePointerStart(
                    {
                      kind: 'gallery',
                      scope: galleryScopeChoice.scope,
                      dayId: galleryScopeChoice.dayId,
                      dayNumber: galleryScopeChoice.dayNumber,
                      galleryLayout: galleryLayoutChoice,
                    },
                    e
                  )
                }
                onClick={() =>
                  triggerAddChapter('gallery', {
                    scope: galleryScopeChoice.scope,
                    dayId: galleryScopeChoice.dayId,
                    dayNumber: galleryScopeChoice.dayNumber,
                    galleryLayout: galleryLayoutChoice,
                  })
                }
                className="w-full flex items-center justify-between gap-2.5 text-left cursor-grab active:cursor-grabbing rounded-xl p-1 -m-1 hover:bg-[#F7F2E6]/70 dark:hover:bg-white/5"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <ImageIcon className="h-4 w-4 text-[var(--ink-primary)] shrink-0" />
                    <span className="text-[13px] font-semibold text-[var(--ink-primary)] truncate">
                      {t('journal.elements.gallery')}
                    </span>
                  </div>
                  <div className="text-[11px] text-[var(--ink-muted)] mt-0.5">
                    {t(
                      GALLERY_LAYOUT_OPTIONS.find((g) => g.id === galleryLayoutChoice)
                        ?.labelKey ?? 'journal.toolbox.galleryGrid'
                    )}
                  </div>
                </div>
                <MiniGalleryPreview
                  imageIds={activeTripImageIds}
                  layout={galleryLayoutChoice}
                />
              </button>

              <div className="flex items-center justify-between gap-1 pt-1 border-t border-[#EFE9DC] dark:border-white/10">
                <div className="flex gap-1 overflow-x-auto atlas-scroll">
                  <button
                    type="button"
                    onClick={() => setGalleryScopeChoice({ scope: 'all' })}
                    className={cn(
                      'px-2 py-0.5 rounded-md text-[10px] font-medium shrink-0 cursor-pointer',
                      galleryScopeChoice.scope === 'all'
                        ? 'bg-[var(--route-primary-soft)] text-[var(--route-ink)] font-semibold'
                        : 'text-[var(--ink-muted)] hover:bg-[var(--surface-hover)]'
                    )}
                  >
                    {t('journal.toolbox.allDays')}
                  </button>
                  {activeTripDays.map((d) => (
                    <button
                      key={d.dayId}
                      type="button"
                      onClick={() =>
                        setGalleryScopeChoice({
                          scope: 'day',
                          dayId: d.dayId,
                          dayNumber: d.dayNumber ?? null,
                        })
                      }
                      className={cn(
                        'px-2 py-0.5 rounded-md text-[10px] font-medium shrink-0 cursor-pointer',
                        galleryScopeChoice.scope === 'day' &&
                          galleryScopeChoice.dayId === d.dayId
                          ? 'bg-[var(--route-primary-soft)] text-[var(--route-ink)] font-semibold'
                          : 'text-[var(--ink-muted)] hover:bg-[var(--surface-hover)]'
                      )}
                    >
                      {t('journal.toolbox.dayShort', { day: d.dayNumber })}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex gap-1">
                {GALLERY_LAYOUT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setGalleryLayoutChoice(opt.id)}
                    className={cn(
                      'flex-1 py-1 rounded-md text-[10px] font-medium cursor-pointer',
                      galleryLayoutChoice === opt.id
                        ? 'bg-[var(--route-primary-soft)] text-[var(--route-ink)] font-semibold'
                        : 'text-[var(--ink-muted)] hover:bg-[var(--surface-hover)]'
                    )}
                  >
                    {t(opt.labelKey)}
                  </button>
                ))}
              </div>
            </div>

            <div className={cn(cardSurface, 'p-2.5 space-y-2')}>
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setShowPhotoDrawer((v) => !v)}
                  className="flex items-center gap-2 text-left flex-1 min-w-0 cursor-pointer"
                >
                  <Camera className="h-4 w-4 text-[var(--ink-primary)] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold text-[var(--ink-primary)] truncate">
                      {t('journal.elements.photo')}
                    </div>
                    <div className="text-[10.5px] text-[var(--ink-muted)]">
                      {activeTripImageIds.length > 0
                        ? t('journal.toolbox.pickOrUpload')
                        : t('journal.toolbox.uploadPhotos')}
                    </div>
                  </div>
                </button>
                <MiniPhotoStackPreview imageIds={activeTripImageIds} />
              </div>

              <div className="flex gap-1">
                {PHOTO_FRAME_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPhotoFrameChoice(opt.id)}
                    className={cn(
                      'flex-1 py-1 rounded-md text-[10px] font-medium cursor-pointer truncate',
                      photoFrameChoice === opt.id
                        ? 'bg-[var(--route-primary-soft)] text-[var(--route-ink)] font-semibold'
                        : 'text-[var(--ink-muted)] hover:bg-[var(--surface-hover)]'
                    )}
                  >
                    {t(opt.labelKey)}
                  </button>
                ))}
              </div>

              <div className="flex gap-1.5">
                <button
                  type="button"
                  disabled={isUploadingPhoto}
                  onClick={() => fileInputRef.current?.click()}
                  className="flex-1 h-8 rounded-lg border border-dashed border-[var(--border-input)] hover:border-[var(--journal-handle-brass)] text-[11px] font-medium text-[var(--ink-primary)] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>
                    {isUploadingPhoto
                      ? t('app.loading')
                      : t('journal.toolbox.uploadPhotos')}
                  </span>
                </button>
                {activeTripImageIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowPhotoDrawer((v) => !v)}
                    className="h-8 px-2.5 rounded-lg border border-[#E6E0D4] dark:border-white/10 text-[11px] font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-hover)] cursor-pointer"
                  >
                    {showPhotoDrawer ? t('app.close') : `(${activeTripImageIds.length})`}
                  </button>
                )}
              </div>

              {showPhotoDrawer && activeTrip && activeTrip.images.length > 0 && (
                <div className="grid grid-cols-3 gap-1.5 max-h-32 overflow-y-auto atlas-scroll pt-1 border-t border-[#EFE9DC] dark:border-white/10">
                  {activeTrip.images.map((img) => {
                    const payload: ToolboxDragPayload = {
                      kind: 'photo',
                      attachmentId: img.id,
                      caption: img.label,
                      photoFrame: photoFrameChoice,
                    };
                    return (
                      <button
                        key={img.id}
                        type="button"
                        draggable
                        onDragStart={(e) => attachToolboxDragData(e, payload)}
                        onPointerDown={(e) => handlePointerStart(payload, e)}
                        onClick={() => triggerAddChapter('photo', payload)}
                        className="aspect-square rounded-lg overflow-hidden border border-[#E5DFD2] hover:border-[var(--journal-handle-brass)] cursor-grab active:cursor-grabbing"
                      >
                        <img
                          src={api.attachments.url(img.id)}
                          alt={img.label}
                          className="w-full h-full object-cover"
                        />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className={cn(cardSurface, 'p-2.5 space-y-2')}>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Tag className="h-4 w-4 text-[var(--ink-primary)]" />
                  <span className="text-[13px] font-semibold text-[var(--ink-primary)]">
                    {t('journal.toolbox.stickersAndTapes')}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  {STICKER_COLOR_VARIANT_IDS.map((cv) => (
                    <button
                      key={cv}
                      type="button"
                      aria-label={t(STICKER_COLOR_VARIANTS[cv].labelKey)}
                      onClick={() => setStickerColorChoice(cv)}
                      className={cn(
                        'h-4 w-4 rounded-full border cursor-pointer transition-transform',
                        stickerColorChoice === cv
                          ? 'border-[var(--ink-primary)] scale-115'
                          : 'border-black/20'
                      )}
                      style={{
                        backgroundColor: STICKER_COLOR_VARIANTS[cv].cssColor,
                      }}
                    />
                  ))}
                </div>
              </div>
              <div className="flex gap-2 overflow-x-auto pb-1 atlas-scroll">
                {STICKER_CATALOG.map((item) => {
                  const payload: ToolboxDragPayload = {
                    kind: 'sticker',
                    stickerId: item.id,
                    colorVariant: stickerColorChoice,
                  };
                  return (
                    <button
                      key={item.id}
                      type="button"
                      draggable
                      onDragStart={(e) => attachToolboxDragData(e, payload)}
                      onPointerDown={(e) => handlePointerStart(payload, e)}
                      title={t(item.labelKey)}
                      onClick={() => triggerAddChapter('sticker', payload)}
                      className="h-12 w-12 shrink-0 p-2 rounded-xl border border-[#E5DFD2] dark:border-white/10 bg-[#FAF7F1] dark:bg-[#1A242B] hover:border-[var(--journal-handle-brass)] cursor-grab active:cursor-grabbing flex items-center justify-center"
                    >
                      <StickerGraphic
                        stickerId={item.id}
                        colorVariant={stickerColorChoice}
                        className="w-full h-full"
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {chapterTab === 'keepsakes' && (
          <div className="space-y-2.5" data-testid="journal-toolbox-keepsakes-section">
            <div className={cn(cardSurface, 'p-2.5 space-y-2')}>
              <button
                type="button"
                data-testid="journal-toolbox-add-checklist"
                draggable
                onDragStart={(e) =>
                  attachToolboxDragData(e, {
                    kind: 'checklist',
                    checklistTint: 'cream',
                  })
                }
                onPointerDown={(e) =>
                  handlePointerStart(
                    { kind: 'checklist', checklistTint: 'cream' },
                    e
                  )
                }
                onClick={() =>
                  triggerAddChapter('checklist', { checklistTint: 'cream' })
                }
                className="w-full flex items-center justify-between gap-2.5 text-left cursor-grab active:cursor-grabbing"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <CheckSquare className="h-4 w-4 text-[var(--route-ink)] shrink-0" />
                    <span className="text-[13px] font-semibold text-[var(--ink-primary)] truncate">
                      {t('journal.elements.checklist')}
                    </span>
                  </div>
                  <div className="text-[10.5px] text-[var(--ink-muted)] mt-0.5">
                    {t('journal.toolbox.checklistHint')}
                  </div>
                </div>
                <MiniKeepsakePreview kind="checklist" />
              </button>
            </div>

            <div className={cn(cardSurface, 'p-2.5 space-y-2')}>
              <button
                type="button"
                data-testid="journal-toolbox-add-location-pin"
                draggable
                onDragStart={(e) =>
                  attachToolboxDragData(e, {
                    kind: 'location-pin',
                    locationPinStyle: locationPinStyleChoice,
                  })
                }
                onPointerDown={(e) =>
                  handlePointerStart(
                    {
                      kind: 'location-pin',
                      locationPinStyle: locationPinStyleChoice,
                    },
                    e
                  )
                }
                onClick={() =>
                  triggerAddChapter('location-pin', {
                    locationPinStyle: locationPinStyleChoice,
                  })
                }
                className="w-full flex items-center justify-between gap-2.5 text-left cursor-grab active:cursor-grabbing"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Compass className="h-4 w-4 text-[var(--route-ink)] shrink-0" />
                    <span className="text-[13px] font-semibold text-[var(--ink-primary)] truncate">
                      {t('journal.elements.locationPin')}
                    </span>
                  </div>
                  <div className="text-[10.5px] text-[var(--ink-muted)] mt-0.5">
                    {t('journal.toolbox.locationPinHint')}
                  </div>
                </div>
                <MiniKeepsakePreview kind="location-pin" />
              </button>
              <div className="flex gap-1 pt-1 border-t border-[#EFE9DC] dark:border-white/10">
                {LOCATION_PIN_STYLE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setLocationPinStyleChoice(opt.id)}
                    className={cn(
                      'flex-1 py-0.5 rounded text-[10px] font-medium cursor-pointer',
                      locationPinStyleChoice === opt.id
                        ? 'bg-[var(--route-primary-soft)] text-[var(--route-ink)] font-semibold'
                        : 'text-[var(--ink-muted)]'
                    )}
                  >
                    {t(opt.labelKey)}
                  </button>
                ))}
              </div>
            </div>

            <div className={cn(cardSurface, 'p-2.5 space-y-2')}>
              <button
                type="button"
                data-testid="journal-toolbox-add-divider"
                draggable
                onDragStart={(e) =>
                  attachToolboxDragData(e, {
                    kind: 'divider',
                    dividerStyle: dividerStyleChoice,
                    inkColor: dividerInkChoice,
                  })
                }
                onPointerDown={(e) =>
                  handlePointerStart(
                    {
                      kind: 'divider',
                      dividerStyle: dividerStyleChoice,
                      inkColor: dividerInkChoice,
                    },
                    e
                  )
                }
                onClick={() =>
                  triggerAddChapter('divider', {
                    dividerStyle: dividerStyleChoice,
                    inkColor: dividerInkChoice,
                  })
                }
                className="w-full flex items-center justify-between gap-2.5 text-left cursor-grab active:cursor-grabbing"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <MinusIcon className="h-4 w-4 text-[var(--route-ink)] shrink-0" />
                    <span className="text-[13px] font-semibold text-[var(--ink-primary)] truncate">
                      {t('journal.elements.divider')}
                    </span>
                  </div>
                  <div className="text-[10.5px] text-[var(--ink-muted)] mt-0.5">
                    {t('journal.toolbox.dividerHint')}
                  </div>
                </div>
                <MiniKeepsakePreview kind="divider" />
              </button>
              <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-[#EFE9DC] dark:border-white/10">
                <div className="flex gap-1">
                  {DIVIDER_STYLE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setDividerStyleChoice(opt.id)}
                      className={cn(
                        'px-1.5 py-0.5 rounded text-[10px] font-medium cursor-pointer',
                        dividerStyleChoice === opt.id
                          ? 'bg-[var(--route-primary-soft)] text-[var(--route-ink)] font-semibold'
                          : 'text-[var(--ink-muted)]'
                      )}
                    >
                      {t(opt.labelKey)}
                    </button>
                  ))}
                </div>
                <div className="flex gap-1 shrink-0">
                  {ARCHIVAL_INK_PALETTE.slice(0, 3).map((ink) => (
                    <button
                      key={ink.id}
                      type="button"
                      aria-label={t(ink.labelKey)}
                      onClick={() => setDividerInkChoice(ink.id)}
                      className={cn(
                        'h-3.5 w-3.5 rounded-full border cursor-pointer',
                        dividerInkChoice === ink.id
                          ? 'border-[var(--ink-primary)] scale-115'
                          : 'border-black/20'
                      )}
                      style={{ backgroundColor: ink.swatchHex }}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className={cn(cardSurface, 'p-2.5 space-y-2')}>
              <button
                type="button"
                data-testid="journal-toolbox-add-photo-strip"
                draggable
                onDragStart={(e) =>
                  attachToolboxDragData(e, {
                    kind: 'photo-strip',
                    photoStripStyle: photoStripStyleChoice,
                    attachmentIds: activeTripImageIds.slice(0, 3),
                  })
                }
                onPointerDown={(e) =>
                  handlePointerStart(
                    {
                      kind: 'photo-strip',
                      photoStripStyle: photoStripStyleChoice,
                      attachmentIds: activeTripImageIds.slice(0, 3),
                    },
                    e
                  )
                }
                onClick={() =>
                  triggerAddChapter('photo-strip', {
                    photoStripStyle: photoStripStyleChoice,
                    attachmentIds: activeTripImageIds.slice(0, 3),
                  })
                }
                className="w-full flex items-center justify-between gap-2.5 text-left cursor-grab active:cursor-grabbing"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Film className="h-4 w-4 text-[var(--route-ink)] shrink-0" />
                    <span className="text-[13px] font-semibold text-[var(--ink-primary)] truncate">
                      {t('journal.elements.photoStrip')}
                    </span>
                  </div>
                  <div className="text-[10.5px] text-[var(--ink-muted)] mt-0.5">
                    {t('journal.toolbox.photoStripHint')}
                  </div>
                </div>
                <MiniKeepsakePreview kind="photo-strip" />
              </button>
              <div className="flex gap-1 pt-1 border-t border-[#EFE9DC] dark:border-white/10">
                {PHOTO_STRIP_STYLE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPhotoStripStyleChoice(opt.id)}
                    className={cn(
                      'flex-1 py-0.5 rounded text-[10px] font-medium cursor-pointer',
                      photoStripStyleChoice === opt.id
                        ? 'bg-[var(--route-primary-soft)] text-[var(--route-ink)] font-semibold'
                        : 'text-[var(--ink-muted)]'
                    )}
                  >
                    {t(opt.labelKey)}
                  </button>
                ))}
              </div>
            </div>

            <div className={cn(cardSurface, 'p-2.5 space-y-2')}>
              <button
                type="button"
                draggable
                onDragStart={(e) =>
                  attachToolboxDragData(e, {
                    kind: 'ticket',
                    ticketMode: ticketModeChoice,
                  })
                }
                onPointerDown={(e) =>
                  handlePointerStart(
                    { kind: 'ticket', ticketMode: ticketModeChoice },
                    e
                  )
                }
                onClick={() =>
                  triggerAddChapter('ticket', { ticketMode: ticketModeChoice })
                }
                className="w-full flex items-center justify-between gap-2.5 text-left cursor-grab active:cursor-grabbing"
              >
                <span className="text-[13px] font-semibold text-[var(--ink-primary)] truncate">
                  {t('journal.elements.ticket')}
                </span>
                <MiniKeepsakePreview kind="ticket" />
              </button>
              <div className="flex gap-1 pt-1 border-t border-[#EFE9DC] dark:border-white/10">
                {TICKET_MODE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setTicketModeChoice(opt.id)}
                    className={cn(
                      'flex-1 py-0.5 rounded text-[10px] font-medium cursor-pointer truncate',
                      ticketModeChoice === opt.id
                        ? 'bg-[var(--route-primary-soft)] text-[var(--route-ink)] font-semibold'
                        : 'text-[var(--ink-muted)]'
                    )}
                  >
                    {t(opt.labelKey)}
                  </button>
                ))}
              </div>
            </div>

            <div className={cn(cardSurface, 'p-2.5 space-y-2')}>
              <button
                type="button"
                draggable
                onDragStart={(e) =>
                  attachToolboxDragData(e, {
                    kind: 'weather',
                    weatherCondition: weatherCondChoice,
                    weatherUnit: weatherUnitChoice,
                  })
                }
                onPointerDown={(e) =>
                  handlePointerStart(
                    {
                      kind: 'weather',
                      weatherCondition: weatherCondChoice,
                      weatherUnit: weatherUnitChoice,
                    },
                    e
                  )
                }
                onClick={() =>
                  triggerAddChapter('weather', {
                    weatherCondition: weatherCondChoice,
                    weatherUnit: weatherUnitChoice,
                  })
                }
                className="w-full flex items-center justify-between gap-2.5 text-left cursor-grab active:cursor-grabbing"
              >
                <span className="text-[13px] font-semibold text-[var(--ink-primary)] truncate">
                  {t('journal.elements.weather')}
                </span>
                <MiniKeepsakePreview kind="weather" />
              </button>
              <div className="flex items-center justify-between gap-1 pt-1 border-t border-[#EFE9DC] dark:border-white/10">
                <div className="flex gap-1 overflow-x-auto atlas-scroll">
                  {WEATHER_CONDITION_OPTIONS.slice(0, 4).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setWeatherCondChoice(opt.id)}
                      className={cn(
                        'px-1.5 py-0.5 rounded text-[10px] font-medium shrink-0 cursor-pointer',
                        weatherCondChoice === opt.id
                          ? 'bg-[var(--route-primary-soft)] text-[var(--route-ink)] font-semibold'
                          : 'text-[var(--ink-muted)]'
                      )}
                    >
                      {t(opt.labelKey)}
                    </button>
                  ))}
                </div>
                <div className="flex gap-0.5 shrink-0">
                  {(['C', 'F'] as const).map((unit) => (
                    <button
                      key={unit}
                      type="button"
                      onClick={() => setWeatherUnitChoice(unit)}
                      className={cn(
                        'px-1.5 py-0.5 rounded text-[10px] font-semibold cursor-pointer',
                        weatherUnitChoice === unit
                          ? 'bg-[var(--route-primary-soft)] text-[var(--route-ink)]'
                          : 'text-[var(--ink-muted)]'
                      )}
                    >
                      °{unit}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className={cn(cardSurface, 'p-2.5 space-y-2')}>
              <button
                type="button"
                draggable
                onDragStart={(e) =>
                  attachToolboxDragData(e, {
                    kind: 'quote',
                    quoteStyle: quoteStyleChoice,
                  })
                }
                onPointerDown={(e) =>
                  handlePointerStart(
                    { kind: 'quote', quoteStyle: quoteStyleChoice },
                    e
                  )
                }
                onClick={() =>
                  triggerAddChapter('quote', { quoteStyle: quoteStyleChoice })
                }
                className="w-full flex items-center justify-between gap-2.5 text-left cursor-grab active:cursor-grabbing"
              >
                <span className="text-[13px] font-semibold text-[var(--ink-primary)] truncate">
                  {t('journal.elements.quote')}
                </span>
                <MiniKeepsakePreview kind="quote" />
              </button>
              <div className="flex gap-1 pt-1 border-t border-[#EFE9DC] dark:border-white/10">
                {QUOTE_STYLE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setQuoteStyleChoice(opt.id)}
                    className={cn(
                      'flex-1 py-0.5 rounded text-[10px] font-medium cursor-pointer',
                      quoteStyleChoice === opt.id
                        ? 'bg-[var(--route-primary-soft)] text-[var(--route-ink)] font-semibold'
                        : 'text-[var(--ink-muted)]'
                    )}
                  >
                    {t(opt.labelKey)}
                  </button>
                ))}
              </div>
            </div>

            <div className={cn(cardSurface, 'p-2.5 space-y-2')}>
              <button
                type="button"
                draggable
                onDragStart={(e) =>
                  attachToolboxDragData(e, {
                    kind: 'stats',
                    statsStyle: statsStyleChoice,
                    distanceUnit: statsUnitChoice,
                  })
                }
                onPointerDown={(e) =>
                  handlePointerStart(
                    {
                      kind: 'stats',
                      statsStyle: statsStyleChoice,
                      distanceUnit: statsUnitChoice,
                    },
                    e
                  )
                }
                onClick={() =>
                  triggerAddChapter('stats', {
                    statsStyle: statsStyleChoice,
                    distanceUnit: statsUnitChoice,
                  })
                }
                className="w-full flex items-center justify-between gap-2.5 text-left cursor-grab active:cursor-grabbing"
              >
                <span className="text-[13px] font-semibold text-[var(--ink-primary)] truncate">
                  {t('journal.elements.stats')}
                </span>
                <MiniKeepsakePreview kind="stats" />
              </button>
              <div className="flex items-center justify-between gap-1 pt-1 border-t border-[#EFE9DC] dark:border-white/10">
                <div className="flex gap-1">
                  {STATS_STYLE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setStatsStyleChoice(opt.id)}
                      className={cn(
                        'px-2 py-0.5 rounded text-[10px] font-medium cursor-pointer',
                        statsStyleChoice === opt.id
                          ? 'bg-[var(--route-primary-soft)] text-[var(--route-ink)] font-semibold'
                          : 'text-[var(--ink-muted)]'
                      )}
                    >
                      {t(opt.labelKey)}
                    </button>
                  ))}
                </div>
                <div className="flex gap-1">
                  {(['km', 'mi'] as const).map((unit) => (
                    <button
                      key={unit}
                      type="button"
                      onClick={() => setStatsUnitChoice(unit)}
                      className={cn(
                        'px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase cursor-pointer',
                        statsUnitChoice === unit
                          ? 'bg-[var(--route-primary-soft)] text-[var(--route-ink)]'
                          : 'text-[var(--ink-muted)]'
                      )}
                    >
                      {unit}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {chapterTab === 'page' && (
          <div className="space-y-2.5">
            {(onAutoArrangePage || onAutoFillChapter) && (
              <div className={cn(cardSurface, 'p-3 space-y-2')}>
                <div className={sectionMicro}>{t('journal.layout.smartSection')}</div>
                {onAutoArrangePage && (
                  <button
                    type="button"
                    data-testid="journal-auto-arrange-page"
                    onClick={() => {
                      onAutoArrangePage();
                      if (!isSpread) onMinimizeToolbox();
                    }}
                    className="w-full h-9 px-3 rounded-xl border border-[#DFD5BE] dark:border-white/12 bg-[#F8F3E6] dark:bg-[#273640] hover:border-[var(--journal-handle-brass)] text-xs font-semibold text-[var(--ink-primary)] inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Wand2 className="h-3.5 w-3.5 text-[var(--journal-handle-brass)]" />
                    <span>{t('journal.layout.autoArrange')}</span>
                  </button>
                )}
                {onAutoFillChapter && (
                  <button
                    type="button"
                    data-testid="journal-auto-fill-chapter"
                    onClick={() => {
                      onAutoFillChapter();
                      if (!isSpread) onMinimizeToolbox();
                    }}
                    className="w-full h-9 px-3 rounded-xl border border-[#E5DFD2] dark:border-white/12 hover:border-[var(--journal-handle-brass)] text-xs font-medium text-[var(--ink-primary)] inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-[var(--route-ink)]" />
                    <span>{t('journal.layout.autoFillChapter')}</span>
                  </button>
                )}
              </div>
            )}

            <div className={cn(cardSurface, 'p-3 space-y-2')}>
              <div className={sectionMicro}>{t('journal.toolbox.pageActions')}</div>
              <button
                type="button"
                onClick={() => {
                  onAddPage();
                  if (!isSpread) onMinimizeToolbox();
                }}
                className="w-full h-9 px-3 rounded-xl border border-[#E5DFD2] dark:border-white/12 hover:border-[var(--journal-handle-brass)] text-xs font-medium text-[var(--ink-primary)] inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <FilePlus2 className="h-3.5 w-3.5 text-[var(--route-ink)]" />
                <span>{t('journal.toolbox.addPage')}</span>
              </button>

              {canDeleteCurrentPage && (
                <button
                  type="button"
                  onClick={() => {
                    onDeletePage();
                    if (!isSpread) onMinimizeToolbox();
                  }}
                  className="w-full h-9 px-3 rounded-xl border border-[var(--danger)]/35 text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger-soft)] inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{t('journal.toolbox.deletePage')}</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <aside
      data-testid="journal-design-toolbox"
      data-no-book-swipe="true"
      style={{
        position: 'fixed',
        left: panelPos.x,
        top: panelPos.y,
        width: isSpread ? 324 : 'min(324px, calc(100vw - 24px))',
        zIndex: 62,
      }}
      className={cn(
        'rounded-[20px] border border-[#E2DAC9] dark:border-white/12 bg-[#FAF6EE]/96 dark:bg-[#19232B]/96 shadow-[0_18px_48px_rgba(24,18,10,0.22)] backdrop-blur-xl flex flex-col overflow-hidden select-none',
        isSpread ? 'max-h-[calc(100dvh-96px)]' : 'max-h-[68dvh]'
      )}
    >
      {sharedFileInput}

      <div
        onPointerDown={onStartPanelDrag}
        style={{ touchAction: 'none' }}
        className="px-3.5 py-2.5 border-b border-[#EAE3D4] dark:border-white/10 flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing shrink-0"
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="h-7 w-7 rounded-lg bg-[#EFE8D8] dark:bg-white/10 text-[var(--route-ink)] inline-flex items-center justify-center shrink-0">
            <GripHorizontal className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 className="text-[13px] font-bold tracking-tight text-[var(--ink-primary)] truncate leading-tight">
              {t('journal.toolbox.title')}
            </h3>
            <p className="text-[10.5px] text-[var(--ink-muted)] truncate leading-tight">
              {contextSubtitle}
            </p>
          </div>
        </div>
        <button
          type="button"
          data-testid="journal-toolbox-minimize"
          onClick={onMinimizeToolbox}
          aria-label={t('journal.toolbox.minimize')}
          title={t('journal.toolbox.minimize')}
          className="h-8 w-8 rounded-xl inline-flex items-center justify-center text-[var(--ink-secondary)] hover:bg-[#EFE8D8] dark:hover:bg-white/10 hover:text-[var(--ink-primary)] cursor-pointer transition-colors shrink-0"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain atlas-scroll p-3">
        {contextMode === 'cover' && renderCoverStudio()}
        {contextMode === 'front-matter' && renderFrontMatterStudio()}
        {contextMode === 'chapter' && renderChapterStudio()}
      </div>

      <div className="px-3.5 py-1.5 border-t border-[#EAE3D4] dark:border-white/10 flex items-center justify-between text-[10px] text-[var(--ink-muted)] shrink-0">
        <span className="inline-flex items-center gap-1 truncate">
          <Plus className="h-3 w-3 shrink-0" />
          {t('journal.toolbox.dragToAnyPageHint')}
        </span>
      </div>
    </aside>
  );
}
