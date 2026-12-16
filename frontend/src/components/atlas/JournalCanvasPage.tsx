import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  EyeOff,
  FilePlus2,
  Frame,
  GitCommitVertical,
  Image as ImageIcon,
  List,
  Lock,
  MapPin,
  Pencil,
  RotateCcw,
  RotateCw,
  Trash2,
  Unlock,
} from 'lucide-react';
import { api } from '@/lib/api';
import type {
  JournalDayDto,
  JournalImageDto,
  JournalTripDto,
} from '@/lib/types';
import { cn } from '@/lib/utils';
import {
  countryStampAngle,
  formatVisitDateRange,
  getCountryName,
} from './atlasMath';
import {
  applyNoteEdgeResize,
  applySpreadCornerResize,
  applySpreadDrag,
  bringForward,
  computeNoteAutoGrowHeight,
  computePinchTwistDelta,
  nudgeRotation,
  resolveSpreadPageOwnership,
  sendBackward,
  snapRotation,
  type CornerHandle,
  type EdgeHandle,
  type Point2D,
} from './canvasTransform';
import type { CountriesDataset } from './countriesData';
import {
  MAX_FONT_SCALE,
  MAX_NOTE_LENGTH,
  MIN_FONT_SCALE,
  NOTE_VARIANTS,
  PHOTO_FRAME_STYLES,
  STICKER_COLOR_VARIANT_IDS,
  STICKY_COLORS,
  resolveImagesForScope,
  resolveStopsForScope,
  type GalleryElement,
  type JournalElement,
  type JournalPageDoc,
  type JournalScopeDay,
  type MapElement,
  type NoteElement,
  type NoteVariant,
  type PhotoElement,
  type StampElement,
  type StickerColorVariant,
  type StickerElement,
  type StickyColor,
  type StopsElement,
} from './journalDocument';
import { drawJournalMapPlate } from './journalPlateRenderer';
import { STICKER_COLOR_VARIANTS, StickerGraphic } from './StickerPack';

export const JOURNAL_TOOL_DRAG_MIME = 'application/x-wegmarkerl-journal-tool';
const LONG_PRESS_MS = 500;
const LONG_PRESS_MOVE_TOLERANCE_PX = 10;

const STICKY_SWATCH_CSS: Record<StickyColor, string> = {
  yellow: '#fae99e',
  sage: '#cde1c8',
  rose: '#f4d3de',
  sky: '#cae3f7',
};

export interface JournalToolDropPayload {
  type: JournalElement['type'];
  scope?: 'all' | 'day';
  dayId?: string | null;
  dayNumber?: number | null;
  stickerId?: StickerElement['stickerId'];
  colorVariant?: StickerColorVariant;
  noteVariant?: NoteVariant;
  stickyColor?: StickyColor;
}

export interface QuickAddPositionContext {
  side: 'left' | 'right';
  pageId: string | null;
  x: number;
  y: number;
  clientX: number;
  clientY: number;
}

export interface JournalCanvasPageProps {
  trip: JournalTripDto;
  pageDoc: JournalPageDoc;
  dataset: CountriesDataset;
  isDark: boolean;
  locale: string;
  renderScale?: number;
  isInteractive: boolean;
  readOnly?: boolean;
  designMode?: boolean;
  isChapterOpenerRight?: boolean;
  shareToken?: string;
  selectedElementId?: string | null;
  editingNoteId?: string | null;
  /** Unified 2-page spread mode: renders leftPage (pageDoc) and rightPageDoc across one seamless canvas. */
  isSpreadUnified?: boolean;
  rightPageDoc?: JournalPageDoc | null;
  isRightChapterOpener?: boolean;
  isRightPadding?: boolean;
  leftPageNumber?: number;
  rightPageNumber?: number;
  /** Optional partner page for single-page / flip rendering of elements straddling the center fold. */
  partnerStraddlePageDoc?: JournalPageDoc | null;
  partnerStraddleSide?: 'left' | 'right';
  onSelectElement?: (elementId: string | null) => void;
  onSetEditingNoteId?: (elementId: string | null) => void;
  onMutatePageElements?: (
    pageId: string,
    updater: (elements: readonly JournalElement[]) => JournalElement[],
    options?: { recordHistory?: boolean; immediate?: boolean }
  ) => void;
  onMoveElementAcrossSpread?: (
    fromPageId: string,
    targetSide: 'left' | 'right',
    nextElement: JournalElement,
    options?: { recordHistory?: boolean; immediate?: boolean }
  ) => void;
  onDuplicateElement?: (pageId: string, elementId: string) => void;
  onGestureStart?: () => void;
  onGestureEnd?: () => void;
  onDropTool?: (
    pageId: string,
    payload: JournalToolDropPayload,
    dropPosPct: { x: number; y: number }
  ) => void;
  onDropToolOnSpread?: (
    targetSide: 'left' | 'right',
    payload: JournalToolDropPayload,
    dropPosPct: { x: number; y: number }
  ) => void;
  onAddBlankPage?: () => void;
  onRequestQuickAddAt?: (ctx: QuickAddPositionContext) => void;
  onOpenLightbox?: (image: JournalImageDto, tripTitle: string) => void;
  shouldSuppressClick?: () => boolean;
}

function toScopeDays(days: readonly JournalDayDto[] | null | undefined): JournalScopeDay[] {
  if (!days || days.length === 0) return [];
  return days.map((d, idx) => ({
    id: d.dayId,
    dayNumber: d.dayNumber ?? idx + 1,
    kind: d.kind,
    date: d.date,
  }));
}

function MapElementView({
  trip,
  element,
  dataset,
  isDark,
  locale,
  renderScale,
}: {
  trip: JournalTripDto;
  element: MapElement;
  dataset: CountriesDataset;
  isDark: boolean;
  locale: string;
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
      drawJournalMapPlate(canvas, {
        dataset,
        trip,
        isDark,
        countryNames,
        renderScale,
      });
    };
    draw();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [dataset, trip, isDark, countryNames, renderScale, element.w, element.h]);

  return (
    <div
      className={cn(
        'w-full h-full',
        element.style === 'clean'
          ? 'journal-plate-wrap-clean'
          : 'journal-plate-wrap'
      )}
    >
      <canvas
        ref={canvasRef}
        width={396}
        height={280}
        aria-label={t('atlas.journal.mapCanvasAria', { trip: trip.title })}
        className="block w-full h-full"
      />
    </div>
  );
}

function StampElementView({
  trip,
  element,
  locale,
  designMode,
}: {
  trip: JournalTripDto;
  element: StampElement;
  locale: string;
  designMode: boolean;
}) {
  const { t } = useTranslation();
  const dateRange = useMemo(
    () => formatVisitDateRange(trip.startDate, trip.endDate, locale),
    [trip.startDate, trip.endDate, locale]
  );

  const countries = useMemo(() => {
    if (element.countryCode) {
      const target = element.countryCode.toUpperCase();
      return trip.countries.filter((c) => c.code.toUpperCase() === target);
    }
    return trip.countries;
  }, [trip.countries, element.countryCode]);

  if (countries.length === 0) {
    if (!designMode) return null;
    return (
      <div
        className="w-full h-full rounded-md border border-dashed border-[var(--journal-handle-brass)]/50 flex items-center justify-center text-[var(--ink-muted)] px-1 text-center"
        style={{ fontSize: 'calc(2.2 * var(--ju, 1cqw))' }}
      >
        {t('atlas.journal.toolbox.stamp')}
      </div>
    );
  }

  return (
    <div
      className="w-full h-full flex flex-wrap items-center justify-center"
      style={{ gap: 'calc(1.4 * var(--ju, 1cqw))' }}
    >
      {countries.map((country, idx) => {
        const angle = countryStampAngle(country.code);
        const name = getCountryName(country.code, locale);
        const inkColor = idx % 2 === 0 ? 'var(--route-ink)' : 'var(--walk-ink)';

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
                padding: 'calc(1.1 * var(--ju, 1cqw)) calc(2 * var(--ju, 1cqw))',
              }}
            >
              <span
                className="font-bold uppercase tracking-[0.14em]"
                style={{ fontSize: 'calc(1.7 * var(--ju, 1cqw))' }}
              >
                {t('atlas.firstVisit')}
              </span>
              <span
                className="font-semibold tracking-tight"
                style={{
                  fontSize: 'calc(2.5 * var(--ju, 1cqw))',
                  marginTop: 'calc(0.3 * var(--ju, 1cqw))',
                }}
              >
                {name}
              </span>
              {dateRange && (
                <span
                  className="font-numeric tabular-nums opacity-85"
                  style={{
                    fontSize: 'calc(1.8 * var(--ju, 1cqw))',
                    marginTop: 'calc(0.2 * var(--ju, 1cqw))',
                  }}
                >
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
              padding: 'calc(0.7 * var(--ju, 1cqw)) calc(1.5 * var(--ju, 1cqw))',
            }}
          >
            <span
              className="font-semibold tracking-tight"
              style={{ fontSize: 'calc(2.2 * var(--ju, 1cqw))' }}
            >
              {name}
            </span>
            {dateRange && (
              <span
                className="font-numeric tabular-nums opacity-85"
                style={{ fontSize: 'calc(1.7 * var(--ju, 1cqw))' }}
              >
                {dateRange}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

function StopsElementView({
  trip,
  scopeDays,
  element,
  designMode,
}: {
  trip: JournalTripDto;
  scopeDays: readonly JournalScopeDay[];
  element: StopsElement;
  designMode: boolean;
}) {
  const { t } = useTranslation();
  const stops = useMemo(
    () =>
      resolveStopsForScope(
        trip.stops,
        scopeDays,
        element.scope,
        element.dayId,
        element.dayNumber
      ),
    [trip.stops, scopeDays, element.scope, element.dayId, element.dayNumber]
  );

  const matchedDay = useMemo(() => {
    if (element.scope !== 'day') return null;
    return (
      trip.days?.find((d) => d.dayId === element.dayId) ??
      trip.days?.find((d) => d.dayNumber === element.dayNumber) ??
      null
    );
  }, [trip.days, element.scope, element.dayId, element.dayNumber]);

  const heading =
    element.scope === 'day'
      ? matchedDay?.title ||
        (element.dayNumber != null
          ? t('atlas.journal.dayLabel', { number: element.dayNumber })
          : t('atlas.journal.toolbox.stops'))
      : t('atlas.journal.toolbox.stops');

  const showLines = element.showConnectingLines !== false;
  const maxVisible = 8;
  const visible = stops.slice(0, maxVisible);
  const overflow = Math.max(0, stops.length - maxVisible);

  if (stops.length === 0 && !designMode) {
    return null;
  }

  return (
    <div
      className="w-full h-full flex flex-col overflow-hidden"
      style={{
        padding: 'calc(0.5 * var(--ju, 1cqw)) calc(1 * var(--ju, 1cqw))',
      }}
      data-connecting-lines={showLines ? 'true' : 'false'}
    >
      <div
        className="font-semibold uppercase tracking-[0.14em] text-[var(--route-ink)] truncate shrink-0"
        style={{
          fontSize: 'calc(1.85 * var(--ju, 1cqw))',
          marginBottom: 'calc(1.1 * var(--ju, 1cqw))',
        }}
      >
        {heading}
      </div>
      {stops.length === 0 ? (
        <div
          className="flex-1 rounded-md border border-dashed border-[var(--journal-handle-brass)]/45 flex items-center justify-center text-[var(--ink-muted)] text-center px-2"
          style={{ fontSize: 'calc(2.1 * var(--ju, 1cqw))' }}
        >
          {t('atlas.journal.stopsEmptyDesign')}
        </div>
      ) : (
        <ol
          className="relative overflow-hidden"
          style={{ display: 'flex', flexDirection: 'column', gap: 'calc(0.85 * var(--ju, 1cqw))' }}
        >
          {visible.map((stop, idx) => {
            const isFirst = idx === 0;
            const isLast = idx === visible.length - 1 && overflow === 0;
            const hasConnectorBelow = showLines && idx < visible.length - 1;
            return (
              <li
                key={stop.stopId ?? `${stop.title}-${idx}`}
                className="relative flex items-center min-w-0"
                style={{ gap: 'calc(1.5 * var(--ju, 1cqw))' }}
              >
                {showLines ? (
                  <span
                    className="relative shrink-0 inline-flex items-center justify-center"
                    style={{
                      width: 'calc(2.6 * var(--ju, 1cqw))',
                      height: 'calc(2.6 * var(--ju, 1cqw))',
                    }}
                  >
                    {hasConnectorBelow && (
                      <span
                        aria-hidden="true"
                        className="absolute left-1/2 -translate-x-1/2 bg-[var(--route-primary)]/55"
                        style={{
                          top: 'calc(2.3 * var(--ju, 1cqw))',
                          height: 'calc(1.4 * var(--ju, 1cqw))',
                          width: '1.5px',
                        }}
                      />
                    )}
                    {isFirst || isLast ? (
                      <MapPin
                        className="text-[var(--route-primary)]"
                        style={{
                          width: 'calc(2.3 * var(--ju, 1cqw))',
                          height: 'calc(2.3 * var(--ju, 1cqw))',
                        }}
                        aria-hidden="true"
                      />
                    ) : (
                      <span
                        className="rounded-full bg-[var(--route-primary)] text-[var(--ink-inverse)] font-numeric font-bold inline-flex items-center justify-center leading-none"
                        style={{
                          width: 'calc(2.2 * var(--ju, 1cqw))',
                          height: 'calc(2.2 * var(--ju, 1cqw))',
                          fontSize: 'calc(1.35 * var(--ju, 1cqw))',
                        }}
                      >
                        {idx + 1}
                      </span>
                    )}
                  </span>
                ) : (
                  <span
                    className="rounded-full bg-[var(--route-primary)] shrink-0"
                    style={{
                      width: 'calc(1.1 * var(--ju, 1cqw))',
                      height: 'calc(1.1 * var(--ju, 1cqw))',
                    }}
                  />
                )}
                <span
                  className="leading-[1.35] text-[var(--ink-primary)] font-medium truncate"
                  style={{ fontSize: 'calc(2.45 * var(--ju, 1cqw))' }}
                >
                  {stop.title}
                </span>
              </li>
            );
          })}
          {overflow > 0 && (
            <li
              className="italic text-[var(--ink-muted)]"
              style={{
                paddingLeft: 'calc(3.2 * var(--ju, 1cqw))',
                fontSize: 'calc(2.1 * var(--ju, 1cqw))',
              }}
            >
              {t('atlas.journal.andMoreStops', { count: overflow })}
            </li>
          )}
        </ol>
      )}
    </div>
  );
}

function GalleryElementView({
  trip,
  scopeDays,
  element,
  designMode,
  isInteractive,
  shareToken,
  onOpenLightbox,
  shouldSuppressClick,
}: {
  trip: JournalTripDto;
  scopeDays: readonly JournalScopeDay[];
  element: GalleryElement;
  designMode: boolean;
  isInteractive: boolean;
  shareToken?: string;
  onOpenLightbox?: (image: JournalImageDto, tripTitle: string) => void;
  shouldSuppressClick?: () => boolean;
}) {
  const { t } = useTranslation();
  const images = useMemo(
    () =>
      resolveImagesForScope(
        trip.images,
        scopeDays,
        element.scope,
        element.dayId,
        element.dayNumber
      ),
    [trip.images, scopeDays, element.scope, element.dayId, element.dayNumber]
  );

  if (images.length === 0) {
    if (!designMode) return null;
    return (
      <div
        className="w-full h-full rounded-md border border-dashed border-[var(--journal-handle-brass)]/55 bg-[var(--journal-drop-zone)]/50 flex flex-col items-center justify-center text-center"
        style={{
          gap: 'calc(1 * var(--ju, 1cqw))',
          padding: 'calc(2 * var(--ju, 1cqw))',
        }}
      >
        <ImageIcon
          className="text-[var(--ink-muted)]"
          style={{
            width: 'calc(4 * var(--ju, 1cqw))',
            height: 'calc(4 * var(--ju, 1cqw))',
          }}
          aria-hidden="true"
        />
        <span
          className="font-medium text-[var(--ink-muted)] leading-snug"
          style={{ fontSize: 'calc(2 * var(--ju, 1cqw))' }}
        >
          {t('atlas.journal.galleryAutoPlaceholder')}
        </span>
      </div>
    );
  }

  const visible = images.slice(0, 6);
  const cols = visible.length === 1 ? 1 : visible.length <= 4 ? 2 : 3;

  return (
    <div
      className="w-full h-full grid"
      style={{
        gap: 'calc(1.4 * var(--ju, 1cqw))',
        gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
        gridAutoRows: 'minmax(0, 1fr)',
      }}
    >
      {visible.map((img) => {
        const src = api.attachments.url(img.id, shareToken);
        const canOpen = !designMode && isInteractive && Boolean(onOpenLightbox);

        if (canOpen) {
          return (
            <button
              key={img.id}
              type="button"
              aria-label={t('atlas.journal.openPhotoAria', {
                label: img.label || trip.title,
              })}
              onClick={(e) => {
                e.stopPropagation();
                if (shouldSuppressClick?.()) return;
                onOpenLightbox?.(img, trip.title);
              }}
              className="relative w-full h-full overflow-hidden rounded-[3px] bg-[var(--journal-plate-border)] shadow-sm cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--route-primary)]"
              style={{ padding: 'calc(0.6 * var(--ju, 1cqw))' }}
            >
              <img
                src={src}
                alt={img.label || trip.title}
                draggable={false}
                className="w-full h-full object-cover rounded-[2px] block"
              />
            </button>
          );
        }

        return (
          <div
            key={img.id}
            className="relative w-full h-full overflow-hidden rounded-[3px] bg-[var(--journal-plate-border)] shadow-sm"
            style={{ padding: 'calc(0.6 * var(--ju, 1cqw))' }}
          >
            <img
              src={src}
              alt={img.label || trip.title}
              draggable={false}
              className="w-full h-full object-cover rounded-[2px] block"
            />
          </div>
        );
      })}
    </div>
  );
}

function PhotoElementView({
  trip,
  element,
  designMode,
  isSelected,
  isInteractive,
  shareToken,
  onChangeCaption,
  onOpenLightbox,
  shouldSuppressClick,
}: {
  trip: JournalTripDto;
  element: PhotoElement;
  designMode: boolean;
  isSelected: boolean;
  isInteractive: boolean;
  shareToken?: string;
  onChangeCaption?: (caption: string) => void;
  onOpenLightbox?: (image: JournalImageDto, tripTitle: string) => void;
  shouldSuppressClick?: () => boolean;
}) {
  const { t } = useTranslation();
  const [editingCaption, setEditingCaption] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!designMode || !isSelected) {
      setEditingCaption(false);
    }
  }, [designMode, isSelected]);

  useEffect(() => {
    if (editingCaption && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editingCaption]);

  const matchedImage = useMemo(
    () =>
      trip.images.find((i) => i.id === element.attachmentId) ?? {
        id: element.attachmentId,
        label: element.caption || trip.title,
      },
    [trip.images, trip.title, element.attachmentId, element.caption]
  );
  const src = api.attachments.url(element.attachmentId, shareToken);
  const canOpen = !designMode && isInteractive && Boolean(onOpenLightbox);
  const showCaption = element.showCaption !== false;
  const captionValue =
    element.caption !== undefined ? element.caption : matchedImage.label ?? '';

  const frameClass =
    element.frame === 'taped'
      ? 'journal-photo-taped w-full h-full flex flex-col'
      : element.frame === 'clean'
        ? 'journal-photo-clean w-full h-full flex flex-col'
        : 'journal-polaroid w-full h-full !cursor-inherit';

  const captionStrip = showCaption ? (
    <div
      className={cn(
        'shrink-0 flex items-center justify-center px-1.5',
        element.frame === 'polaroid'
          ? 'h-[16%] min-h-[16px]'
          : 'py-[0.6cqw] bg-[var(--journal-plate-border)]/95'
      )}
      onPointerDown={(e) => {
        if (designMode && !element.locked) {
          e.stopPropagation();
        }
      }}
      onClick={(e) => {
        if (designMode && !element.locked) {
          e.stopPropagation();
          setEditingCaption(true);
        }
      }}
    >
      {editingCaption && designMode && !element.locked ? (
        <input
          ref={inputRef}
          type="text"
          value={captionValue}
          maxLength={200}
          aria-label={t('atlas.journal.photoCaptionAria')}
          placeholder={t('atlas.journal.photoCaptionPlaceholder')}
          onPointerDown={(e) => e.stopPropagation()}
          onChange={(e) => onChangeCaption?.(e.target.value)}
          onBlur={() => setEditingCaption(false)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === 'Escape') {
              e.stopPropagation();
              setEditingCaption(false);
            }
          }}
          className="w-full text-center bg-transparent border-b border-[var(--journal-handle-brass)] outline-none text-[var(--ink-primary)]"
          style={{ fontSize: 'calc(2 * var(--ju, 1cqw))' }}
        />
      ) : (
        <span
          className={cn(
            'truncate',
            captionValue
              ? 'text-[var(--ink-secondary)]'
              : 'italic text-[var(--ink-faint)]',
            designMode && !element.locked && 'cursor-text hover:underline'
          )}
          style={{ fontSize: 'calc(2 * var(--ju, 1cqw))' }}
        >
          {captionValue ||
            (designMode ? t('atlas.journal.photoCaptionPlaceholder') : '')}
        </span>
      )}
    </div>
  ) : null;

  const inner = (
    <>
      <div className="relative flex-1 min-h-0 w-full overflow-hidden bg-[var(--surface-inset)]">
        <img
          src={src}
          alt={captionValue || trip.title}
          draggable={false}
          className="w-full h-full object-cover block"
        />
      </div>
      {captionStrip}
      {element.frame === 'polaroid' && (
        <>
          <span className="journal-photo-mount journal-photo-mount-bl" aria-hidden="true" />
          <span className="journal-photo-mount journal-photo-mount-br" aria-hidden="true" />
        </>
      )}
    </>
  );

  if (canOpen) {
    return (
      <button
        type="button"
        aria-label={t('atlas.journal.openPhotoAria', {
          label: captionValue || trip.title,
        })}
        onClick={(e) => {
          e.stopPropagation();
          if (shouldSuppressClick?.()) return;
          onOpenLightbox?.(matchedImage, trip.title);
        }}
        className={cn(frameClass, 'cursor-pointer')}
      >
        {inner}
      </button>
    );
  }

  return <div className={frameClass}>{inner}</div>;
}

function NoteElementView({
  trip,
  element,
  designMode,
  isEditing,
  pageElRef,
  onChangeText,
  onChangeTitle,
  onAutoGrow,
  onExitEdit,
}: {
  trip: JournalTripDto;
  element: NoteElement;
  designMode: boolean;
  isEditing: boolean;
  pageElRef: React.RefObject<HTMLDivElement | null>;
  onChangeText: (text: string) => void;
  onChangeTitle: (title: string) => void;
  onAutoGrow: (nextH: number) => void;
  onExitEdit: () => void;
}) {
  const { t } = useTranslation();
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [editingTitle, setEditingTitle] = useState(false);
  const titleInputRef = useRef<HTMLInputElement | null>(null);

  const variant: NoteVariant = element.variant ?? 'lined';
  const stickyColor: StickyColor = element.stickyColor ?? 'yellow';

  useEffect(() => {
    if (isEditing && textareaRef.current) {
      textareaRef.current.focus();
      const len = textareaRef.current.value.length;
      textareaRef.current.setSelectionRange(len, len);
    }
  }, [isEditing]);

  useEffect(() => {
    if (editingTitle && titleInputRef.current) {
      titleInputRef.current.focus();
      titleInputRef.current.select();
    }
  }, [editingTitle]);

  useEffect(() => {
    if (!designMode) setEditingTitle(false);
  }, [designMode]);

  const checkAutoGrow = useCallback(() => {
    const ta = textareaRef.current;
    const pageEl = pageElRef.current;
    if (!ta || !pageEl) return;
    const pageHeightPx = pageEl.getBoundingClientRect().height;
    if (pageHeightPx <= 0) return;
    const headerOffset = ta.offsetTop;
    const contentHeightPx = ta.scrollHeight + headerOffset;
    const nextH = computeNoteAutoGrowHeight(element, contentHeightPx, pageHeightPx);
    if (nextH > element.h + 0.05) {
      onAutoGrow(nextH);
    }
  }, [element, onAutoGrow, pageElRef]);

  const noteHeader = element.title?.trim() || t('atlas.journal.notesHeading');

  const bodyContent =
    isEditing && designMode && !element.locked ? (
      <textarea
        ref={textareaRef}
        value={element.text}
        maxLength={MAX_NOTE_LENGTH}
        aria-label={t('atlas.journal.noteAriaLabel', { trip: trip.title })}
        placeholder={t('atlas.journal.notePlaceholder')}
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            onExitEdit();
          }
        }}
        onChange={(e) => {
          onChangeText(e.target.value);
          requestAnimationFrame(checkAutoGrow);
        }}
        onBlur={onExitEdit}
        className="journal-note-ruled-textarea"
      />
    ) : (
      <div className="w-full h-full whitespace-pre-wrap break-words overflow-hidden">
        {element.text ? (
          element.text
        ) : (
          <span
            className={cn(
              'italic',
              variant === 'sticky' ? 'text-[#2c241b]/45' : 'text-[var(--ink-faint)]'
            )}
          >
            {designMode
              ? t('atlas.journal.noteDoubleClickHint')
              : t('atlas.journal.notePlaceholder')}
          </span>
        )}
      </div>
    );

  if (variant === 'sticky') {
    return (
      <div
        data-note-variant="sticky"
        data-sticky-color={stickyColor}
        className={cn(
          'journal-note-sticky-box w-full h-full flex flex-col',
          `journal-note-sticky-${stickyColor}`
        )}
        style={{ '--note-scale': element.fontScale } as CSSProperties}
      >
        {bodyContent}
      </div>
    );
  }

  if (variant === 'unlined') {
    return (
      <div
        data-note-variant="unlined"
        className="journal-note-unlined-box w-full h-full flex flex-col"
        style={{ '--note-scale': element.fontScale } as CSSProperties}
      >
        {bodyContent}
      </div>
    );
  }

  return (
    <div
      data-note-variant={variant}
      className="w-full h-full flex flex-col"
      style={{
        '--note-scale': element.fontScale,
        paddingInline: 'calc(1 * var(--ju, 1cqw))',
      } as CSSProperties}
    >
      {variant === 'lined' && (
        <div
          className="shrink-0 font-semibold uppercase tracking-[0.14em] text-[var(--ink-muted)] truncate"
          style={{
            fontSize: 'calc(1.85 * var(--ju, 1cqw) * var(--note-scale))',
            marginBottom: 'calc(0.7 * var(--ju, 1cqw))',
          }}
          onPointerDown={(e) => {
            if (designMode && !element.locked) {
              e.stopPropagation();
            }
          }}
          onClick={(e) => {
            if (designMode && !element.locked) {
              e.stopPropagation();
              setEditingTitle(true);
            }
          }}
        >
          {editingTitle && designMode && !element.locked ? (
            <input
              ref={titleInputRef}
              type="text"
              value={element.title ?? ''}
              maxLength={120}
              placeholder={t('atlas.journal.notesHeading')}
              aria-label={t('atlas.journal.noteTitleAria')}
              onPointerDown={(e) => e.stopPropagation()}
              onChange={(e) => onChangeTitle(e.target.value)}
              onBlur={() => setEditingTitle(false)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === 'Escape') {
                  e.stopPropagation();
                  setEditingTitle(false);
                }
              }}
              className="w-full bg-transparent border-b border-[var(--journal-handle-brass)] outline-none uppercase tracking-[0.14em] text-[var(--ink-primary)]"
            />
          ) : (
            <span className={cn(designMode && !element.locked && 'cursor-text hover:underline')}>
              {noteHeader}
            </span>
          )}
        </div>
      )}
      <div
        className="journal-note-ruled-box flex-1 min-h-0 relative"
        style={{ '--note-scale': element.fontScale } as CSSProperties}
      >
        {bodyContent}
      </div>
    </div>
  );
}

interface PositionedElement {
  element: JournalElement;
  pageId: string;
  side: 'left' | 'right';
  spreadX: number;
}

interface ActiveGesture {
  kind: 'drag' | 'corner' | 'edge' | 'rotate';
  elementId: string;
  originPageId: string;
  currentPageId: string;
  pointerId: number;
  startClientX: number;
  startClientY: number;
  startSpreadX: number;
  startElement: JournalElement;
  corner?: CornerHandle;
  edge?: EdgeHandle;
  centerClientX?: number;
  centerClientY?: number;
  startPointerAngle?: number;
}

interface ActivePinch {
  elementId: string;
  originPageId: string;
  currentPageId: string;
  p1Id: number;
  p2Id: number;
  p1Start: Point2D;
  p2Start: Point2D;
  startSpreadX: number;
  startElement: JournalElement;
}

export function JournalCanvasPage({
  trip,
  pageDoc,
  dataset,
  isDark,
  locale,
  renderScale = 1,
  isInteractive,
  readOnly = false,
  designMode = false,
  isChapterOpenerRight = false,
  shareToken,
  selectedElementId = null,
  editingNoteId = null,
  isSpreadUnified = false,
  rightPageDoc = null,
  isRightChapterOpener = false,
  isRightPadding = false,
  leftPageNumber,
  rightPageNumber,
  partnerStraddlePageDoc = null,
  partnerStraddleSide,
  onSelectElement,
  onSetEditingNoteId,
  onMutatePageElements,
  onMoveElementAcrossSpread,
  onDuplicateElement,
  onGestureStart,
  onGestureEnd,
  onDropTool,
  onDropToolOnSpread,
  onAddBlankPage,
  onRequestQuickAddAt,
  onOpenLightbox,
  shouldSuppressClick,
}: JournalCanvasPageProps) {
  const { t } = useTranslation();
  const pageRef = useRef<HTMLDivElement | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const canDesign = designMode && !readOnly && isInteractive;
  const canQuickAddContext = !designMode && !readOnly && isInteractive && Boolean(onRequestQuickAddAt);
  const canvasWidthPages = isSpreadUnified ? 2 : 1;
  const spreadMaxX = canvasWidthPages * 100;

  const scopeDays = useMemo(() => toScopeDays(trip.days), [trip.days]);
  const dateRange = useMemo(
    () => formatVisitDateRange(trip.startDate, trip.endDate, locale),
    [trip.startDate, trip.endDate, locale]
  );

  // Unified list of positioned elements across single page or full 2-page spread
  const positionedElements = useMemo<PositionedElement[]>(() => {
    const items: PositionedElement[] = pageDoc.elements.map((element) => ({
      element,
      pageId: pageDoc.id,
      side: 'left',
      spreadX: element.x,
    }));
    if (isSpreadUnified && rightPageDoc) {
      for (const element of rightPageDoc.elements) {
        items.push({
          element,
          pageId: rightPageDoc.id,
          side: 'right',
          spreadX: 100 + element.x,
        });
      }
    }
    return items.sort((a, b) => a.element.zIndex - b.element.zIndex);
  }, [isSpreadUnified, pageDoc.elements, pageDoc.id, rightPageDoc]);

  // Elements from partner page straddling onto this single leaf (Mobile / 3D flip preview)
  const straddleGhosts = useMemo<JournalElement[]>(() => {
    if (isSpreadUnified || !partnerStraddlePageDoc || !partnerStraddleSide) {
      return [];
    }
    if (partnerStraddleSide === 'left') {
      return partnerStraddlePageDoc.elements
        .filter((el) => el.x + el.w > 100)
        .map((el) => ({ ...el, x: el.x - 100 }));
    }
    return partnerStraddlePageDoc.elements
      .filter((el) => el.x < 0)
      .map((el) => ({ ...el, x: el.x + 100 }));
  }, [isSpreadUnified, partnerStraddlePageDoc, partnerStraddleSide]);

  const gestureRef = useRef<ActiveGesture | null>(null);
  const activeTouchesRef = useRef<Map<number, Point2D>>(new Map());
  const pinchRef = useRef<ActivePinch | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressOriginRef = useRef<{
    pointerId: number;
    clientX: number;
    clientY: number;
  } | null>(null);

  const clearLongPress = useCallback(() => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressOriginRef.current = null;
  }, []);

  useEffect(() => () => clearLongPress(), [clearLongPress]);

  const updateElementOnPage = useCallback(
    (
      pageId: string,
      elementId: string,
      updater: (el: JournalElement) => JournalElement,
      options?: { recordHistory?: boolean; immediate?: boolean }
    ) => {
      onMutatePageElements?.(
        pageId,
        (els) => els.map((el) => (el.id === elementId ? updater(el) : el)),
        options
      );
    },
    [onMutatePageElements]
  );

  const applySpreadTransform = useCallback(
    (
      originPageId: string,
      nextSpreadX: number,
      nextElement: JournalElement,
      options?: { recordHistory?: boolean; immediate?: boolean }
    ) => {
      if (isSpreadUnified && onMoveElementAcrossSpread) {
        const ownership = resolveSpreadPageOwnership(
          nextSpreadX,
          nextElement.w,
          true
        );
        const adjusted: JournalElement = {
          ...nextElement,
          x: ownership.pageX,
        };
        onMoveElementAcrossSpread(originPageId, ownership.side, adjusted, options);
        return ownership.side === 'right' && rightPageDoc
          ? rightPageDoc.id
          : pageDoc.id;
      }

      updateElementOnPage(originPageId, nextElement.id, () => nextElement, options);
      return originPageId;
    },
    [
      isSpreadUnified,
      onMoveElementAcrossSpread,
      pageDoc.id,
      rightPageDoc,
      updateElementOnPage,
    ]
  );

  const startGesture = useCallback(
    (
      e: ReactPointerEvent,
      gesture: Omit<
        ActiveGesture,
        'pointerId' | 'startClientX' | 'startClientY' | 'currentPageId'
      >
    ) => {
      if (!canDesign || gesture.startElement.locked) return;
      e.stopPropagation();
      e.preventDefault();
      if (editingNoteId && editingNoteId !== gesture.elementId) {
        onSetEditingNoteId?.(null);
      }
      onSelectElement?.(gesture.elementId);
      onGestureStart?.();

      const target = e.currentTarget as HTMLElement;
      try {
        target.setPointerCapture?.(e.pointerId);
      } catch {
        // ignore capture errors in jsdom
      }

      gestureRef.current = {
        ...gesture,
        currentPageId: gesture.originPageId,
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
      };
    },
    [canDesign, editingNoteId, onGestureStart, onSelectElement, onSetEditingNoteId]
  );

  useEffect(() => {
    if (!canDesign) return;

    const onPointerMove = (e: PointerEvent) => {
      // Handle two-finger pinch/twist first
      if (e.pointerType === 'touch' && activeTouchesRef.current.has(e.pointerId)) {
        activeTouchesRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        const pinch = pinchRef.current;
        const pageEl = pageRef.current;
        if (pinch && pageEl && !pinch.startElement.locked) {
          const p1Now = activeTouchesRef.current.get(pinch.p1Id);
          const p2Now = activeTouchesRef.current.get(pinch.p2Id);
          if (p1Now && p2Now) {
            const rect = pageEl.getBoundingClientRect();
            const pageWidthPx = rect.width / canvasWidthPages;
            if (pageWidthPx > 0 && rect.height > 0) {
              const delta = computePinchTwistDelta(
                pinch.p1Start,
                pinch.p2Start,
                p1Now,
                p2Now
              );
              const startEl = pinch.startElement;
              const safeScale = Math.max(0.35, Math.min(3, delta.scaleRatio));
              const newW = Math.min(
                isSpreadUnified ? 192 : 96,
                Math.max(6, startEl.w * safeScale)
              );
              const newH = Math.min(88, Math.max(4, startEl.h * safeScale));
              const centerDxPct = (delta.centerDx / pageWidthPx) * 100;
              const centerDyPct = (delta.centerDy / rect.height) * 100;
              const nextSpreadX =
                pinch.startSpreadX + (startEl.w - newW) / 2 + centerDxPct;
              const nextY = startEl.y + (startEl.h - newH) / 2 + centerDyPct;
              const dragged = applySpreadDrag(
                nextSpreadX,
                nextY,
                newW,
                newH,
                0,
                0,
                spreadMaxX
              );
              const nextRotation = snapRotation(
                startEl.rotation + delta.rotationDeltaDeg
              );

              const nextEl: JournalElement =
                startEl.type === 'note'
                  ? {
                      ...startEl,
                      x: dragged.spreadX,
                      y: dragged.y,
                      w: newW,
                      h: newH,
                      rotation: nextRotation,
                      fontScale:
                        Math.round(
                          Math.min(
                            MAX_FONT_SCALE,
                            Math.max(
                              MIN_FONT_SCALE,
                              startEl.fontScale * (newW / Math.max(0.01, startEl.w))
                            )
                          ) * 100
                        ) / 100,
                    }
                  : {
                      ...startEl,
                      x: dragged.spreadX,
                      y: dragged.y,
                      w: newW,
                      h: newH,
                      rotation: nextRotation,
                    };

              pinch.currentPageId = applySpreadTransform(
                pinch.currentPageId,
                dragged.spreadX,
                nextEl,
                { recordHistory: false }
              );
            }
          }
          return;
        }
      }

      const g = gestureRef.current;
      if (!g || g.pointerId !== e.pointerId || g.startElement.locked) return;
      const pageEl = pageRef.current;
      if (!pageEl) return;
      const rect = pageEl.getBoundingClientRect();
      const pageWidthPx = rect.width / canvasWidthPages;
      if (pageWidthPx <= 0 || rect.height <= 0) return;

      const dxPct = ((e.clientX - g.startClientX) / pageWidthPx) * 100;
      const dyPct = ((e.clientY - g.startClientY) / rect.height) * 100;

      if (g.kind === 'drag') {
        const moved = applySpreadDrag(
          g.startSpreadX,
          g.startElement.y,
          g.startElement.w,
          g.startElement.h,
          dxPct,
          dyPct,
          spreadMaxX
        );
        g.currentPageId = applySpreadTransform(
          g.currentPageId,
          moved.spreadX,
          { ...g.startElement, x: moved.spreadX, y: moved.y },
          { recordHistory: false }
        );
      } else if (g.kind === 'corner' && g.corner) {
        const resized = applySpreadCornerResize(
          g.startElement,
          g.startSpreadX,
          g.corner,
          dxPct,
          dyPct,
          spreadMaxX
        );
        g.currentPageId = applySpreadTransform(
          g.currentPageId,
          resized.spreadX,
          resized.element,
          { recordHistory: false }
        );
      } else if (
        g.kind === 'edge' &&
        g.edge &&
        g.startElement.type === 'note'
      ) {
        const next = applyNoteEdgeResize(g.startElement, g.edge, dxPct, dyPct);
        updateElementOnPage(g.currentPageId, g.elementId, () => next, {
          recordHistory: false,
        });
      } else if (
        g.kind === 'rotate' &&
        g.centerClientX !== undefined &&
        g.centerClientY !== undefined &&
        g.startPointerAngle !== undefined
      ) {
        const nowAngle =
          (Math.atan2(e.clientY - g.centerClientY, e.clientX - g.centerClientX) *
            180) /
          Math.PI;
        const deltaDeg = nowAngle - g.startPointerAngle;
        const snapped = snapRotation(
          g.startElement.rotation + deltaDeg,
          e.shiftKey
        );
        updateElementOnPage(
          g.currentPageId,
          g.elementId,
          (el) => ({ ...el, rotation: snapped }),
          { recordHistory: false }
        );
      }
    };

    const endActivePointer = (pointerId: number) => {
      activeTouchesRef.current.delete(pointerId);
      if (
        pinchRef.current &&
        (pinchRef.current.p1Id === pointerId ||
          pinchRef.current.p2Id === pointerId)
      ) {
        pinchRef.current = null;
        onGestureEnd?.();
      }
      if (gestureRef.current && gestureRef.current.pointerId === pointerId) {
        gestureRef.current = null;
        onGestureEnd?.();
      }
    };

    const onPointerUp = (e: PointerEvent) => endActivePointer(e.pointerId);
    const onPointerCancel = (e: PointerEvent) => endActivePointer(e.pointerId);

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
    };
  }, [
    applySpreadTransform,
    canDesign,
    canvasWidthPages,
    isSpreadUnified,
    onGestureEnd,
    spreadMaxX,
    updateElementOnPage,
  ]);

  const handleElementPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>, item: PositionedElement) => {
      if (!canDesign) return;
      const el = item.element;
      if (editingNoteId === el.id) return;

      if (el.locked) {
        e.stopPropagation();
        onSelectElement?.(el.id);
        return;
      }

      if (e.pointerType === 'touch') {
        activeTouchesRef.current.set(e.pointerId, {
          x: e.clientX,
          y: e.clientY,
        });
        if (activeTouchesRef.current.size === 2 && selectedElementId === el.id) {
          e.stopPropagation();
          e.preventDefault();
          gestureRef.current = null;
          const entries = Array.from(activeTouchesRef.current.entries());
          pinchRef.current = {
            elementId: el.id,
            originPageId: item.pageId,
            currentPageId: item.pageId,
            p1Id: entries[0][0],
            p2Id: entries[1][0],
            p1Start: entries[0][1],
            p2Start: entries[1][1],
            startSpreadX: item.spreadX,
            startElement: el,
          };
          onGestureStart?.();
          return;
        }
      }

      if (e.pointerType === 'mouse' && e.button !== 0) return;
      startGesture(e, {
        kind: 'drag',
        elementId: el.id,
        originPageId: item.pageId,
        startSpreadX: item.spreadX,
        startElement: el,
      });
    },
    [
      canDesign,
      editingNoteId,
      onGestureStart,
      onSelectElement,
      selectedElementId,
      startGesture,
    ]
  );

  const handleStartRotate = useCallback(
    (e: ReactPointerEvent<HTMLButtonElement>, item: PositionedElement) => {
      const pageEl = pageRef.current;
      if (!pageEl || item.element.locked) return;
      const rect = pageEl.getBoundingClientRect();
      const centerClientX =
        rect.left +
        ((item.spreadX + item.element.w / 2) / spreadMaxX) * rect.width;
      const centerClientY =
        rect.top + ((item.element.y + item.element.h / 2) / 100) * rect.height;
      const startPointerAngle =
        (Math.atan2(e.clientY - centerClientY, e.clientX - centerClientX) *
          180) /
        Math.PI;
      startGesture(e, {
        kind: 'rotate',
        elementId: item.element.id,
        originPageId: item.pageId,
        startSpreadX: item.spreadX,
        startElement: item.element,
        centerClientX,
        centerClientY,
        startPointerAngle,
      });
    },
    [spreadMaxX, startGesture]
  );

  const computeClickTarget = useCallback(
    (clientX: number, clientY: number): QuickAddPositionContext | null => {
      const rect = pageRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0 || rect.height <= 0) {
        return {
          side: 'left',
          pageId: pageDoc.id,
          x: 16,
          y: 18,
          clientX,
          clientY,
        };
      }
      const pageWidthPx = rect.width / canvasWidthPages;
      const rawSpreadX = ((clientX - rect.left) / pageWidthPx) * 100;
      const rawY = ((clientY - rect.top) / rect.height) * 100;
      const side: 'left' | 'right' =
        isSpreadUnified && rawSpreadX >= 100 ? 'right' : 'left';
      const localX = Math.max(4, Math.min(82, (side === 'right' ? rawSpreadX - 100 : rawSpreadX) - 10));
      const localY = Math.max(6, Math.min(80, rawY - 6));
      const pageId = side === 'right' ? (rightPageDoc?.id ?? null) : pageDoc.id;
      return {
        side,
        pageId,
        x: Math.round(localX * 10) / 10,
        y: Math.round(localY * 10) / 10,
        clientX,
        clientY,
      };
    },
    [canvasWidthPages, isSpreadUnified, pageDoc.id, rightPageDoc?.id]
  );

  const handleContextMenu = useCallback(
    (e: ReactMouseEvent<HTMLDivElement>) => {
      if (!canQuickAddContext || !onRequestQuickAddAt) return;
      e.preventDefault();
      e.stopPropagation();
      const target = computeClickTarget(e.clientX, e.clientY);
      if (target) {
        onRequestQuickAddAt(target);
      }
    },
    [canQuickAddContext, computeClickTarget, onRequestQuickAddAt]
  );

  const handleStagePointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (canDesign) {
        if (e.target === e.currentTarget) {
          onSelectElement?.(null);
          onSetEditingNoteId?.(null);
        }
        return;
      }

      // Mobile / touch long-press Quick Add outside Design Mode
      if (canQuickAddContext && e.pointerType === 'touch' && onRequestQuickAddAt) {
        clearLongPress();
        const startX = e.clientX;
        const startY = e.clientY;
        longPressOriginRef.current = {
          pointerId: e.pointerId,
          clientX: startX,
          clientY: startY,
        };
        longPressTimerRef.current = window.setTimeout(() => {
          longPressTimerRef.current = null;
          const target = computeClickTarget(startX, startY);
          if (target) {
            onRequestQuickAddAt(target);
          }
        }, LONG_PRESS_MS);
      }
    },
    [
      canDesign,
      canQuickAddContext,
      clearLongPress,
      computeClickTarget,
      onRequestQuickAddAt,
      onSelectElement,
      onSetEditingNoteId,
    ]
  );

  const handleStagePointerMove = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      const origin = longPressOriginRef.current;
      if (!origin || origin.pointerId !== e.pointerId) return;
      if (
        Math.hypot(e.clientX - origin.clientX, e.clientY - origin.clientY) >
        LONG_PRESS_MOVE_TOLERANCE_PX
      ) {
        clearLongPress();
      }
    },
    [clearLongPress]
  );

  const handleDragOver = useCallback(
    (e: DragEvent<HTMLDivElement>) => {
      if (!canDesign) return;
      if (e.dataTransfer.types.includes(JOURNAL_TOOL_DRAG_MIME)) {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        setIsDragOver(true);
      }
    },
    [canDesign]
  );

  const handleDragLeave = useCallback(() => {
    setIsDragOver(false);
  }, []);

  const handleDrop = useCallback(
    (e: DragEvent<HTMLDivElement>) => {
      setIsDragOver(false);
      if (!canDesign) return;
      const raw = e.dataTransfer.getData(JOURNAL_TOOL_DRAG_MIME);
      if (!raw) return;
      e.preventDefault();
      try {
        const payload = JSON.parse(raw) as JournalToolDropPayload;
        const rect = pageRef.current?.getBoundingClientRect();
        const pageWidthPx = rect ? rect.width / canvasWidthPages : 0;

        if (isSpreadUnified && onDropToolOnSpread && rect && pageWidthPx > 0 && rect.height > 0) {
          const spreadX = ((e.clientX - rect.left) / pageWidthPx) * 100;
          const y = Math.max(
            6,
            Math.min(80, ((e.clientY - rect.top) / rect.height) * 100 - 10)
          );
          const side: 'left' | 'right' = spreadX >= 100 ? 'right' : 'left';
          const localX = Math.max(
            4,
            Math.min(82, (side === 'right' ? spreadX - 100 : spreadX) - 15)
          );
          onDropToolOnSpread(side, payload, { x: localX, y });
          return;
        }

        if (!onDropTool) return;
        const dropPosPct =
          rect && rect.width > 0 && rect.height > 0
            ? {
                x: Math.max(
                  4,
                  Math.min(82, ((e.clientX - rect.left) / rect.width) * 100 - 15)
                ),
                y: Math.max(
                  6,
                  Math.min(80, ((e.clientY - rect.top) / rect.height) * 100 - 10)
                ),
              }
            : { x: 12, y: 16 };
        onDropTool(pageDoc.id, payload, dropPosPct);
      } catch {
        // ignore malformed drag payloads
      }
    },
    [
      canDesign,
      canvasWidthPages,
      isSpreadUnified,
      onDropTool,
      onDropToolOnSpread,
      pageDoc.id,
    ]
  );

  const selectedItem = useMemo(
    () =>
      canDesign && selectedElementId
        ? positionedElements.find((item) => item.element.id === selectedElementId) ??
          null
        : null,
    [canDesign, positionedElements, selectedElementId]
  );
  const selectedElement = selectedItem?.element ?? null;

  const elementTypeLabel = useCallback(
    (type: JournalElement['type']) => {
      switch (type) {
        case 'map':
          return t('atlas.journal.toolbox.map');
        case 'stamp':
          return t('atlas.journal.toolbox.stamp');
        case 'stops':
          return t('atlas.journal.toolbox.stops');
        case 'gallery':
          return t('atlas.journal.toolbox.gallery');
        case 'photo':
          return t('atlas.journal.toolbox.photo');
        case 'note':
          return t('atlas.journal.toolbox.note');
        case 'sticker':
          return t('atlas.journal.toolbox.sticker');
      }
    },
    [t]
  );

  const cycleScopeForElement = useCallback(
    (pageId: string, el: StopsElement | GalleryElement) => {
      const selectableDays = (trip.days ?? []).filter(
        (d) => d.kind === 'Day' || d.kind === 'Transit'
      );
      if (selectableDays.length === 0) return;
      if (el.scope === 'all') {
        const first = selectableDays[0];
        updateElementOnPage(pageId, el.id, (cur) =>
          cur.type === 'stops' || cur.type === 'gallery'
            ? {
                ...cur,
                scope: 'day',
                dayId: first.dayId,
                dayNumber: first.dayNumber ?? 1,
              }
            : cur
        );
        return;
      }
      const curIdx = selectableDays.findIndex((d) => d.dayId === el.dayId);
      if (curIdx >= 0 && curIdx < selectableDays.length - 1) {
        const nextDay = selectableDays[curIdx + 1];
        updateElementOnPage(pageId, el.id, (cur) =>
          cur.type === 'stops' || cur.type === 'gallery'
            ? {
                ...cur,
                scope: 'day',
                dayId: nextDay.dayId,
                dayNumber: nextDay.dayNumber ?? curIdx + 2,
              }
            : cur
        );
      } else {
        updateElementOnPage(pageId, el.id, (cur) =>
          cur.type === 'stops' || cur.type === 'gallery'
            ? { ...cur, scope: 'all', dayId: null, dayNumber: null }
            : cur
        );
      }
    },
    [trip.days, updateElementOnPage]
  );

  const renderElementContent = (
    el: JournalElement,
    pageId: string,
    isSelected: boolean,
    isEditingNote: boolean
  ) => (
    <>
      {el.type === 'map' && (
        <MapElementView
          trip={trip}
          element={el}
          dataset={dataset}
          isDark={isDark}
          locale={locale}
          renderScale={renderScale}
        />
      )}

      {el.type === 'stamp' && (
        <StampElementView
          trip={trip}
          element={el}
          locale={locale}
          designMode={canDesign}
        />
      )}

      {el.type === 'stops' && (
        <StopsElementView
          trip={trip}
          scopeDays={scopeDays}
          element={el}
          designMode={canDesign}
        />
      )}

      {el.type === 'gallery' && (
        <GalleryElementView
          trip={trip}
          scopeDays={scopeDays}
          element={el}
          designMode={canDesign}
          isInteractive={isInteractive}
          shareToken={shareToken}
          onOpenLightbox={onOpenLightbox}
          shouldSuppressClick={shouldSuppressClick}
        />
      )}

      {el.type === 'photo' && (
        <PhotoElementView
          trip={trip}
          element={el}
          designMode={canDesign}
          isSelected={isSelected}
          isInteractive={isInteractive}
          shareToken={shareToken}
          onChangeCaption={(caption) =>
            updateElementOnPage(pageId, el.id, (cur) =>
              cur.type === 'photo' ? { ...cur, caption } : cur
            )
          }
          onOpenLightbox={onOpenLightbox}
          shouldSuppressClick={shouldSuppressClick}
        />
      )}

      {el.type === 'note' && (
        <NoteElementView
          trip={trip}
          element={el}
          designMode={canDesign}
          isEditing={isEditingNote}
          pageElRef={pageRef}
          onChangeText={(text) =>
            updateElementOnPage(pageId, el.id, (cur) =>
              cur.type === 'note' ? { ...cur, text } : cur
            )
          }
          onChangeTitle={(title) =>
            updateElementOnPage(pageId, el.id, (cur) =>
              cur.type === 'note' ? { ...cur, title } : cur
            )
          }
          onAutoGrow={(nextH) =>
            updateElementOnPage(
              pageId,
              el.id,
              (cur) => (cur.type === 'note' ? { ...cur, h: nextH } : cur),
              { recordHistory: false }
            )
          }
          onExitEdit={() => onSetEditingNoteId?.(null)}
        />
      )}

      {el.type === 'sticker' && (
        <StickerGraphic
          stickerId={el.stickerId}
          colorVariant={el.colorVariant}
          className="w-full h-full pointer-events-none select-none"
        />
      )}
    </>
  );

  const canvasBody = (
    <div
      ref={pageRef}
      data-testid={
        isSpreadUnified
          ? `journal-spread-canvas-${pageDoc.id}`
          : `journal-canvas-page-${pageDoc.id}`
      }
      className={isSpreadUnified ? 'journal-spread-canvas' : 'journal-canvas-page'}
      onContextMenu={handleContextMenu}
      onPointerDown={handleStagePointerDown}
      onPointerMove={handleStagePointerMove}
      onPointerUp={clearLongPress}
      onPointerCancel={clearLongPress}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Left/single page headers */}
      {isChapterOpenerRight && !isSpreadUnified && (
        <header className="absolute top-[3.5%] inset-x-[8%] pointer-events-none z-0">
          <h2
            className="font-semibold tracking-tight text-[var(--ink-primary)] leading-tight truncate"
            style={{ fontSize: 'calc(4.2 * var(--ju, 1cqw))' }}
          >
            {trip.title}
          </h2>
          {dateRange && (
            <p
              className="font-medium text-[var(--ink-muted)] font-numeric tabular-nums"
              style={{
                fontSize: 'calc(2.2 * var(--ju, 1cqw))',
                marginTop: 'calc(0.4 * var(--ju, 1cqw))',
              }}
            >
              {dateRange}
            </p>
          )}
        </header>
      )}

      {!isChapterOpenerRight && pageDoc.dayNumber != null && pageDoc.dayNumber > 1 && (
        <div
          className="absolute top-[2.8%] pointer-events-none z-0"
          style={{ left: isSpreadUnified ? '4%' : '8%' }}
        >
          <span
            className="font-semibold uppercase tracking-[0.14em] text-[var(--ink-muted)]"
            style={{ fontSize: 'calc(2 * var(--ju, 1cqw))' }}
          >
            {t('atlas.journal.dayLabel', { number: pageDoc.dayNumber })}
          </span>
        </div>
      )}

      {/* Right page headers & optional add-blank-page CTA in unified 2-page spread */}
      {isSpreadUnified && isRightChapterOpener && (
        <header
          className="absolute top-[3.5%] pointer-events-none z-0"
          style={{ left: '54%', right: '4%' }}
        >
          <h2
            className="font-semibold tracking-tight text-[var(--ink-primary)] leading-tight truncate"
            style={{ fontSize: 'calc(4.2 * var(--ju, 1cqw))' }}
          >
            {trip.title}
          </h2>
          {dateRange && (
            <p
              className="font-medium text-[var(--ink-muted)] font-numeric tabular-nums"
              style={{
                fontSize: 'calc(2.2 * var(--ju, 1cqw))',
                marginTop: 'calc(0.4 * var(--ju, 1cqw))',
              }}
            >
              {dateRange}
            </p>
          )}
        </header>
      )}

      {isSpreadUnified &&
        !isRightChapterOpener &&
        rightPageDoc?.dayNumber != null &&
        rightPageDoc.dayNumber > 1 && (
          <div
            className="absolute top-[2.8%] pointer-events-none z-0"
            style={{ left: '54%' }}
          >
            <span
              className="font-semibold uppercase tracking-[0.14em] text-[var(--ink-muted)]"
              style={{ fontSize: 'calc(2 * var(--ju, 1cqw))' }}
            >
              {t('atlas.journal.dayLabel', { number: rightPageDoc.dayNumber })}
            </span>
          </div>
        )}

      {isSpreadUnified && isRightPadding && canDesign && onAddBlankPage && (
        <div
          className="absolute inset-y-0 right-0 w-1/2 flex items-center justify-center pointer-events-none z-0"
        >
          <button
            type="button"
            onClick={onAddBlankPage}
            className="pointer-events-auto rounded-2xl border-2 border-dashed border-[var(--journal-handle-brass)]/50 hover:border-[var(--journal-handle-brass)] hover:bg-[var(--journal-drop-zone)] px-5 py-4 flex flex-col items-center gap-2 text-xs font-medium text-[var(--ink-secondary)] cursor-pointer transition-colors"
          >
            <FilePlus2
              className="h-5 w-5 text-[var(--journal-handle-brass)]"
              aria-hidden="true"
            />
            <span>{t('atlas.journal.toolbox.addBlankPage')}</span>
          </button>
        </div>
      )}

      {/* Partner straddling elements preview in single-page / flip view */}
      {straddleGhosts.map((el) => (
        <div
          key={`straddle-${el.id}`}
          aria-hidden="true"
          className="absolute pointer-events-none"
          style={{
            left: `${el.x}%`,
            top: `${el.y}%`,
            width: `${el.w}%`,
            height: `${el.h}%`,
            transform: el.rotation ? `rotate(${el.rotation}deg)` : undefined,
            zIndex: el.zIndex,
          }}
        >
          {renderElementContent(el, partnerStraddlePageDoc!.id, false, false)}
        </div>
      ))}

      {/* Render all placed scrapbook elements */}
      {positionedElements.map((item) => {
        const el = item.element;
        const isSelected = canDesign && selectedElementId === el.id;
        const isEditingNote = canDesign && editingNoteId === el.id && !el.locked;
        const leftPct = isSpreadUnified ? item.spreadX / 2 : el.x;
        const widthPct = isSpreadUnified ? el.w / 2 : el.w;

        return (
          <div
            key={el.id}
            data-testid={`journal-el-${el.id}`}
            data-element-type={el.type}
            data-locked={el.locked ? 'true' : undefined}
            onPointerDown={(e) => handleElementPointerDown(e, item)}
            onDoubleClick={(e) => {
              if (!canDesign || el.locked) return;
              if (el.type === 'note') {
                e.stopPropagation();
                onSelectElement?.(el.id);
                onSetEditingNoteId?.(el.id);
              }
            }}
            className={cn(
              'absolute',
              canDesign && !isEditingNote && !el.locked && 'cursor-move touch-none',
              canDesign && el.locked && 'cursor-default'
            )}
            style={{
              left: `${leftPct}%`,
              top: `${el.y}%`,
              width: `${widthPct}%`,
              height: `${el.h}%`,
              transform: el.rotation ? `rotate(${el.rotation}deg)` : undefined,
              zIndex: isSelected ? 20 : el.zIndex,
            }}
          >
            {renderElementContent(el, item.pageId, isSelected, isEditingNote)}

            {/* Warm brass selection chrome & handles */}
            {isSelected && (
              <>
                <div
                  className={cn(
                    'journal-selection-frame',
                    el.locked && '!border-dashed opacity-75'
                  )}
                  aria-hidden="true"
                />

                {el.locked ? (
                  <span
                    className="absolute -top-2.5 -right-2.5 h-5 w-5 rounded-full bg-[var(--journal-microbar-bg)] border border-[var(--journal-handle-brass)] text-[var(--journal-handle-brass)] inline-flex items-center justify-center shadow-sm"
                    aria-label={t('atlas.journal.locked')}
                  >
                    <Lock className="h-3 w-3" aria-hidden="true" />
                  </span>
                ) : (
                  <>
                    {/* Corner resize handles (44px touch target around crisp brass knob) */}
                    {(
                      [
                        ['nw', 'top-0 left-0 cursor-nwse-resize'],
                        ['ne', 'top-0 right-0 cursor-nesw-resize'],
                        ['sw', 'bottom-0 left-0 cursor-nesw-resize'],
                        ['se', 'bottom-0 right-0 cursor-nwse-resize'],
                      ] as const
                    ).map(([handle, posClass]) => (
                      <button
                        key={handle}
                        type="button"
                        aria-label={t('atlas.journal.resizeCornerAria', {
                          corner: handle.toUpperCase(),
                        })}
                        onPointerDown={(e) =>
                          startGesture(e, {
                            kind: 'corner',
                            elementId: el.id,
                            originPageId: item.pageId,
                            startSpreadX: item.spreadX,
                            startElement: el,
                            corner: handle,
                          })
                        }
                        className={cn('journal-handle-corner', posClass)}
                      />
                    ))}

                    {/* Edge reflow pill handles on Note elements only */}
                    {el.type === 'note' && (
                      <>
                        {(
                          [
                            ['n', 'top-0 left-1/2 cursor-ns-resize', 'journal-handle-edge-h'],
                            ['s', 'bottom-0 left-1/2 cursor-ns-resize', 'journal-handle-edge-h'],
                            ['e', 'top-1/2 right-0 cursor-ew-resize', 'journal-handle-edge-v'],
                            ['w', 'top-1/2 left-0 cursor-ew-resize', 'journal-handle-edge-v'],
                          ] as const
                        ).map(([edge, posClass, shapeClass]) => (
                          <button
                            key={edge}
                            type="button"
                            aria-label={t('atlas.journal.resizeEdgeAria', {
                              edge: edge.toUpperCase(),
                            })}
                            onPointerDown={(e) =>
                              startGesture(e, {
                                kind: 'edge',
                                elementId: el.id,
                                originPageId: item.pageId,
                                startSpreadX: item.spreadX,
                                startElement: el,
                                edge,
                              })
                            }
                            className={cn('journal-handle-edge', shapeClass, posClass)}
                          />
                        ))}
                      </>
                    )}

                    {/* Top-center rotation stem & knob */}
                    <div className="journal-rotate-stem" aria-hidden="true" />
                    <button
                      type="button"
                      aria-label={t('atlas.journal.rotateElementAria')}
                      onPointerDown={(e) => handleStartRotate(e, item)}
                      className="journal-handle-rotate"
                    >
                      <span className="journal-handle-rotate-knob">
                        <RotateCw className="h-3 w-3" aria-hidden="true" />
                      </span>
                    </button>
                  </>
                )}
              </>
            )}
          </div>
        );
      })}

      {/* Floating element micro-bar (unrotated, anchored above or below selected element) */}
      {selectedElement && selectedItem && (
        <div
          data-testid="journal-element-microbar"
          onPointerDown={(e) => e.stopPropagation()}
          className="journal-microbar absolute z-30 flex flex-wrap items-center justify-center gap-1 rounded-2xl px-2 py-1 text-[11px] font-medium text-[var(--ink-primary)] max-w-[94%]"
          style={{
            left: `${Math.max(
              14,
              Math.min(
                86,
                ((selectedItem.spreadX + selectedElement.w / 2) / spreadMaxX) * 100
              )
            )}%`,
            top:
              selectedElement.y < 18
                ? `${Math.min(88, selectedElement.y + selectedElement.h + 4)}%`
                : `${Math.max(2, selectedElement.y - 10)}%`,
            transform: 'translateX(-50%)',
          }}
        >
          {/* Clear labeled size / scale indicator */}
          <span className="px-1 text-[10px] font-semibold text-[var(--ink-secondary)] font-numeric tabular-nums whitespace-nowrap">
            {elementTypeLabel(selectedElement.type)}
            {' · '}
            {selectedElement.type === 'note'
              ? t('atlas.journal.textScaleLabel', {
                  pct: Math.round(selectedElement.fontScale * 100),
                })
              : t('atlas.journal.sizeScaleLabel', {
                  pct: Math.round(selectedElement.w),
                })}
          </span>

          {/* Note context controls: Edit, 4 variants, sticky colors */}
          {selectedElement.type === 'note' && !selectedElement.locked && (
            <>
              <button
                type="button"
                onClick={() =>
                  onSetEditingNoteId?.(
                    editingNoteId === selectedElement.id ? null : selectedElement.id
                  )
                }
                className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 bg-[var(--route-primary-soft)] text-[var(--route-ink)] hover:opacity-90 cursor-pointer whitespace-nowrap"
              >
                <Pencil className="h-3 w-3" aria-hidden="true" />
                <span>{t('atlas.journal.editNote')}</span>
              </button>

              <div className="inline-flex items-center gap-0.5 bg-[var(--surface-inset)] rounded-full p-0.5">
                {NOTE_VARIANTS.map((v) => {
                  const active = (selectedElement.variant ?? 'lined') === v;
                  const labelKey =
                    v === 'lined'
                      ? 'atlas.journal.noteVariants.lined'
                      : v === 'lined-untitled'
                        ? 'atlas.journal.noteVariants.linedUntitled'
                        : v === 'unlined'
                          ? 'atlas.journal.noteVariants.unlined'
                          : 'atlas.journal.noteVariants.sticky';
                  return (
                    <button
                      key={v}
                      type="button"
                      onClick={() =>
                        updateElementOnPage(
                          selectedItem.pageId,
                          selectedElement.id,
                          (cur) =>
                            cur.type === 'note'
                              ? {
                                  ...cur,
                                  variant: v,
                                  stickyColor:
                                    v === 'sticky'
                                      ? (cur.stickyColor ?? 'yellow')
                                      : cur.stickyColor,
                                }
                              : cur
                        )
                      }
                      className={cn(
                        'px-1.5 py-0.5 rounded-full text-[10px] font-semibold cursor-pointer whitespace-nowrap',
                        active
                          ? 'bg-[var(--route-primary)] text-[var(--ink-inverse)]'
                          : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                      )}
                    >
                      {t(labelKey)}
                    </button>
                  );
                })}
              </div>

              {(selectedElement.variant ?? 'lined') === 'sticky' && (
                <div className="inline-flex items-center gap-1 px-0.5">
                  {STICKY_COLORS.map((color) => {
                    const active = (selectedElement.stickyColor ?? 'yellow') === color;
                    return (
                      <button
                        key={color}
                        type="button"
                        aria-label={t(`atlas.journal.stickyColors.${color}`)}
                        onClick={() =>
                          updateElementOnPage(
                            selectedItem.pageId,
                            selectedElement.id,
                            (cur) =>
                              cur.type === 'note'
                                ? { ...cur, stickyColor: color }
                                : cur
                          )
                        }
                        className={cn(
                          'h-4 w-4 rounded-full border cursor-pointer',
                          active
                            ? 'scale-110 ring-2 ring-[var(--journal-handle-brass)] border-black/30'
                            : 'border-black/20'
                        )}
                        style={{ backgroundColor: STICKY_SWATCH_CSS[color] }}
                      />
                    );
                  })}
                </div>
              )}
            </>
          )}

          {/* Photo context controls: Frame style + Caption visibility */}
          {selectedElement.type === 'photo' && !selectedElement.locked && (
            <>
              <button
                type="button"
                title={t('atlas.journal.cycleFrame')}
                aria-label={t('atlas.journal.cycleFrame')}
                onClick={() => {
                  const idx = PHOTO_FRAME_STYLES.indexOf(selectedElement.frame);
                  const nextFrame =
                    PHOTO_FRAME_STYLES[(idx + 1) % PHOTO_FRAME_STYLES.length];
                  updateElementOnPage(
                    selectedItem.pageId,
                    selectedElement.id,
                    (cur) =>
                      cur.type === 'photo' ? { ...cur, frame: nextFrame } : cur
                  );
                }}
                className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 hover:bg-[var(--surface-hover)] cursor-pointer whitespace-nowrap"
              >
                <Frame className="h-3 w-3" aria-hidden="true" />
                <span className="capitalize">{selectedElement.frame}</span>
              </button>

              <button
                type="button"
                title={t('atlas.journal.toggleCaption')}
                aria-label={t('atlas.journal.toggleCaption')}
                onClick={() => {
                  const nextShow = selectedElement.showCaption === false;
                  updateElementOnPage(
                    selectedItem.pageId,
                    selectedElement.id,
                    (cur) =>
                      cur.type === 'photo'
                        ? { ...cur, showCaption: nextShow }
                        : cur
                  );
                }}
                className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 hover:bg-[var(--surface-hover)] cursor-pointer whitespace-nowrap"
              >
                {selectedElement.showCaption === false ? (
                  <EyeOff className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <Eye className="h-3 w-3" aria-hidden="true" />
                )}
                <span>{t('atlas.journal.captionShort')}</span>
              </button>
            </>
          )}

          {/* Map style */}
          {selectedElement.type === 'map' && !selectedElement.locked && (
            <button
              type="button"
              title={t('atlas.journal.cycleFrame')}
              aria-label={t('atlas.journal.cycleFrame')}
              onClick={() => {
                const nextStyle =
                  selectedElement.style === 'clean' ? 'taped' : 'clean';
                updateElementOnPage(
                  selectedItem.pageId,
                  selectedElement.id,
                  (cur) =>
                    cur.type === 'map' ? { ...cur, style: nextStyle } : cur
                );
              }}
              className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 hover:bg-[var(--surface-hover)] cursor-pointer whitespace-nowrap"
            >
              <Frame className="h-3 w-3" aria-hidden="true" />
              <span className="capitalize">
                {selectedElement.style ?? 'taped'}
              </span>
            </button>
          )}

          {/* Sticker color variants */}
          {selectedElement.type === 'sticker' && !selectedElement.locked && (
            <div className="inline-flex items-center gap-1 px-1">
              {STICKER_COLOR_VARIANT_IDS.map((variant) => {
                const cfg = STICKER_COLOR_VARIANTS[variant];
                const active =
                  (selectedElement.colorVariant ?? 'ink') === variant;
                return (
                  <button
                    key={variant}
                    type="button"
                    aria-label={t(cfg.labelKey)}
                    onClick={() =>
                      updateElementOnPage(
                        selectedItem.pageId,
                        selectedElement.id,
                        (cur) =>
                          cur.type === 'sticker'
                            ? { ...cur, colorVariant: variant }
                            : cur
                      )
                    }
                    className={cn(
                      'h-4 w-4 rounded-full border cursor-pointer transition-transform',
                      active
                        ? 'scale-110 ring-2 ring-[var(--journal-handle-brass)] border-[var(--journal-paper)]'
                        : 'border-[var(--border-strong)]'
                    )}
                    style={{ backgroundColor: cfg.cssColor }}
                  />
                );
              })}
            </div>
          )}

          {/* Stops connecting-lines toggle */}
          {selectedElement.type === 'stops' && !selectedElement.locked && (
            <button
              type="button"
              title={t('atlas.journal.toggleStopLines')}
              aria-label={t('atlas.journal.toggleStopLines')}
              onClick={() => {
                const nextLines = selectedElement.showConnectingLines === false;
                updateElementOnPage(
                  selectedItem.pageId,
                  selectedElement.id,
                  (cur) =>
                    cur.type === 'stops'
                      ? { ...cur, showConnectingLines: nextLines }
                      : cur
                );
              }}
              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 bg-[var(--surface-inset)] text-[var(--ink-secondary)] hover:bg-[var(--surface-hover)] cursor-pointer whitespace-nowrap"
            >
              {selectedElement.showConnectingLines === false ? (
                <>
                  <List className="h-3 w-3" aria-hidden="true" />
                  <span>{t('atlas.journal.stopsPlainList')}</span>
                </>
              ) : (
                <>
                  <GitCommitVertical className="h-3 w-3" aria-hidden="true" />
                  <span>{t('atlas.journal.stopsRouteLines')}</span>
                </>
              )}
            </button>
          )}

          {/* Stops / Gallery scope toggle */}
          {(selectedElement.type === 'stops' ||
            selectedElement.type === 'gallery') &&
            !selectedElement.locked &&
            (trip.days?.length ?? 0) > 0 && (
              <button
                type="button"
                onClick={() =>
                  cycleScopeForElement(selectedItem.pageId, selectedElement)
                }
                className="rounded-full px-2 py-0.5 bg-[var(--surface-inset)] text-[var(--ink-secondary)] hover:bg-[var(--surface-hover)] cursor-pointer whitespace-nowrap"
              >
                {selectedElement.scope === 'day' &&
                selectedElement.dayNumber != null
                  ? t('atlas.journal.dayLabel', {
                      number: selectedElement.dayNumber,
                    })
                  : t('atlas.journal.scopeAll')}
              </button>
            )}

          {!selectedElement.locked && (
            <>
              <span className="h-3.5 w-px bg-[var(--border-subtle)]" aria-hidden="true" />

              {/* Touch-friendly fine rotation controls */}
              <button
                type="button"
                aria-label={t('atlas.journal.rotateLeft5')}
                title="-5°"
                onClick={() =>
                  updateElementOnPage(
                    selectedItem.pageId,
                    selectedElement.id,
                    (cur) => ({
                      ...cur,
                      rotation: nudgeRotation(cur.rotation, -5),
                    })
                  )
                }
                className="h-6 w-6 inline-flex items-center justify-center rounded-full hover:bg-[var(--surface-hover)] cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label={t('atlas.journal.resetRotation')}
                title="0°"
                onClick={() =>
                  updateElementOnPage(
                    selectedItem.pageId,
                    selectedElement.id,
                    (cur) => ({
                      ...cur,
                      rotation: 0,
                    })
                  )
                }
                className="px-1 h-6 inline-flex items-center justify-center rounded-full hover:bg-[var(--surface-hover)] font-numeric tabular-nums text-[10px] cursor-pointer"
              >
                {Math.round(selectedElement.rotation)}°
              </button>
              <button
                type="button"
                aria-label={t('atlas.journal.rotateRight5')}
                title="+5°"
                onClick={() =>
                  updateElementOnPage(
                    selectedItem.pageId,
                    selectedElement.id,
                    (cur) => ({
                      ...cur,
                      rotation: nudgeRotation(cur.rotation, 5),
                    })
                  )
                }
                className="h-6 w-6 inline-flex items-center justify-center rounded-full hover:bg-[var(--surface-hover)] cursor-pointer"
              >
                <RotateCw className="h-3 w-3" aria-hidden="true" />
              </button>

              <span className="h-3.5 w-px bg-[var(--border-subtle)]" aria-hidden="true" />

              {/* Layer order (Ebene) */}
              <button
                type="button"
                aria-label={t('atlas.journal.layerForward')}
                title={t('atlas.journal.layerForward')}
                onClick={() =>
                  onMutatePageElements?.(selectedItem.pageId, (els) =>
                    bringForward(els, selectedElement.id)
                  )
                }
                className="h-6 w-6 inline-flex items-center justify-center rounded-full hover:bg-[var(--surface-hover)] cursor-pointer"
              >
                <ArrowUp className="h-3 w-3" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label={t('atlas.journal.layerBackward')}
                title={t('atlas.journal.layerBackward')}
                onClick={() =>
                  onMutatePageElements?.(selectedItem.pageId, (els) =>
                    sendBackward(els, selectedElement.id)
                  )
                }
                className="h-6 w-6 inline-flex items-center justify-center rounded-full hover:bg-[var(--surface-hover)] cursor-pointer"
              >
                <ArrowDown className="h-3 w-3" aria-hidden="true" />
              </button>

              {/* Duplicate (for non-singleton elements) */}
              {selectedElement.type !== 'map' &&
                selectedElement.type !== 'stamp' &&
                onDuplicateElement && (
                  <button
                    type="button"
                    aria-label={t('atlas.journal.duplicateElement')}
                    title={t('atlas.journal.duplicateElement')}
                    onClick={() =>
                      onDuplicateElement(selectedItem.pageId, selectedElement.id)
                    }
                    className="h-6 w-6 inline-flex items-center justify-center rounded-full hover:bg-[var(--surface-hover)] cursor-pointer"
                  >
                    <Copy className="h-3 w-3" aria-hidden="true" />
                  </button>
                )}
            </>
          )}

          {/* Lock / Unlock */}
          <button
            type="button"
            aria-label={
              selectedElement.locked
                ? t('atlas.journal.unlockElement')
                : t('atlas.journal.lockElement')
            }
            title={
              selectedElement.locked
                ? t('atlas.journal.unlockElement')
                : t('atlas.journal.lockElement')
            }
            onClick={() =>
              updateElementOnPage(
                selectedItem.pageId,
                selectedElement.id,
                (cur) => ({
                  ...cur,
                  locked: cur.locked ? undefined : true,
                })
              )
            }
            className={cn(
              'h-6 w-6 inline-flex items-center justify-center rounded-full cursor-pointer',
              selectedElement.locked
                ? 'bg-[var(--walk-accent-soft)] text-[var(--walk-ink)]'
                : 'hover:bg-[var(--surface-hover)]'
            )}
          >
            {selectedElement.locked ? (
              <Unlock className="h-3 w-3" aria-hidden="true" />
            ) : (
              <Lock className="h-3 w-3" aria-hidden="true" />
            )}
          </button>

          {/* Delete (disabled while locked) */}
          {!selectedElement.locked && (
            <button
              type="button"
              aria-label={t('atlas.journal.deleteElement')}
              title={t('atlas.journal.deleteElement')}
              onClick={() => {
                onMutatePageElements?.(selectedItem.pageId, (els) =>
                  els.filter((item) => item.id !== selectedElement.id)
                );
                onSelectElement?.(null);
                onSetEditingNoteId?.(null);
              }}
              className="h-6 w-6 inline-flex items-center justify-center rounded-full text-[var(--danger)] hover:bg-[var(--danger-soft)] cursor-pointer"
            >
              <Trash2 className="h-3 w-3" aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {/* Subtle page numbers on unified spread */}
      {isSpreadUnified && leftPageNumber != null && (
        <span
          aria-hidden="true"
          className="absolute bottom-2.5 left-0 w-1/2 text-center text-[11px] font-medium text-[var(--ink-faint)] font-numeric tabular-nums pointer-events-none z-0"
        >
          {leftPageNumber}
        </span>
      )}
      {isSpreadUnified && rightPageNumber != null && (
        <span
          aria-hidden="true"
          className="absolute bottom-2.5 right-0 w-1/2 text-center text-[11px] font-medium text-[var(--ink-faint)] font-numeric tabular-nums pointer-events-none z-0"
        >
          {rightPageNumber}
        </span>
      )}

      {/* Drag-and-drop highlight overlay */}
      {isDragOver && (
        <div className="journal-drop-overlay" aria-hidden="true">
          <span className="rounded-full bg-[var(--journal-microbar-bg)] border border-[var(--journal-handle-brass)] px-3 py-1 text-xs font-semibold text-[var(--ink-primary)] shadow-sm">
            {t('atlas.journal.dropHere')}
          </span>
        </div>
      )}
    </div>
  );

  if (isSpreadUnified) {
    return canvasBody;
  }

  return <div className="journal-canvas-stage">{canvasBody}</div>;
}
