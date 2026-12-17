import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Lock, MapPin, RotateCw } from 'lucide-react';
import { api } from '@/lib/api';
import type { JournalTripDto } from '@/lib/types';
import { cn } from '@/lib/utils';
import {
  formatVisitDateRange,
  getCountryName,
} from '@/components/atlas/atlasMath';
import type { CountriesDataset } from '@/components/atlas/countriesData';
import {
  resolveImagesForScope,
  resolveStopsForScope,
  type JournalElement,
  type JournalPageDoc,
  type JournalScopeDay,
  type MapElement,
  type PhotoElement,
} from './journalDocument';
import {
  applyCornerResize,
  applyDrag,
  applyNoteEdgeResize,
  applySpreadCornerResize,
  applySpreadDrag,
  snapRotation,
  type CornerHandle,
  type EdgeHandle,
} from './canvasTransform';
import {
  pageRectToSpreadRect,
  spreadRectToTargetPage,
  type BoxRectPct,
} from './domain/crossSpreadDrag';
import {
  drawJournalMapPlate,
  drawUnderFoilPageSheet,
} from '@/components/book/render/mapPlate';
import { StickerGraphic } from '@/components/book/render/elements/StickerPack';
import {
  QuoteElementView,
  StatsElementView,
  TicketElementView,
  WeatherElementView,
} from './KeepsakeWidgets';
import { StampPlateView } from './StampPlateView';
import { NoteElementView } from './elements/NoteElementView';
import {
  ChecklistElementView,
  DividerElementView,
  LocationPinElementView,
  PhotoStripElementView,
} from './elements/ExtendedKeepsakeViews';
import type { InnerBookTheme } from './bookTheme';
import {
  parseToolboxDragData,
  TOOLBOX_DRAG_MIME,
  type ToolboxDragPayload,
} from './ToolboxVisualCards';

export interface PhotoLightboxItem {
  attachmentId: string;
  label: string;
}

export interface ActiveSpreadDragState {
  element: JournalElement;
  trip: JournalTripDto | null;
  originSide: 'left' | 'right';
  spreadRect: BoxRectPct;
}

export interface CanvasPageProps {
  pageDoc: JournalPageDoc;
  trip: JournalTripDto | null;
  dataset: CountriesDataset | null;
  isDark: boolean;
  locale: string;
  shareToken?: string;
  pageNumber?: number;
  isChapterStart?: boolean;
  isUnderFoil?: boolean;
  underFoilSubtitle?: string;
  innerTheme?: InnerBookTheme;
  overlayOnly?: boolean;
  designMode: boolean;
  canEdit?: boolean;
  side: 'left' | 'right' | 'single';
  hasPairedRightPage?: boolean;
  hasPairedLeftPage?: boolean;
  selectedElementId: string | null;
  activeSpreadDragElementId?: string | null;
  onSpreadDragChange?: (dragState: ActiveSpreadDragState | null) => void;
  onSelectElement: (elementId: string | null, anchorNode: HTMLElement | null) => void;
  onChangeElements: (
    updater: (prev: JournalElement[]) => JournalElement[],
    options?: { recordHistory?: boolean }
  ) => void;
  onCommitHistoryBefore?: () => void;
  onTransferAcrossSpread?: (
    element: JournalElement,
    targetSide: 'left' | 'right'
  ) => void;
  onOpenPhotoLightbox?: (item: PhotoLightboxItem) => void;
  onRevealUnderFoil?: (trip: JournalTripDto) => void;
  onOpenCountryInAtlas?: (countryCode: string) => void;
  onDropToolboxItem?: (
    payload: ToolboxDragPayload,
    xPct: number,
    yPct: number
  ) => void;
}

function MapPlateElementView({
  trip,
  dataset,
  isDark,
  element,
}: {
  trip: JournalTripDto;
  dataset: CountriesDataset | null;
  isDark: boolean;
  element: MapElement;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !dataset) return;
    drawJournalMapPlate(canvas, { dataset, trip, isDark });
    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            if (canvasRef.current && dataset) {
              drawJournalMapPlate(canvasRef.current, { dataset, trip, isDark });
            }
          })
        : null;
    ro?.observe(canvas);
    return () => ro?.disconnect();
  }, [dataset, isDark, trip]);

  const mapStyle = element.style ?? 'taped';
  const isTaped = mapStyle === 'taped';
  const isFramed = mapStyle === 'framed';

  return (
    <div className="relative w-full h-full" data-map-style={mapStyle}>
      <div
        className={cn(
          'w-full h-full overflow-hidden bg-[var(--journal-plate-bg)]',
          isTaped &&
            'rounded-[calc(0.9*var(--ju,1cqw))] p-[calc(1.2*var(--ju,1cqw))] border border-[var(--journal-plate-matte)] shadow-[var(--journal-photo-shadow)]',
          isFramed &&
            'rounded-[2px] p-[calc(1.8*var(--ju,1cqw))] bg-[var(--journal-plate-border)] border-2 border-[var(--journal-handle-brass)]/75 shadow-[var(--journal-photo-shadow)] ring-1 ring-inset ring-[var(--journal-rule-strong,var(--journal-rule))]',
          mapStyle === 'clean' &&
            'rounded-[calc(0.9*var(--ju,1cqw))] border border-[var(--journal-rule)]'
        )}
      >
        <canvas
          ref={canvasRef}
          className="w-full h-full block rounded-[calc(0.4*var(--ju,1cqw))]"
        />
      </div>
      {isTaped && (
        <>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -top-[3%] left-[12%] w-[19%] h-[8%] -rotate-6 rounded-[1px]"
            style={{
              backgroundColor: 'var(--journal-tape)',
              border: '1px solid var(--journal-tape-edge)',
            }}
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -top-[3%] right-[12%] w-[19%] h-[8%] rotate-5 rounded-[1px]"
            style={{
              backgroundColor: 'var(--journal-tape)',
              border: '1px solid var(--journal-tape-edge)',
            }}
          />
        </>
      )}
    </div>
  );
}

function computeMagneticSnap(
  x: number,
  y: number,
  w: number,
  h: number,
  siblings: readonly JournalElement[],
  excludeId: string
): { x: number; y: number; guideX: number | null; guideY: number | null } {
  const THRESHOLD = 1.35;
  const xTargets = [50, 6, 94];
  const yTargets = [50, 14, 92];

  for (const s of siblings) {
    if (s.id === excludeId) continue;
    xTargets.push(s.x, s.x + s.w / 2, s.x + s.w);
    yTargets.push(s.y, s.y + s.h / 2, s.y + s.h);
  }

  let bestX = x;
  let guideX: number | null = null;
  let minDx = THRESHOLD;
  for (const target of xTargets) {
    const dLeft = Math.abs(x - target);
    const dCenter = Math.abs(x + w / 2 - target);
    const dRight = Math.abs(x + w - target);
    if (dCenter < minDx) {
      minDx = dCenter;
      bestX = target - w / 2;
      guideX = target;
    } else if (dLeft < minDx) {
      minDx = dLeft;
      bestX = target;
      guideX = target;
    } else if (dRight < minDx) {
      minDx = dRight;
      bestX = target - w;
      guideX = target;
    }
  }

  let bestY = y;
  let guideY: number | null = null;
  let minDy = THRESHOLD;
  for (const target of yTargets) {
    const dTop = Math.abs(y - target);
    const dMid = Math.abs(y + h / 2 - target);
    const dBot = Math.abs(y + h - target);
    if (dMid < minDy) {
      minDy = dMid;
      bestY = target - h / 2;
      guideY = target;
    } else if (dTop < minDy) {
      minDy = dTop;
      bestY = target;
      guideY = target;
    } else if (dBot < minDy) {
      minDy = dBot;
      bestY = target - h;
      guideY = target;
    }
  }

  return { x: bestX, y: bestY, guideX, guideY };
}

function PhotoElementView({
  element,
  shareToken,
  designMode,
  isSelected,
  onChange,
  onOpenLightbox,
}: {
  element: PhotoElement;
  shareToken?: string;
  designMode: boolean;
  isSelected: boolean;
  onChange: (patch: Partial<PhotoElement>) => void;
  onOpenLightbox?: (item: PhotoLightboxItem) => void;
}) {
  const { t } = useTranslation();
  const src = api.attachments.url(element.attachmentId, shareToken);
  const showCaption = element.showCaption !== false;
  const editable = designMode && isSelected && !element.locked;
  const isPolaroid = element.frame === 'polaroid';
  const isTaped = element.frame === 'taped';
  const isDeckle = element.frame === 'deckle';

  return (
    <div
      data-photo-frame={element.frame}
      className={cn(
        'relative w-full h-full flex flex-col',
        isPolaroid &&
          'bg-[var(--journal-plate-border)] p-[calc(1.3*var(--ju,1cqw))] pb-[calc(2.4*var(--ju,1cqw))] shadow-[var(--journal-photo-shadow)] border border-[var(--journal-plate-matte)] rounded-[2px]',
        isTaped && 'shadow-[var(--journal-photo-shadow)] rounded-[2px]',
        isDeckle &&
          'bg-[#F9F5EB] p-[calc(1.6*var(--ju,1cqw))] shadow-[var(--journal-photo-shadow)] border border-[#DDD4C1]',
        element.frame === 'clean' && 'rounded-[calc(0.8*var(--ju,1cqw))] overflow-hidden'
      )}
      style={
        isDeckle
          ? {
              clipPath:
                'polygon(1% 0%, 6% 1.2%, 14% 0.2%, 23% 1.4%, 34% 0.3%, 46% 1.3%, 58% 0.2%, 70% 1.4%, 82% 0.3%, 93% 1.2%, 99% 0.2%, 100% 12%, 98.8% 26%, 99.8% 42%, 98.9% 58%, 100% 76%, 99% 98%, 90% 99.6%, 78% 98.5%, 65% 99.8%, 52% 98.7%, 38% 99.7%, 24% 98.5%, 12% 99.6%, 1% 98.4%, 0% 82%, 1.1% 64%, 0.2% 46%, 1.2% 28%, 0.1% 12%)',
            }
          : undefined
      }
    >
      {isTaped && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-[5%] left-1/2 -translate-x-1/2 w-[36%] h-[11%] -rotate-2 z-[2]"
          style={{
            backgroundColor: 'var(--journal-tape)',
            border: '1px solid var(--journal-tape-edge)',
          }}
        />
      )}
      <div
        className={cn(
          'flex-1 min-h-0 overflow-hidden bg-[var(--journal-plate-bg)]',
          !designMode && onOpenLightbox && 'cursor-zoom-in'
        )}
        onClick={(e) => {
          if (designMode || !onOpenLightbox) return;
          e.stopPropagation();
          onOpenLightbox({
            attachmentId: element.attachmentId,
            label: element.caption?.trim() || '',
          });
        }}
      >
        <img
          src={src}
          alt={element.caption || ''}
          className="w-full h-full object-cover block"
          draggable={false}
          loading="lazy"
        />
      </div>

      {showCaption &&
        (isPolaroid || isDeckle || editable || Boolean(element.caption?.trim())) && (
          <div className="pt-[calc(0.9*var(--ju,1cqw))] px-[calc(0.4*var(--ju,1cqw))]">
            {editable ? (
              <input
                type="text"
                value={element.caption ?? ''}
                onChange={(e) => onChange({ caption: e.target.value })}
                onPointerDown={(e) => e.stopPropagation()}
                placeholder={t('journal.captionPlaceholder')}
                maxLength={120}
                className="w-full bg-transparent border-0 outline-none text-center font-serif italic text-[var(--ink-secondary)] placeholder:text-[var(--ink-muted)]/50"
                style={{ fontSize: 'calc(1.9 * var(--ju, 1cqw))' }}
              />
            ) : (
              <p
                className="text-center font-serif italic text-[var(--ink-secondary)] truncate"
                style={{ fontSize: 'calc(1.9 * var(--ju, 1cqw))' }}
              >
                {element.caption}
              </p>
            )}
          </div>
        )}
    </div>
  );
}

function UnderFoilOverlayCanvas({
  tripTitle,
  subtitle,
  isDark,
}: {
  tripTitle: string;
  subtitle: string;
  isDark: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    drawUnderFoilPageSheet(canvas, { tripTitle, subtitle, isDark });
    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            if (canvasRef.current) {
              drawUnderFoilPageSheet(canvasRef.current, {
                tripTitle,
                subtitle,
                isDark,
              });
            }
          })
        : null;
    ro?.observe(canvas);
    return () => ro?.disconnect();
  }, [isDark, subtitle, tripTitle]);

  return (
    <canvas
      ref={canvasRef}
      className="w-full h-full block"
      aria-label={`${tripTitle} — ${subtitle}`}
    />
  );
}

export interface JournalElementBodyProps {
  element: JournalElement;
  trip: JournalTripDto | null;
  scopeDays: readonly JournalScopeDay[];
  dataset: CountriesDataset | null;
  isDark: boolean;
  isDarkPaper: boolean;
  locale: string;
  shareToken?: string;
  designMode: boolean;
  canEdit: boolean;
  isSelected: boolean;
  isEditingNote: boolean;
  pageHeightPx: number;
  onRequestEditNote: () => void;
  onFinishEditNote: () => void;
  onPatchElement: (
    updater: (cur: JournalElement) => JournalElement,
    recordHistory?: boolean
  ) => void;
  onOpenPhotoLightbox?: (item: PhotoLightboxItem) => void;
  onOpenCountryInAtlas?: (countryCode: string) => void;
}

export function JournalElementBody({
  element: el,
  trip,
  scopeDays,
  dataset,
  isDark,
  isDarkPaper,
  locale,
  shareToken,
  designMode,
  canEdit,
  isSelected,
  isEditingNote,
  pageHeightPx,
  onRequestEditNote,
  onFinishEditNote,
  onPatchElement,
  onOpenPhotoLightbox,
  onOpenCountryInAtlas,
}: JournalElementBodyProps) {
  return (
    <div className="w-full h-full">
      {el.type === 'map' && trip && (
        <MapPlateElementView
          trip={trip}
          dataset={dataset}
          isDark={isDark}
          element={el}
        />
      )}

      {el.type === 'stamp' && trip && (
        <StampPlateView
          trip={trip}
          element={el}
          locale={locale}
          designMode={designMode}
          isDarkPaper={isDarkPaper}
          onOpenCountryInAtlas={onOpenCountryInAtlas}
        />
      )}

      {el.type === 'stops' && trip && (
        <StopsListView
          trip={trip}
          scopeDays={scopeDays}
          scope={el.scope}
          dayId={el.dayId}
          dayNumber={el.dayNumber}
          layout={el.layout ?? 'list'}
          showConnectingLines={el.showConnectingLines !== false}
        />
      )}

      {el.type === 'gallery' && trip && (
        <GalleryGridView
          trip={trip}
          scopeDays={scopeDays}
          scope={el.scope}
          dayId={el.dayId}
          dayNumber={el.dayNumber}
          layout={el.layout ?? 'grid'}
          shareToken={shareToken}
          designMode={designMode}
          onOpenPhotoLightbox={onOpenPhotoLightbox}
        />
      )}

      {el.type === 'photo' && (
        <PhotoElementView
          element={el}
          shareToken={shareToken}
          designMode={designMode}
          isSelected={isSelected}
          onChange={(patch) =>
            onPatchElement((cur) => (cur.type === 'photo' ? { ...cur, ...patch } : cur))
          }
          onOpenLightbox={onOpenPhotoLightbox}
        />
      )}

      {el.type === 'note' && (
        <NoteElementView
          element={el}
          designMode={designMode}
          isSelected={isSelected}
          isEditingText={isEditingNote}
          canQuickEdit={canEdit}
          pageHeightPx={pageHeightPx}
          onRequestEditText={onRequestEditNote}
          onFinishEditText={onFinishEditNote}
          onChange={(patch) =>
            onPatchElement((cur) => (cur.type === 'note' ? { ...cur, ...patch } : cur))
          }
        />
      )}

      {el.type === 'sticker' && (
        <StickerGraphic
          stickerId={el.stickerId}
          colorVariant={el.colorVariant}
          className="w-full h-full"
        />
      )}

      {el.type === 'stats' && (
        <StatsElementView
          trip={trip}
          element={el}
          designMode={designMode}
          isSelected={isSelected}
          onChangeField={(patch) =>
            onPatchElement((cur) => (cur.type === 'stats' ? { ...cur, ...patch } : cur))
          }
        />
      )}

      {el.type === 'quote' && (
        <QuoteElementView
          element={el}
          designMode={designMode}
          isSelected={isSelected}
          onChangeField={(patch) =>
            onPatchElement((cur) => (cur.type === 'quote' ? { ...cur, ...patch } : cur))
          }
        />
      )}

      {el.type === 'ticket' && (
        <TicketElementView
          element={el}
          designMode={designMode}
          isSelected={isSelected}
          onChangeField={(patch) =>
            onPatchElement((cur) => (cur.type === 'ticket' ? { ...cur, ...patch } : cur))
          }
        />
      )}

      {el.type === 'weather' && (
        <WeatherElementView
          element={el}
          designMode={designMode}
          isSelected={isSelected}
          onChangeField={(patch) =>
            onPatchElement((cur) => (cur.type === 'weather' ? { ...cur, ...patch } : cur))
          }
        />
      )}

      {el.type === 'checklist' && (
        <ChecklistElementView
          element={el}
          designMode={designMode}
          isSelected={isSelected}
          canEdit={canEdit}
          onChange={(patch) =>
            onPatchElement((cur) =>
              cur.type === 'checklist' ? { ...cur, ...patch } : cur
            )
          }
        />
      )}

      {el.type === 'location-pin' && (
        <LocationPinElementView
          element={el}
          designMode={designMode}
          isSelected={isSelected}
          onChange={(patch) =>
            onPatchElement((cur) =>
              cur.type === 'location-pin' ? { ...cur, ...patch } : cur
            )
          }
        />
      )}

      {el.type === 'divider' && (
        <DividerElementView
          element={el}
          designMode={designMode}
          isSelected={isSelected}
          isDarkPaper={isDarkPaper}
          onChange={(patch) =>
            onPatchElement((cur) =>
              cur.type === 'divider' ? { ...cur, ...patch } : cur
            )
          }
        />
      )}

      {el.type === 'photo-strip' && (
        <PhotoStripElementView
          element={el}
          trip={trip}
          shareToken={shareToken}
          designMode={designMode}
          isSelected={isSelected}
          onChange={(patch) =>
            onPatchElement((cur) =>
              cur.type === 'photo-strip' ? { ...cur, ...patch } : cur
            )
          }
          onOpenLightbox={onOpenPhotoLightbox}
        />
      )}
    </div>
  );
}

export function CanvasPage({
  pageDoc,
  trip,
  dataset,
  isDark,
  locale,
  shareToken,
  pageNumber,
  isChapterStart = false,
  isUnderFoil = false,
  underFoilSubtitle,
  innerTheme,
  overlayOnly = false,
  designMode,
  canEdit,
  side,
  hasPairedRightPage = false,
  hasPairedLeftPage = false,
  selectedElementId,
  activeSpreadDragElementId = null,
  onSpreadDragChange,
  onSelectElement,
  onChangeElements,
  onCommitHistoryBefore,
  onTransferAcrossSpread,
  onOpenPhotoLightbox,
  onRevealUnderFoil,
  onOpenCountryInAtlas,
  onDropToolboxItem,
}: CanvasPageProps) {
  const { t } = useTranslation();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const elementNodesRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const [pageHeightPx, setPageHeightPx] = useState(640);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [snapGuides, setSnapGuides] = useState<{
    x: number | null;
    y: number | null;
  }>({ x: null, y: null });
  const [isDropTarget, setIsDropTarget] = useState(false);

  const effectiveCanEdit = canEdit ?? designMode;

  useEffect(() => {
    if (!effectiveCanEdit && editingNoteId) {
      setEditingNoteId(null);
    }
  }, [effectiveCanEdit, editingNoteId]);

  useEffect(() => {
    if (designMode && editingNoteId && selectedElementId !== editingNoteId) {
      setEditingNoteId(null);
    }
  }, [designMode, editingNoteId, selectedElementId]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => {
      const h = el.getBoundingClientRect().height;
      if (h > 0) setPageHeightPx(h);
    };
    measure();
    const ro =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, []);

  const onSelectElementRef = useRef(onSelectElement);
  onSelectElementRef.current = onSelectElement;
  const lastNotifiedAnchorRef = useRef<{ id: string; node: HTMLDivElement } | null>(null);

  useEffect(() => {
    if (!selectedElementId) {
      lastNotifiedAnchorRef.current = null;
      return;
    }
    const node = elementNodesRef.current.get(selectedElementId) ?? null;
    if (
      node &&
      (lastNotifiedAnchorRef.current?.id !== selectedElementId ||
        lastNotifiedAnchorRef.current?.node !== node)
    ) {
      lastNotifiedAnchorRef.current = { id: selectedElementId, node };
      onSelectElementRef.current(selectedElementId, node);
    }
  }, [selectedElementId, pageDoc.elements.length]);

  const scopeDays: JournalScopeDay[] = useMemo(
    () =>
      (trip?.days ?? []).map((d) => ({
        id: d.dayId,
        dayNumber: d.dayNumber ?? 0,
        kind: d.kind,
        date: d.date,
      })),
    [trip?.days]
  );

  const sortedElements = useMemo(
    () => [...pageDoc.elements].sort((a, b) => a.zIndex - b.zIndex),
    [pageDoc.elements]
  );

  const patchElement = useCallback(
    (
      elementId: string,
      updater: (el: JournalElement) => JournalElement,
      recordHistory = true
    ) => {
      onChangeElements(
        (prev) => prev.map((el) => (el.id === elementId ? updater(el) : el)),
        { recordHistory }
      );
    },
    [onChangeElements]
  );

  const startTransformGesture = useCallback(
    (
      e: React.PointerEvent,
      el: JournalElement,
      mode:
        | { kind: 'drag' }
        | { kind: 'corner'; handle: CornerHandle }
        | { kind: 'edge'; handle: EdgeHandle }
        | { kind: 'rotate' }
    ) => {
      if (!designMode || el.locked) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      e.stopPropagation();
      const node = elementNodesRef.current.get(el.id) ?? null;
      onSelectElement(el.id, node);

      const container = containerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const startClientX = e.clientX;
      const startClientY = e.clientY;
      const startEl = el;
      const startSpreadX = side === 'right' ? el.x + 100 : el.x;
      const pairedRight = side === 'left' ? hasPairedRightPage : true;
      const pairedLeft = side === 'right' ? hasPairedLeftPage || true : true;
      const canCrossSpread =
        Boolean(onTransferAcrossSpread) &&
        ((side === 'right' && pairedLeft) || (side === 'left' && hasPairedRightPage));

      const centerClientX =
        rect.left + ((el.x + el.w / 2) / 100) * rect.width;
      const centerClientY =
        rect.top + ((el.y + el.h / 2) / 100) * rect.height;
      const startPointerAngle =
        (Math.atan2(startClientY - centerClientY, startClientX - centerClientX) *
          180) /
        Math.PI;

      let moved = false;
      let latestCrossTarget: {
        element: JournalElement;
        targetSide: 'left' | 'right';
      } | null = null;
      let latestSameSidePos: { x: number; y: number } | null = null;

      const onMove = (ev: PointerEvent) => {
        const dxPx = ev.clientX - startClientX;
        const dyPx = ev.clientY - startClientY;
        if (!moved && Math.hypot(dxPx, dyPx) < 3) return;
        if (!moved) {
          moved = true;
          onCommitHistoryBefore?.();
        }

        const dxPct = (dxPx / rect.width) * 100;
        const dyPct = (dyPx / rect.height) * 100;

        if (mode.kind === 'drag') {
          if (canCrossSpread && (side === 'left' || side === 'right')) {
            const dragged = applySpreadDrag(
              startSpreadX,
              startEl.y,
              startEl.w,
              startEl.h,
              dxPct,
              dyPct,
              200
            );
            const rawSpreadRect = pageRectToSpreadRect('left', {
              x: dragged.spreadX,
              y: dragged.y,
              w: startEl.w,
              h: startEl.h,
            });
            const resolved = spreadRectToTargetPage(
              rawSpreadRect,
              pairedLeft,
              pairedRight
            );

            if (resolved.side !== side) {
              latestCrossTarget = {
                element: {
                  ...startEl,
                  x: resolved.rect.x,
                  y: resolved.rect.y,
                },
                targetSide: resolved.side,
              };
              latestSameSidePos = null;
              setSnapGuides({ x: null, y: null });

              if (onSpreadDragChange) {
                onSpreadDragChange({
                  element: { ...startEl, x: resolved.rect.x, y: resolved.rect.y },
                  trip,
                  originSide: side,
                  spreadRect: rawSpreadRect,
                });
              } else {
                const localX =
                  side === 'right' ? dragged.spreadX - 100 : dragged.spreadX;
                patchElement(
                  startEl.id,
                  (cur) => ({ ...cur, x: localX, y: dragged.y }),
                  false
                );
              }
            } else {
              latestCrossTarget = null;
              const rawLocalX =
                side === 'right' ? dragged.spreadX - 100 : dragged.spreadX;
              const snapped = ev.altKey
                ? { x: rawLocalX, y: dragged.y, guideX: null, guideY: null }
                : computeMagneticSnap(
                    rawLocalX,
                    dragged.y,
                    startEl.w,
                    startEl.h,
                    pageDoc.elements,
                    startEl.id
                  );
              setSnapGuides({ x: snapped.guideX, y: snapped.guideY });
              latestSameSidePos = { x: snapped.x, y: snapped.y };

              if (onSpreadDragChange) {
                const snappedSpreadRect = pageRectToSpreadRect(side, {
                  x: snapped.x,
                  y: snapped.y,
                  w: startEl.w,
                  h: startEl.h,
                });
                onSpreadDragChange({
                  element: { ...startEl, x: snapped.x, y: snapped.y },
                  trip,
                  originSide: side,
                  spreadRect: snappedSpreadRect,
                });
              } else {
                patchElement(
                  startEl.id,
                  (cur) => ({ ...cur, x: snapped.x, y: snapped.y }),
                  false
                );
              }
            }
          } else {
            const next = applyDrag(startEl, dxPct, dyPct);
            const snapped = ev.altKey
              ? { x: next.x, y: next.y, guideX: null, guideY: null }
              : computeMagneticSnap(
                  next.x,
                  next.y,
                  next.w,
                  next.h,
                  pageDoc.elements,
                  startEl.id
                );
            setSnapGuides({ x: snapped.guideX, y: snapped.guideY });
            patchElement(
              startEl.id,
              () => ({ ...next, x: snapped.x, y: snapped.y }),
              false
            );
          }
          return;
        }

        if (mode.kind === 'corner') {
          if (canCrossSpread) {
            const resized = applySpreadCornerResize(
              startEl,
              startSpreadX,
              mode.handle,
              dxPct,
              dyPct,
              200
            );
            const localX =
              side === 'right' ? resized.spreadX - 100 : resized.spreadX;
            patchElement(
              startEl.id,
              () => ({ ...resized.element, x: localX }),
              false
            );
          } else {
            const next = applyCornerResize(startEl, mode.handle, dxPct, dyPct);
            patchElement(startEl.id, () => next, false);
          }
          return;
        }

        if (mode.kind === 'edge' && startEl.type === 'note') {
          const next = applyNoteEdgeResize(startEl, mode.handle, dxPct, dyPct);
          patchElement(startEl.id, () => next, false);
          return;
        }

        if (mode.kind === 'rotate') {
          const curAngle =
            (Math.atan2(ev.clientY - centerClientY, ev.clientX - centerClientX) *
              180) /
            Math.PI;
          const nextRot = snapRotation(
            startEl.rotation + (curAngle - startPointerAngle),
            ev.shiftKey
          );
          patchElement(startEl.id, (cur) => ({ ...cur, rotation: nextRot }), false);
        }
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        setSnapGuides({ x: null, y: null });
        onSpreadDragChange?.(null);

        if (latestCrossTarget && onTransferAcrossSpread) {
          onTransferAcrossSpread(
            latestCrossTarget.element,
            latestCrossTarget.targetSide
          );
        } else if (latestSameSidePos && onSpreadDragChange) {
          const finalPos = latestSameSidePos;
          patchElement(
            startEl.id,
            (cur) => ({ ...cur, x: finalPos.x, y: finalPos.y }),
            false
          );
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [
      designMode,
      hasPairedLeftPage,
      hasPairedRightPage,
      onCommitHistoryBefore,
      onSelectElement,
      onSpreadDragChange,
      onTransferAcrossSpread,
      pageDoc.elements,
      patchElement,
      side,
      trip,
    ]
  );

  const handleDragOver = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      if (!designMode || !onDropToolboxItem) return;
      const types = Array.from(e.dataTransfer?.types ?? []);
      if (types.includes(TOOLBOX_DRAG_MIME) || types.includes('text/plain')) {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        if (!isDropTarget) setIsDropTarget(true);
      }
    },
    [designMode, isDropTarget, onDropToolboxItem]
  );

  const handleDragLeave = useCallback(() => {
    if (isDropTarget) setIsDropTarget(false);
  }, [isDropTarget]);

  const handleDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      setIsDropTarget(false);
      if (!designMode || !onDropToolboxItem) return;
      const payload = parseToolboxDragData(e.dataTransfer);
      if (!payload) return;
      e.preventDefault();
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0 || rect.height <= 0) {
        onDropToolboxItem(payload, 50, 50);
        return;
      }
      const xPct = Math.max(8, Math.min(92, ((e.clientX - rect.left) / rect.width) * 100));
      const yPct = Math.max(12, Math.min(88, ((e.clientY - rect.top) / rect.height) * 100));
      onDropToolboxItem(payload, xPct, yPct);
    },
    [designMode, onDropToolboxItem]
  );

  if (!overlayOnly && isUnderFoil && trip) {
    return (
      <div
        className="relative w-full h-full overflow-hidden"
        style={{ containerType: 'inline-size' }}
      >
        <UnderFoilOverlayCanvas
          tripTitle={trip.title}
          subtitle={underFoilSubtitle || t('atlas.journal.stillUnderFoil')}
          isDark={isDark}
        />
        {onRevealUnderFoil && (
          <div className="absolute inset-x-0 bottom-8 flex justify-center z-[3]">
            <button
              type="button"
              data-no-book-swipe="true"
              onClick={() => onRevealUnderFoil(trip)}
              className="px-4 py-2 rounded-lg bg-[#2E1A02]/85 text-[#F6E4B8] border border-[#F6E4B8]/35 text-xs font-semibold tracking-wide hover:bg-[#2E1A02] cursor-pointer shadow-md"
            >
              {t('atlas.journal.scratchInAtlas')}
            </button>
          </div>
        )}
      </div>
    );
  }

  const dateRange = trip
    ? formatVisitDateRange(trip.startDate, trip.endDate, locale)
    : '';

  const frameStyle = innerTheme?.frameStyle ?? 'double-archival';
  const headerStyle = innerTheme?.headerStyle ?? 'classic-serif';
  const folioStyle = innerTheme?.folioStyle ?? 'diamond';
  const isDarkPaper = innerTheme?.isDarkPaper ?? isDark;

  return (
    <div
      ref={containerRef}
      data-journal-canvas-side={side}
      onPointerDown={() => {
        if (designMode && selectedElementId) {
          onSelectElement(null, null);
        }
        if (editingNoteId) {
          setEditingNoteId(null);
        }
      }}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={cn(
        'relative w-full h-full overflow-hidden transition-shadow',
        overlayOnly && !isDropTarget ? 'pointer-events-none' : 'pointer-events-auto',
        isDropTarget &&
          'ring-2 ring-inset ring-[var(--journal-handle-brass)] bg-[var(--journal-handle-brass)]/5'
      )}
      style={{
        containerType: 'inline-size',
        ['--ju' as string]: '1cqw',
      }}
    >
      {!overlayOnly && frameStyle === 'double-archival' && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-[calc(2.2*var(--ju,1cqw))] rounded-[2px] z-0"
          style={{
            border: '1px solid var(--journal-ornament, rgba(176,144,86,0.28))',
            boxShadow:
              'inset 0 0 0 3px transparent, inset 0 0 0 4px var(--journal-rule)',
          }}
        />
      )}
      {!overlayOnly && frameStyle === 'editorial-hairline' && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-[calc(6.5*var(--ju,1cqw))] top-[calc(9.5*var(--ju,1cqw))] h-px bg-[var(--journal-rule-strong,var(--journal-rule))] z-0"
        />
      )}
      {!overlayOnly && frameStyle === 'field-ticks' && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-[calc(2.5*var(--ju,1cqw))] z-0 opacity-65"
        >
          <span className="absolute top-0 left-0 w-3 h-3 border-t border-l border-[var(--ink-muted)]" />
          <span className="absolute top-0 right-0 w-3 h-3 border-t border-r border-[var(--ink-muted)]" />
          <span className="absolute bottom-0 left-0 w-3 h-3 border-b border-l border-[var(--ink-muted)]" />
          <span className="absolute bottom-0 right-0 w-3 h-3 border-b border-r border-[var(--ink-muted)]" />
        </div>
      )}
      {!overlayOnly && frameStyle === 'keepsake-rosette' && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-[calc(2.4*var(--ju,1cqw))] rounded-[8px] border border-dashed border-[var(--journal-ornament,rgba(176,144,86,0.34))] z-0"
        />
      )}

      {!overlayOnly && trip && (
        <header
          className="absolute top-0 inset-x-0 flex items-baseline justify-between gap-3 pointer-events-none z-[1]"
          style={{
            padding:
              'calc(3.6 * var(--ju, 1cqw)) calc(6.5 * var(--ju, 1cqw)) calc(1.2 * var(--ju, 1cqw))',
          }}
        >
          <div className="min-w-0">
            {side === 'right' && !isChapterStart ? (
              <span
                className={cn(
                  'uppercase tracking-[0.14em] text-[var(--ink-muted)] truncate block leading-tight',
                  headerStyle === 'field-mono' && 'font-mono tracking-[0.18em]'
                )}
                style={{ fontSize: 'calc(1.7 * var(--ju, 1cqw))' }}
              >
                {trip.countries
                  .map((c) => getCountryName(c.code, locale))
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            ) : (
              <h2
                className={cn(
                  'text-[var(--ink-primary)] truncate leading-tight',
                  headerStyle === 'editorial-italic' && 'font-serif italic font-medium tracking-tight',
                  headerStyle === 'field-mono' && 'font-mono uppercase tracking-[0.12em] font-bold',
                  headerStyle === 'keepsake-serif' && 'font-serif font-semibold tracking-normal',
                  headerStyle === 'classic-serif' && 'font-serif font-semibold tracking-tight'
                )}
                style={{
                  fontSize: isChapterStart
                    ? headerStyle === 'field-mono'
                      ? 'calc(3.4 * var(--ju, 1cqw))'
                      : 'calc(4.4 * var(--ju, 1cqw))'
                    : 'calc(2.5 * var(--ju, 1cqw))',
                }}
              >
                {trip.title}
              </h2>
            )}
          </div>
          {dateRange && (
            <span
              className="text-[var(--ink-muted)] font-numeric tabular-nums uppercase tracking-[0.12em] shrink-0"
              style={{ fontSize: 'calc(1.65 * var(--ju, 1cqw))' }}
            >
              {dateRange}
            </span>
          )}
        </header>
      )}

      {designMode && !overlayOnly && (
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none opacity-20 z-0"
          style={{
            backgroundImage:
              'radial-gradient(circle, var(--journal-handle-brass) 0.75px, transparent 0.75px)',
            backgroundSize: '24px 24px',
          }}
        />
      )}

      {designMode && snapGuides.x !== null && (
        <div
          aria-hidden="true"
          data-testid="journal-snap-guide-x"
          className="pointer-events-none absolute top-0 bottom-0 w-px bg-[var(--journal-handle-brass)]/80 z-[45]"
          style={{ left: `${snapGuides.x}%` }}
        />
      )}
      {designMode && snapGuides.y !== null && (
        <div
          aria-hidden="true"
          data-testid="journal-snap-guide-y"
          className="pointer-events-none absolute left-0 right-0 h-px bg-[var(--journal-handle-brass)]/80 z-[45]"
          style={{ top: `${snapGuides.y}%` }}
        />
      )}

      {sortedElements.map((el) => {
        const isSelected = designMode && selectedElementId === el.id;
        const isEditingThisNote = el.type === 'note' && editingNoteId === el.id;
        const canDrag = designMode && !el.locked && !isEditingThisNote;
        const isHiddenBySpreadDrag = activeSpreadDragElementId === el.id;

        return (
          <div
            key={el.id}
            ref={(node) => {
              if (node) {
                elementNodesRef.current.set(el.id, node);
              } else {
                elementNodesRef.current.delete(el.id);
              }
            }}
            data-testid={`journal-element-${el.id}`}
            data-element-id={el.id}
            data-element-type={el.type}
            data-selected={isSelected ? 'true' : 'false'}
            data-no-book-swipe={designMode || isEditingThisNote ? 'true' : undefined}
            onPointerDown={(e) => {
              if (!designMode) return;
              if (isEditingThisNote) {
                e.stopPropagation();
                return;
              }
              if (el.locked) {
                e.stopPropagation();
                onSelectElement(
                  el.id,
                  elementNodesRef.current.get(el.id) ?? null
                );
                return;
              }
              startTransformGesture(e, el, { kind: 'drag' });
            }}
            style={{
              position: 'absolute',
              left: `${el.x}%`,
              top: `${el.y}%`,
              width: `${el.w}%`,
              height: `${el.h}%`,
              transform: `rotate(${el.rotation}deg)`,
              transformOrigin: 'center center',
              zIndex: isSelected || isEditingThisNote ? 40 : el.zIndex + 2,
              opacity: isHiddenBySpreadDrag ? 0 : 1,
              pointerEvents: isHiddenBySpreadDrag ? 'none' : 'auto',
            }}
            className={cn(
              'select-none',
              canDrag && 'cursor-grab active:cursor-grabbing',
              designMode &&
                !isSelected &&
                'hover:outline hover:outline-1 hover:outline-dashed hover:outline-[var(--journal-selection-ring)]',
              isSelected &&
                'outline outline-2 outline-[var(--journal-selection-ring)] rounded-[2px]'
            )}
          >
            <JournalElementBody
              element={el}
              trip={trip}
              scopeDays={scopeDays}
              dataset={dataset}
              isDark={isDark}
              isDarkPaper={isDarkPaper}
              locale={locale}
              shareToken={shareToken}
              designMode={designMode}
              canEdit={effectiveCanEdit}
              isSelected={isSelected}
              isEditingNote={isEditingThisNote}
              pageHeightPx={pageHeightPx}
              onRequestEditNote={() => {
                if (!effectiveCanEdit || el.locked) return;
                if (designMode) {
                  onSelectElement(
                    el.id,
                    elementNodesRef.current.get(el.id) ?? null
                  );
                }
                setEditingNoteId(el.id);
              }}
              onFinishEditNote={() => {
                setEditingNoteId((cur) => (cur === el.id ? null : cur));
              }}
              onPatchElement={(updater, recordHistory = true) =>
                patchElement(el.id, updater, recordHistory)
              }
              onOpenPhotoLightbox={onOpenPhotoLightbox}
              onOpenCountryInAtlas={onOpenCountryInAtlas}
            />

            {isSelected && el.locked && (
              <div className="absolute -top-2.5 -right-2.5 h-5 w-5 rounded-full bg-[var(--journal-handle-brass)] text-white flex items-center justify-center shadow-xs pointer-events-none">
                <Lock className="h-3 w-3" aria-hidden="true" />
              </div>
            )}

            {isSelected && !el.locked && !isHiddenBySpreadDrag && (
              <>
                {(['nw', 'ne', 'sw', 'se'] as const).map((handle) => (
                  <button
                    key={handle}
                    type="button"
                    aria-label={`Resize ${handle}`}
                    onPointerDown={(e) =>
                      startTransformGesture(e, el, { kind: 'corner', handle })
                    }
                    className={cn(
                      'absolute h-3 w-3 rounded-full bg-[var(--journal-handle-fill)] border-2 border-[var(--journal-handle-brass)] shadow-xs z-20',
                      handle === 'nw' && '-top-1.5 -left-1.5 cursor-nwse-resize',
                      handle === 'ne' && '-top-1.5 -right-1.5 cursor-nesw-resize',
                      handle === 'sw' && '-bottom-1.5 -left-1.5 cursor-nesw-resize',
                      handle === 'se' && '-bottom-1.5 -right-1.5 cursor-nwse-resize'
                    )}
                  />
                ))}

                {el.type === 'note' && (
                  <>
                    <button
                      type="button"
                      aria-label="Resize east"
                      onPointerDown={(e) =>
                        startTransformGesture(e, el, { kind: 'edge', handle: 'e' })
                      }
                      className="absolute top-1/2 -right-1.5 -translate-y-1/2 h-4 w-2 rounded-full bg-[var(--journal-handle-fill)] border border-[var(--journal-handle-brass)] cursor-ew-resize z-20"
                    />
                    <button
                      type="button"
                      aria-label="Resize south"
                      onPointerDown={(e) =>
                        startTransformGesture(e, el, { kind: 'edge', handle: 's' })
                      }
                      className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-4 h-2 rounded-full bg-[var(--journal-handle-fill)] border border-[var(--journal-handle-brass)] cursor-ns-resize z-20"
                    />
                  </>
                )}

                <button
                  type="button"
                  aria-label={t('journal.toolbar.rotateHandle')}
                  onPointerDown={(e) =>
                    startTransformGesture(e, el, { kind: 'rotate' })
                  }
                  className="absolute -bottom-7 left-1/2 -translate-x-1/2 h-5 w-5 rounded-full bg-[var(--journal-handle-fill)] border border-[var(--journal-handle-brass)] text-[var(--journal-handle-brass)] flex items-center justify-center shadow-xs cursor-grab active:cursor-grabbing z-20"
                >
                  <RotateCw className="h-2.5 w-2.5" aria-hidden="true" />
                </button>
              </>
            )}
          </div>
        );
      })}

      {!overlayOnly && typeof pageNumber === 'number' && (
        <div
          className={cn(
            'journal-folio-strip',
            folioStyle === 'italic' && 'font-serif italic',
            folioStyle === 'bracketed' && 'font-mono'
          )}
        >
          {folioStyle === 'diamond'
            ? `◆ ${pageNumber} ◆`
            : folioStyle === 'bracketed'
              ? `[ ${String(pageNumber).padStart(2, '0')} ]`
              : pageNumber}
        </div>
      )}
    </div>
  );
}

function StopsListView({
  trip,
  scopeDays,
  scope,
  dayId,
  dayNumber,
  layout,
  showConnectingLines,
}: {
  trip: JournalTripDto;
  scopeDays: readonly JournalScopeDay[];
  scope: 'all' | 'day';
  dayId?: string | null;
  dayNumber?: number | null;
  layout: 'list' | 'timeline';
  showConnectingLines: boolean;
}) {
  const { t } = useTranslation();
  const stops = useMemo(
    () => resolveStopsForScope(trip.stops, scopeDays, scope, dayId, dayNumber),
    [dayId, dayNumber, scope, scopeDays, trip.stops]
  );

  const visible = stops.slice(0, 8);
  const overflow = Math.max(0, stops.length - visible.length);

  return (
    <div className="w-full h-full flex flex-col overflow-hidden" data-stops-layout={layout}>
      <div className="flex items-center justify-between border-b border-[var(--journal-rule)] pb-[calc(0.6*var(--ju,1cqw))] mb-[calc(1.0*var(--ju,1cqw))]">
        <span
          className="uppercase font-semibold tracking-[0.16em] text-[var(--ink-muted)]"
          style={{ fontSize: 'calc(1.65 * var(--ju, 1cqw))' }}
        >
          {scope === 'day' && dayNumber
            ? t('journal.dayStopsHeading', { day: dayNumber })
            : t('atlas.journal.stopsLabel')}
        </span>
        <span
          className="font-numeric tabular-nums text-[var(--ink-muted)]"
          style={{ fontSize: 'calc(1.55 * var(--ju, 1cqw))' }}
        >
          {stops.length}
        </span>
      </div>

      {visible.length === 0 ? (
        <div
          className="text-[var(--ink-muted)] italic font-serif"
          style={{ fontSize: 'calc(2.1 * var(--ju, 1cqw))' }}
        >
          {t('journal.noStopsForScope')}
        </div>
      ) : layout === 'timeline' ? (
        <ol className="relative flex-1 min-h-0 space-y-[calc(1.1*var(--ju,1cqw))] overflow-hidden pl-[calc(0.4*var(--ju,1cqw))]">
          {showConnectingLines && visible.length > 1 && (
            <span
              aria-hidden="true"
              className="absolute top-[calc(1.6*var(--ju,1cqw))] bottom-[calc(1.6*var(--ju,1cqw))] left-[calc(1.6*var(--ju,1cqw))] w-[1.5px] bg-[var(--journal-handle-brass)]/55"
            />
          )}
          {visible.map((stop, idx) => (
            <li
              key={stop.stopId ?? `${stop.title}-${idx}`}
              className="relative flex items-center gap-[calc(1.4*var(--ju,1cqw))]"
            >
              <span
                className="relative z-[1] h-[calc(2.6*var(--ju,1cqw))] w-[calc(2.6*var(--ju,1cqw))] rounded-full bg-[var(--route-primary)] text-white font-mono font-bold flex items-center justify-center shrink-0"
                style={{ fontSize: 'calc(1.35 * var(--ju, 1cqw))' }}
              >
                {idx + 1}
              </span>
              <div className="min-w-0 flex-1 px-[calc(1.3*var(--ju,1cqw))] py-[calc(0.6*var(--ju,1cqw))] rounded-[calc(0.8*var(--ju,1cqw))] border border-[var(--journal-rule)] bg-[var(--journal-paper-warm,var(--journal-paper))]/70 flex items-baseline justify-between gap-2">
                <span
                  className="font-serif font-medium text-[var(--ink-primary)] truncate"
                  style={{ fontSize: 'calc(2.15 * var(--ju, 1cqw))' }}
                >
                  {stop.title}
                </span>
                {stop.startTime && (
                  <span
                    className="font-mono font-numeric tabular-nums text-[var(--route-ink)] shrink-0"
                    style={{ fontSize: 'calc(1.55 * var(--ju, 1cqw))' }}
                  >
                    {stop.startTime.slice(0, 5)}
                  </span>
                )}
              </div>
            </li>
          ))}
          {overflow > 0 && (
            <li
              className="text-[var(--ink-muted)] italic pl-[calc(4.0*var(--ju,1cqw))]"
              style={{ fontSize: 'calc(1.7 * var(--ju, 1cqw))' }}
            >
              +{overflow} {t('atlas.journal.moreStops', { count: overflow })}
            </li>
          )}
        </ol>
      ) : (
        <ol className="relative flex-1 min-h-0 space-y-[calc(0.95*var(--ju,1cqw))] overflow-hidden">
          {showConnectingLines && visible.length > 1 && (
            <span
              aria-hidden="true"
              className="absolute top-[calc(1.3*var(--ju,1cqw))] bottom-[calc(1.3*var(--ju,1cqw))] left-[calc(1.05*var(--ju,1cqw))] w-px bg-[var(--route-primary)]/35"
            />
          )}
          {visible.map((stop, idx) => (
            <li
              key={stop.stopId ?? `${stop.title}-${idx}`}
              className="relative flex items-baseline gap-[calc(1.4*var(--ju,1cqw))]"
            >
              <span className="relative z-[1] mt-[calc(0.4*var(--ju,1cqw))] h-[calc(2.1*var(--ju,1cqw))] w-[calc(2.1*var(--ju,1cqw))] rounded-full border border-[var(--route-primary)] bg-[var(--journal-paper)] flex items-center justify-center shrink-0">
                <MapPin className="h-[60%] w-[60%] text-[var(--route-primary)]" />
              </span>
              <div className="min-w-0 flex-1 flex items-baseline justify-between gap-2">
                <span
                  className="font-medium text-[var(--ink-primary)] truncate"
                  style={{ fontSize: 'calc(2.25 * var(--ju, 1cqw))' }}
                >
                  {stop.title}
                </span>
                {stop.startTime && (
                  <span
                    className="font-numeric tabular-nums text-[var(--ink-muted)] shrink-0"
                    style={{ fontSize: 'calc(1.65 * var(--ju, 1cqw))' }}
                  >
                    {stop.startTime.slice(0, 5)}
                  </span>
                )}
              </div>
            </li>
          ))}
          {overflow > 0 && (
            <li
              className="text-[var(--ink-muted)] italic pl-[calc(3.5*var(--ju,1cqw))]"
              style={{ fontSize: 'calc(1.75 * var(--ju, 1cqw))' }}
            >
              +{overflow} {t('atlas.journal.moreStops', { count: overflow })}
            </li>
          )}
        </ol>
      )}
    </div>
  );
}

function GalleryGridView({
  trip,
  scopeDays,
  scope,
  dayId,
  dayNumber,
  layout,
  shareToken,
  designMode,
  onOpenPhotoLightbox,
}: {
  trip: JournalTripDto;
  scopeDays: readonly JournalScopeDay[];
  scope: 'all' | 'day';
  dayId?: string | null;
  dayNumber?: number | null;
  layout: 'grid' | 'collage' | 'filmstrip';
  shareToken?: string;
  designMode: boolean;
  onOpenPhotoLightbox?: (item: PhotoLightboxItem) => void;
}) {
  const { t } = useTranslation();
  const images = useMemo(
    () => resolveImagesForScope(trip.images, scopeDays, scope, dayId, dayNumber),
    [dayId, dayNumber, scope, scopeDays, trip.images]
  );

  const visible = images.slice(0, layout === 'filmstrip' ? 3 : 4);
  if (visible.length === 0) {
    return (
      <div className="w-full h-full rounded-[calc(1.0*var(--ju,1cqw))] border border-dashed border-[var(--journal-rule-strong,var(--journal-rule))] flex items-center justify-center p-2 text-center">
        <span
          className="text-[var(--ink-muted)] italic font-serif"
          style={{ fontSize: 'calc(1.9 * var(--ju, 1cqw))' }}
        >
          {t('journal.emptyGallery')}
        </span>
      </div>
    );
  }

  if (layout === 'filmstrip') {
    return (
      <div
        data-gallery-layout="filmstrip"
        className="w-full h-full rounded-[3px] bg-[#1E1C19] border border-[#3B362E] p-[calc(1.1*var(--ju,1cqw))] flex flex-col justify-between gap-[calc(0.8*var(--ju,1cqw))] shadow-[var(--journal-photo-shadow)]"
      >
        <div className="flex justify-between px-1 opacity-55">
          {Array.from({ length: 8 }).map((_, i) => (
            <span
              key={i}
              className="h-[calc(0.9*var(--ju,1cqw))] w-[calc(1.5*var(--ju,1cqw))] rounded-[1px] bg-[#EFE9DC]"
            />
          ))}
        </div>
        <div className="flex-1 min-h-0 grid grid-cols-3 gap-[calc(1.0*var(--ju,1cqw))]">
          {visible.map((img) => (
            <div
              key={img.id}
              onClick={(e) => {
                if (designMode || !onOpenPhotoLightbox) return;
                e.stopPropagation();
                onOpenPhotoLightbox({ attachmentId: img.id, label: img.label });
              }}
              className={cn(
                'overflow-hidden rounded-[1px] bg-black',
                !designMode && onOpenPhotoLightbox && 'cursor-zoom-in'
              )}
            >
              <img
                src={api.attachments.url(img.id, shareToken)}
                alt={img.label}
                className="w-full h-full object-cover block"
                draggable={false}
                loading="lazy"
              />
            </div>
          ))}
        </div>
        <div className="flex justify-between px-1 opacity-55">
          {Array.from({ length: 8 }).map((_, i) => (
            <span
              key={i}
              className="h-[calc(0.9*var(--ju,1cqw))] w-[calc(1.5*var(--ju,1cqw))] rounded-[1px] bg-[#EFE9DC]"
            />
          ))}
        </div>
      </div>
    );
  }

  if (layout === 'collage' && visible.length >= 2) {
    return (
      <div
        data-gallery-layout="collage"
        className="w-full h-full grid grid-cols-5 grid-rows-2 gap-[calc(1.0*var(--ju,1cqw))]"
      >
        {visible.map((img, idx) => (
          <div
            key={img.id}
            onClick={(e) => {
              if (designMode || !onOpenPhotoLightbox) return;
              e.stopPropagation();
              onOpenPhotoLightbox({ attachmentId: img.id, label: img.label });
            }}
            className={cn(
              'relative overflow-hidden rounded-[2px] bg-[var(--journal-plate-border)] p-[calc(0.6*var(--ju,1cqw))] shadow-[var(--journal-photo-shadow)] border border-[var(--journal-plate-matte)]',
              idx === 0 ? 'col-span-3 row-span-2' : 'col-span-2 row-span-1',
              !designMode && onOpenPhotoLightbox && 'cursor-zoom-in'
            )}
          >
            <img
              src={api.attachments.url(img.id, shareToken)}
              alt={img.label}
              className="w-full h-full object-cover block"
              draggable={false}
              loading="lazy"
            />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div
      data-gallery-layout="grid"
      className={cn(
        'w-full h-full grid gap-[calc(1.2*var(--ju,1cqw))]',
        visible.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
      )}
    >
      {visible.map((img) => (
        <div
          key={img.id}
          onClick={(e) => {
            if (designMode || !onOpenPhotoLightbox) return;
            e.stopPropagation();
            onOpenPhotoLightbox({ attachmentId: img.id, label: img.label });
          }}
          className={cn(
            'relative overflow-hidden rounded-[2px] bg-[var(--journal-plate-border)] p-[calc(0.7*var(--ju,1cqw))] shadow-[var(--journal-photo-shadow)] border border-[var(--journal-plate-matte)]',
            !designMode && onOpenPhotoLightbox && 'cursor-zoom-in'
          )}
        >
          <img
            src={api.attachments.url(img.id, shareToken)}
            alt={img.label}
            className="w-full h-full object-cover block"
            draggable={false}
            loading="lazy"
          />
        </div>
      ))}
    </div>
  );
}
