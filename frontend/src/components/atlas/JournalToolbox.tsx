import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { useTranslation } from 'react-i18next';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  FilePlus2,
  GripHorizontal,
  Image as ImageIcon,
  Images,
  ListChecks,
  Map as MapIcon,
  Plus,
  Sparkles,
  Stamp,
  StickyNote,
  Trash2,
  Upload,
} from 'lucide-react';
import { Button, Dialog, Popover } from '@/components/ui';
import { api } from '@/lib/api';
import type { JournalDayDto, JournalTripDto } from '@/lib/types';
import { cn } from '@/lib/utils';
import {
  MAX_NOTE_LENGTH,
  NOTE_VARIANTS,
  STICKY_COLORS,
  countElementsByType,
  type JournalDocumentV1,
  type NoteVariant,
  type StickerId,
  type StickyColor,
} from './journalDocument';
import {
  JOURNAL_TOOL_DRAG_MIME,
  type JournalToolDropPayload,
} from './JournalCanvasPage';
import { STICKER_CATALOG, StickerGraphic } from './StickerPack';
import type { PhotoUploadOwner } from './useJournal';

const STICKY_SWATCH_CSS: Record<StickyColor, string> = {
  yellow: '#fae99e',
  sage: '#cde1c8',
  rose: '#f4d3de',
  sky: '#cae3f7',
};

export interface JournalToolboxProps {
  trip: JournalTripDto;
  doc: JournalDocumentV1;
  isMobile: boolean;
  canAddBlankPage: boolean;
  canDeletePage: boolean;
  onAddTool: (payload: JournalToolDropPayload) => void;
  onOpenPhotoPicker: () => void;
  onAddBlankPage: () => void;
  onDeletePage?: () => void;
}

function getSelectableDays(days: readonly JournalDayDto[] | null | undefined): JournalDayDto[] {
  if (!days) return [];
  return days.filter((d) => d.kind === 'Day' || d.kind === 'Transit');
}

function setDragPayload(e: DragEvent, payload: JournalToolDropPayload) {
  e.dataTransfer.setData(JOURNAL_TOOL_DRAG_MIME, JSON.stringify(payload));
  e.dataTransfer.effectAllowed = 'copy';
}

export function JournalToolbox({
  trip,
  doc,
  isMobile,
  canAddBlankPage,
  canDeletePage,
  onAddTool,
  onOpenPhotoPicker,
  onAddBlankPage,
  onDeletePage,
}: JournalToolboxProps) {
  const { t } = useTranslation();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileSubTray, setMobileSubTray] = useState<
    null | 'stops' | 'gallery' | 'note' | 'sticker'
  >(null);
  const [noteVariant, setNoteVariant] = useState<NoteVariant>('lined');
  const [stickyColor, setStickyColor] = useState<StickyColor>('yellow');

  // Draggable overlay position for Desktop left Werkzeugkiste
  const [overlayPos, setOverlayPos] = useState<{ x: number; y: number }>({
    x: 0,
    y: 0,
  });
  const dragStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  useEffect(() => {
    if (isMobile) return;
    const onPointerMove = (e: PointerEvent) => {
      const drag = dragStateRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;
      const maxX = Math.max(0, window.innerWidth - 280);
      const maxY = Math.max(0, window.innerHeight - 220);
      setOverlayPos({
        x: Math.max(-12, Math.min(maxX, drag.origX + (e.clientX - drag.startX))),
        y: Math.max(-12, Math.min(maxY, drag.origY + (e.clientY - drag.startY))),
      });
    };
    const onPointerUp = (e: PointerEvent) => {
      if (dragStateRef.current?.pointerId === e.pointerId) {
        dragStateRef.current = null;
      }
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [isMobile]);

  const handleStartToolboxDrag = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (isMobile) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      dragStateRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        origX: overlayPos.x,
        origY: overlayPos.y,
      };
    },
    [isMobile, overlayPos.x, overlayPos.y]
  );

  const noteVariantLabel = (variant: NoteVariant) => {
    switch (variant) {
      case 'lined':
        return t('atlas.journal.noteVariants.lined');
      case 'lined-untitled':
        return t('atlas.journal.noteVariants.linedUntitled');
      case 'unlined':
        return t('atlas.journal.noteVariants.unlined');
      case 'sticky':
        return t('atlas.journal.noteVariants.sticky');
    }
  };

  const mapCount = countElementsByType(doc, 'map');
  const stampCount = countElementsByType(doc, 'stamp');
  const mapUsed = mapCount >= 1;
  const stampUsed = stampCount >= 1;
  const selectableDays = useMemo(() => getSelectableDays(trip.days), [trip.days]);

  const [stopsScopeDayId, setStopsScopeDayId] = useState<string | null>(null);
  const [galleryScopeDayId, setGalleryScopeDayId] = useState<string | null>(null);

  const makeScopedPayload = (
    type: 'stops' | 'gallery',
    selectedDayId: string | null
  ): JournalToolDropPayload => {
    if (!selectedDayId) {
      return { type, scope: 'all', dayId: null, dayNumber: null };
    }
    const day = selectableDays.find((d) => d.dayId === selectedDayId);
    return {
      type,
      scope: 'day',
      dayId: day?.dayId ?? selectedDayId,
      dayNumber: day?.dayNumber ?? null,
    };
  };

  if (isMobile) {
    return (
      <aside
        aria-label={t('atlas.journal.toolbox.title')}
        data-testid="journal-toolbox-mobile"
        className="journal-toolbox-surface w-full shrink-0 rounded-t-2xl border-b-0 px-3 pt-1.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] overscroll-contain z-30"
      >
        {/* Grab handle / collapse toggle */}
        <button
          type="button"
          onClick={() => {
            setCollapsed((prev) => !prev);
            setMobileSubTray(null);
          }}
          aria-expanded={!collapsed}
          className="w-full flex flex-col items-center justify-center py-1 cursor-pointer"
        >
          <span className="h-1 w-9 rounded-full bg-[var(--journal-handle-brass)]/50 mb-1" />
          <span className="text-[11px] font-semibold tracking-wide text-[var(--ink-secondary)] inline-flex items-center gap-1">
            {t('atlas.journal.toolbox.title')}
            {collapsed ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </span>
        </button>

        {!collapsed && (
          <div className="space-y-2 pt-1">
            {/* Expandable sub-tray for day scopes or stickers */}
            {mobileSubTray === 'stops' && (
              <div className="flex items-center gap-1.5 overflow-x-auto atlas-scroll-hidden pb-1">
                <button
                  type="button"
                  onClick={() => {
                    onAddTool({ type: 'stops', scope: 'all' });
                    setMobileSubTray(null);
                  }}
                  className="shrink-0 min-h-9 px-3 rounded-full text-xs font-medium bg-[var(--route-primary-soft)] text-[var(--route-ink)] cursor-pointer"
                >
                  {t('atlas.journal.scopeAll')}
                </button>
                {selectableDays.map((day, idx) => (
                  <button
                    key={day.dayId}
                    type="button"
                    onClick={() => {
                      onAddTool({
                        type: 'stops',
                        scope: 'day',
                        dayId: day.dayId,
                        dayNumber: day.dayNumber ?? idx + 1,
                      });
                      setMobileSubTray(null);
                    }}
                    className="shrink-0 min-h-9 px-3 rounded-full text-xs font-medium bg-[var(--surface-inset)] text-[var(--ink-primary)] cursor-pointer"
                  >
                    {t('atlas.journal.dayLabel', {
                      number: day.dayNumber ?? idx + 1,
                    })}
                  </button>
                ))}
              </div>
            )}

            {mobileSubTray === 'gallery' && (
              <div className="flex items-center gap-1.5 overflow-x-auto atlas-scroll-hidden pb-1">
                <button
                  type="button"
                  onClick={() => {
                    onAddTool({ type: 'gallery', scope: 'all' });
                    setMobileSubTray(null);
                  }}
                  className="shrink-0 min-h-9 px-3 rounded-full text-xs font-medium bg-[var(--route-primary-soft)] text-[var(--route-ink)] cursor-pointer"
                >
                  {t('atlas.journal.scopeAll')}
                </button>
                {selectableDays.map((day, idx) => (
                  <button
                    key={day.dayId}
                    type="button"
                    onClick={() => {
                      onAddTool({
                        type: 'gallery',
                        scope: 'day',
                        dayId: day.dayId,
                        dayNumber: day.dayNumber ?? idx + 1,
                      });
                      setMobileSubTray(null);
                    }}
                    className="shrink-0 min-h-9 px-3 rounded-full text-xs font-medium bg-[var(--surface-inset)] text-[var(--ink-primary)] cursor-pointer"
                  >
                    {t('atlas.journal.dayLabel', {
                      number: day.dayNumber ?? idx + 1,
                    })}
                  </button>
                ))}
              </div>
            )}

            {mobileSubTray === 'note' && (
              <div className="space-y-1.5 pb-1">
                <div className="flex items-center gap-1.5 overflow-x-auto atlas-scroll-hidden">
                  {NOTE_VARIANTS.map((variant) => (
                    <button
                      key={variant}
                      type="button"
                      onClick={() => {
                        if (variant === 'sticky') {
                          setNoteVariant('sticky');
                        } else {
                          onAddTool({ type: 'note', noteVariant: variant });
                          setMobileSubTray(null);
                        }
                      }}
                      className={cn(
                        'shrink-0 min-h-9 px-3 rounded-full text-xs font-medium cursor-pointer',
                        variant === 'sticky' && noteVariant === 'sticky'
                          ? 'bg-[var(--route-primary)] text-[var(--ink-inverse)]'
                          : 'bg-[var(--surface-inset)] text-[var(--ink-primary)]'
                      )}
                    >
                      {noteVariantLabel(variant)}
                    </button>
                  ))}
                </div>
                {noteVariant === 'sticky' && (
                  <div className="flex items-center gap-2">
                    {STICKY_COLORS.map((color) => (
                      <button
                        key={color}
                        type="button"
                        aria-label={t(`atlas.journal.stickyColors.${color}`)}
                        onClick={() => {
                          setStickyColor(color);
                          onAddTool({
                            type: 'note',
                            noteVariant: 'sticky',
                            stickyColor: color,
                          });
                          setMobileSubTray(null);
                        }}
                        className="h-8 flex-1 rounded-lg border border-black/15 text-[11px] font-medium text-[#2c241b] cursor-pointer"
                        style={{ backgroundColor: STICKY_SWATCH_CSS[color] }}
                      >
                        {t(`atlas.journal.stickyColors.${color}`)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {mobileSubTray === 'sticker' && (
              <div className="flex items-center gap-2 overflow-x-auto atlas-scroll-hidden py-1">
                {STICKER_CATALOG.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-label={t(item.labelKey)}
                    onClick={() => {
                      onAddTool({
                        type: 'sticker',
                        stickerId: item.id,
                        colorVariant: item.defaultColorVariant,
                      });
                      setMobileSubTray(null);
                    }}
                    className="shrink-0 h-11 w-11 rounded-xl border border-[var(--border-subtle)] bg-[var(--journal-paper)] p-1.5 flex items-center justify-center cursor-pointer"
                  >
                    <StickerGraphic
                      stickerId={item.id}
                      colorVariant={item.defaultColorVariant}
                    />
                  </button>
                ))}
              </div>
            )}

            {/* Horizontal touch icon strip + blank page button */}
            <div className="flex items-center gap-1.5 overflow-x-auto atlas-scroll-hidden pb-0.5">
              <button
                type="button"
                disabled={mapUsed}
                onClick={() => onAddTool({ type: 'map' })}
                className={cn(
                  'shrink-0 min-w-[60px] min-h-[48px] px-2 py-1 rounded-xl border border-[var(--border-subtle)] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-opacity',
                  mapUsed
                    ? 'opacity-45 cursor-not-allowed bg-[var(--surface-inset)]'
                    : 'bg-[var(--journal-paper)] text-[var(--ink-primary)] cursor-pointer'
                )}
              >
                <MapIcon className="h-4 w-4 text-[var(--route-ink)]" aria-hidden="true" />
                <span>{t('atlas.journal.toolbox.map')}</span>
              </button>

              <button
                type="button"
                disabled={stampUsed}
                onClick={() => onAddTool({ type: 'stamp' })}
                className={cn(
                  'shrink-0 min-w-[60px] min-h-[48px] px-2 py-1 rounded-xl border border-[var(--border-subtle)] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-opacity',
                  stampUsed
                    ? 'opacity-45 cursor-not-allowed bg-[var(--surface-inset)]'
                    : 'bg-[var(--journal-paper)] text-[var(--ink-primary)] cursor-pointer'
                )}
              >
                <Stamp className="h-4 w-4 text-[var(--walk-ink)]" aria-hidden="true" />
                <span>{t('atlas.journal.toolbox.stamp')}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (selectableDays.length > 0) {
                    setMobileSubTray((cur) => (cur === 'stops' ? null : 'stops'));
                  } else {
                    onAddTool({ type: 'stops', scope: 'all' });
                  }
                }}
                className={cn(
                  'shrink-0 min-w-[60px] min-h-[48px] px-2 py-1 rounded-xl border flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer',
                  mobileSubTray === 'stops'
                    ? 'border-[var(--journal-handle-brass)] bg-[var(--journal-drop-zone)] text-[var(--ink-primary)]'
                    : 'border-[var(--border-subtle)] bg-[var(--journal-paper)] text-[var(--ink-primary)]'
                )}
              >
                <ListChecks className="h-4 w-4 text-[var(--route-ink)]" aria-hidden="true" />
                <span>{t('atlas.journal.toolbox.stops')}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (selectableDays.length > 0) {
                    setMobileSubTray((cur) => (cur === 'gallery' ? null : 'gallery'));
                  } else {
                    onAddTool({ type: 'gallery', scope: 'all' });
                  }
                }}
                className={cn(
                  'shrink-0 min-w-[60px] min-h-[48px] px-2 py-1 rounded-xl border flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer',
                  mobileSubTray === 'gallery'
                    ? 'border-[var(--journal-handle-brass)] bg-[var(--journal-drop-zone)] text-[var(--ink-primary)]'
                    : 'border-[var(--border-subtle)] bg-[var(--journal-paper)] text-[var(--ink-primary)]'
                )}
              >
                <Images className="h-4 w-4 text-[var(--route-ink)]" aria-hidden="true" />
                <span>{t('atlas.journal.toolbox.gallery')}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMobileSubTray(null);
                  onOpenPhotoPicker();
                }}
                className="shrink-0 min-w-[60px] min-h-[48px] px-2 py-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--journal-paper)] text-[var(--ink-primary)] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer"
              >
                <Camera className="h-4 w-4 text-[var(--route-ink)]" aria-hidden="true" />
                <span>{t('atlas.journal.toolbox.photo')}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setMobileSubTray((cur) => (cur === 'note' ? null : 'note'))
                }
                className={cn(
                  'shrink-0 min-w-[60px] min-h-[48px] px-2 py-1 rounded-xl border flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer',
                  mobileSubTray === 'note'
                    ? 'border-[var(--journal-handle-brass)] bg-[var(--journal-drop-zone)] text-[var(--ink-primary)]'
                    : 'border-[var(--border-subtle)] bg-[var(--journal-paper)] text-[var(--ink-primary)]'
                )}
              >
                <StickyNote className="h-4 w-4 text-[var(--walk-ink)]" aria-hidden="true" />
                <span>{t('atlas.journal.toolbox.note')}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setMobileSubTray((cur) => (cur === 'sticker' ? null : 'sticker'))
                }
                className={cn(
                  'shrink-0 min-w-[60px] min-h-[48px] px-2 py-1 rounded-xl border flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer',
                  mobileSubTray === 'sticker'
                    ? 'border-[var(--journal-handle-brass)] bg-[var(--journal-drop-zone)] text-[var(--ink-primary)]'
                    : 'border-[var(--border-subtle)] bg-[var(--journal-paper)] text-[var(--ink-primary)]'
                )}
              >
                <Sparkles className="h-4 w-4 text-[var(--journal-handle-brass)]" aria-hidden="true" />
                <span>{t('atlas.journal.toolbox.sticker')}</span>
              </button>

              {canAddBlankPage && (
                <button
                  type="button"
                  aria-label={t('atlas.journal.toolbox.addBlankPage')}
                  onClick={onAddBlankPage}
                  className="shrink-0 min-w-[48px] min-h-[48px] px-2.5 py-1 rounded-xl border border-dashed border-[var(--journal-handle-brass)] bg-[var(--journal-drop-zone)] text-[var(--ink-primary)] flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold cursor-pointer"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>{t('atlas.journal.toolbox.pageShort')}</span>
                </button>
              )}

              {canDeletePage && onDeletePage && (
                <button
                  type="button"
                  aria-label={t('atlas.journal.toolbox.deletePage')}
                  onClick={onDeletePage}
                  className="shrink-0 min-w-[48px] min-h-[48px] px-2.5 py-1 rounded-xl border border-[var(--danger)]/35 bg-[var(--danger-soft)] text-[var(--danger)] flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  <span>{t('atlas.journal.toolbox.deletePageShort')}</span>
                </button>
              )}
            </div>
          </div>
        )}
      </aside>
    );
  }

  // Desktop (>= 960px): Floating draggable left-edge overlay Werkzeugkiste (does not shift book)
  return (
    <aside
      aria-label={t('atlas.journal.toolbox.title')}
      data-testid="journal-toolbox-desktop"
      className={cn(
        'journal-toolbox-surface absolute left-3 top-3 rounded-2xl flex flex-col z-30',
        collapsed ? 'w-auto' : 'w-[244px] max-h-[calc(100%-24px)]'
      )}
      style={{
        transform: `translate(${overlayPos.x}px, ${overlayPos.y}px)`,
      }}
    >
      <div
        onPointerDown={handleStartToolboxDrag}
        className="flex items-center justify-between gap-2 px-3 py-2 cursor-grab active:cursor-grabbing select-none"
      >
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--ink-primary)]">
          <GripHorizontal
            className="h-3.5 w-3.5 text-[var(--ink-faint)] shrink-0"
            aria-hidden="true"
          />
          {t('atlas.journal.toolbox.title')}
        </span>
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => setCollapsed((prev) => !prev)}
          aria-expanded={!collapsed}
          aria-label={t('atlas.journal.toolbox.title')}
          className="h-6 w-6 rounded-full inline-flex items-center justify-center text-[var(--ink-muted)] hover:bg-[var(--surface-hover)] cursor-pointer"
        >
          {collapsed ? (
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
          ) : (
            <ChevronUp className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </div>

      {!collapsed && (
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain atlas-scroll px-3 pb-3 space-y-2 border-t border-[var(--border-subtle)]/70 pt-2.5">
          {/* 1. Map (1/1) */}
          <button
            type="button"
            disabled={mapUsed}
            draggable={!mapUsed}
            onDragStart={(e) => {
              if (!mapUsed) setDragPayload(e, { type: 'map' });
            }}
            onClick={() => onAddTool({ type: 'map' })}
            className={cn(
              'w-full flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-left transition-colors',
              mapUsed
                ? 'border-[var(--border-subtle)] bg-[var(--surface-inset)]/70 opacity-60 cursor-not-allowed'
                : 'border-[var(--border-subtle)] bg-[var(--journal-paper)] hover:border-[var(--journal-handle-brass)] cursor-grab active:cursor-grabbing'
            )}
          >
            <span className="flex items-center gap-2 min-w-0">
              <span className="h-7 w-7 rounded-lg bg-[var(--route-primary-soft)] text-[var(--route-ink)] inline-flex items-center justify-center shrink-0">
                <MapIcon className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="text-xs font-medium text-[var(--ink-primary)] truncate">
                {t('atlas.journal.toolbox.map')}
              </span>
            </span>
            <span className="text-[10px] font-numeric font-semibold text-[var(--ink-muted)] shrink-0">
              ({mapCount}/1)
            </span>
          </button>

          {/* 2. Stamp (1/1) */}
          <button
            type="button"
            disabled={stampUsed}
            draggable={!stampUsed}
            onDragStart={(e) => {
              if (!stampUsed) setDragPayload(e, { type: 'stamp' });
            }}
            onClick={() => onAddTool({ type: 'stamp' })}
            className={cn(
              'w-full flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-left transition-colors',
              stampUsed
                ? 'border-[var(--border-subtle)] bg-[var(--surface-inset)]/70 opacity-60 cursor-not-allowed'
                : 'border-[var(--border-subtle)] bg-[var(--journal-paper)] hover:border-[var(--journal-handle-brass)] cursor-grab active:cursor-grabbing'
            )}
          >
            <span className="flex items-center gap-2 min-w-0">
              <span className="h-7 w-7 rounded-lg bg-[var(--walk-accent-soft)] text-[var(--walk-ink)] inline-flex items-center justify-center shrink-0">
                <Stamp className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="text-xs font-medium text-[var(--ink-primary)] truncate">
                {t('atlas.journal.toolbox.stamp')}
              </span>
            </span>
            <span className="text-[10px] font-numeric font-semibold text-[var(--ink-muted)] shrink-0">
              ({stampCount}/1)
            </span>
          </button>

          {/* 3. Stops with inline scope pills */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--journal-paper)] p-2 space-y-1.5">
            <button
              type="button"
              draggable
              onDragStart={(e) =>
                setDragPayload(e, makeScopedPayload('stops', stopsScopeDayId))
              }
              onClick={() =>
                onAddTool(makeScopedPayload('stops', stopsScopeDayId))
              }
              className="w-full flex items-center gap-2 text-left cursor-grab active:cursor-grabbing"
            >
              <span className="h-7 w-7 rounded-lg bg-[var(--route-primary-soft)] text-[var(--route-ink)] inline-flex items-center justify-center shrink-0">
                <ListChecks className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="text-xs font-medium text-[var(--ink-primary)] truncate">
                {t('atlas.journal.toolbox.stops')}
              </span>
            </button>
            {selectableDays.length > 0 && (
              <div className="flex items-center gap-1 overflow-x-auto atlas-scroll-hidden">
                <button
                  type="button"
                  onClick={() => setStopsScopeDayId(null)}
                  className={cn(
                    'shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold cursor-pointer',
                    stopsScopeDayId === null
                      ? 'bg-[var(--route-primary)] text-[var(--ink-inverse)]'
                      : 'bg-[var(--surface-inset)] text-[var(--ink-secondary)]'
                  )}
                >
                  {t('atlas.journal.scopeAll')}
                </button>
                {selectableDays.map((day, idx) => (
                  <button
                    key={day.dayId}
                    type="button"
                    onClick={() => setStopsScopeDayId(day.dayId)}
                    className={cn(
                      'shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold cursor-pointer',
                      stopsScopeDayId === day.dayId
                        ? 'bg-[var(--route-primary)] text-[var(--ink-inverse)]'
                        : 'bg-[var(--surface-inset)] text-[var(--ink-secondary)]'
                    )}
                  >
                    {t('atlas.journal.dayLabel', {
                      number: day.dayNumber ?? idx + 1,
                    })}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* 4. Gallery with inline scope pills */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--journal-paper)] p-2 space-y-1.5">
            <button
              type="button"
              draggable
              onDragStart={(e) =>
                setDragPayload(
                  e,
                  makeScopedPayload('gallery', galleryScopeDayId)
                )
              }
              onClick={() =>
                onAddTool(makeScopedPayload('gallery', galleryScopeDayId))
              }
              className="w-full flex items-center gap-2 text-left cursor-grab active:cursor-grabbing"
            >
              <span className="h-7 w-7 rounded-lg bg-[var(--route-primary-soft)] text-[var(--route-ink)] inline-flex items-center justify-center shrink-0">
                <Images className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="text-xs font-medium text-[var(--ink-primary)] truncate">
                {t('atlas.journal.toolbox.gallery')}
              </span>
            </button>
            {selectableDays.length > 0 && (
              <div className="flex items-center gap-1 overflow-x-auto atlas-scroll-hidden">
                <button
                  type="button"
                  onClick={() => setGalleryScopeDayId(null)}
                  className={cn(
                    'shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold cursor-pointer',
                    galleryScopeDayId === null
                      ? 'bg-[var(--route-primary)] text-[var(--ink-inverse)]'
                      : 'bg-[var(--surface-inset)] text-[var(--ink-secondary)]'
                  )}
                >
                  {t('atlas.journal.scopeAll')}
                </button>
                {selectableDays.map((day, idx) => (
                  <button
                    key={day.dayId}
                    type="button"
                    onClick={() => setGalleryScopeDayId(day.dayId)}
                    className={cn(
                      'shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold cursor-pointer',
                      galleryScopeDayId === day.dayId
                        ? 'bg-[var(--route-primary)] text-[var(--ink-inverse)]'
                        : 'bg-[var(--surface-inset)] text-[var(--ink-secondary)]'
                    )}
                  >
                    {t('atlas.journal.dayLabel', {
                      number: day.dayNumber ?? idx + 1,
                    })}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* 5. Single Photo (click or drag anywhere on spread) */}
          <button
            type="button"
            draggable
            onDragStart={(e) => setDragPayload(e, { type: 'photo' })}
            onClick={onOpenPhotoPicker}
            className="w-full flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--journal-paper)] hover:border-[var(--journal-handle-brass)] px-2.5 py-2 text-left cursor-grab active:cursor-grabbing transition-colors"
          >
            <span className="h-7 w-7 rounded-lg bg-[var(--surface-inset)] text-[var(--ink-primary)] inline-flex items-center justify-center shrink-0">
              <Camera className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="text-xs font-medium text-[var(--ink-primary)] truncate">
              {t('atlas.journal.toolbox.insertPhoto')}
            </span>
          </button>

          {/* 6. Note field with variant & sticky-color selector */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--journal-paper)] p-2 space-y-1.5">
            <button
              type="button"
              draggable
              onDragStart={(e) =>
                setDragPayload(e, {
                  type: 'note',
                  noteVariant,
                  stickyColor: noteVariant === 'sticky' ? stickyColor : undefined,
                })
              }
              onClick={() =>
                onAddTool({
                  type: 'note',
                  noteVariant,
                  stickyColor: noteVariant === 'sticky' ? stickyColor : undefined,
                })
              }
              className="w-full flex items-center gap-2 text-left cursor-grab active:cursor-grabbing"
            >
              <span className="h-7 w-7 rounded-lg bg-[var(--walk-accent-soft)] text-[var(--walk-ink)] inline-flex items-center justify-center shrink-0">
                <StickyNote className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="text-xs font-medium text-[var(--ink-primary)] truncate">
                {t('atlas.journal.toolbox.noteField')}
              </span>
            </button>
            <div className="flex flex-wrap gap-1">
              {NOTE_VARIANTS.map((variant) => (
                <button
                  key={variant}
                  type="button"
                  onClick={() => setNoteVariant(variant)}
                  className={cn(
                    'px-2 py-0.5 rounded-full text-[10px] font-semibold cursor-pointer',
                    noteVariant === variant
                      ? 'bg-[var(--route-primary)] text-[var(--ink-inverse)]'
                      : 'bg-[var(--surface-inset)] text-[var(--ink-secondary)]'
                  )}
                >
                  {noteVariantLabel(variant)}
                </button>
              ))}
            </div>
            {noteVariant === 'sticky' && (
              <div className="flex items-center gap-1.5 pt-0.5">
                {STICKY_COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    aria-label={t(`atlas.journal.stickyColors.${color}`)}
                    title={t(`atlas.journal.stickyColors.${color}`)}
                    onClick={() => setStickyColor(color)}
                    className={cn(
                      'h-5 w-5 rounded-full border cursor-pointer transition-transform',
                      stickyColor === color
                        ? 'scale-110 ring-2 ring-[var(--journal-handle-brass)] border-black/25'
                        : 'border-black/20'
                    )}
                    style={{ backgroundColor: STICKY_SWATCH_CSS[color] }}
                  />
                ))}
              </div>
            )}
          </div>

          {/* 7. Stickers & Tapes swatches */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--journal-paper)] p-2 space-y-1.5">
            <div className="text-[11px] font-semibold text-[var(--ink-secondary)]">
              {t('atlas.journal.toolbox.stickersHeading')}
            </div>
            <div className="grid grid-cols-5 gap-1">
              {STICKER_CATALOG.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  title={t(item.labelKey)}
                  aria-label={t(item.labelKey)}
                  draggable
                  onDragStart={(e) =>
                    setDragPayload(e, {
                      type: 'sticker',
                      stickerId: item.id as StickerId,
                      colorVariant: item.defaultColorVariant,
                    })
                  }
                  onClick={() =>
                    onAddTool({
                      type: 'sticker',
                      stickerId: item.id,
                      colorVariant: item.defaultColorVariant,
                    })
                  }
                  className="h-9 w-full rounded-lg border border-transparent hover:border-[var(--journal-handle-brass)] hover:bg-[var(--journal-drop-zone)] p-1 flex items-center justify-center cursor-grab active:cursor-grabbing transition-colors"
                >
                  <StickerGraphic
                    stickerId={item.id}
                    colorVariant={item.defaultColorVariant}
                  />
                </button>
              ))}
            </div>
          </div>

          {/* Page actions: Add blank page & Delete page */}
          <div className="pt-1 space-y-1.5 border-t border-[var(--border-subtle)]/70">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={!canAddBlankPage}
              onClick={onAddBlankPage}
              className="w-full justify-center"
            >
              <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('atlas.journal.toolbox.addBlankPage')}</span>
            </Button>

            {canDeletePage && onDeletePage && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onDeletePage}
                className="w-full justify-center text-[var(--danger)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)]"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('atlas.journal.toolbox.deletePage')}</span>
              </Button>
            )}
          </div>
        </div>
      )}
    </aside>
  );
}

/* ============================================================================
 * Quick Add Popover (available in Read & Design modes)
 * ========================================================================== */

export interface JournalQuickAddProps {
  trip: JournalTripDto;
  disabled?: boolean;
  onAddNote: (text: string) => void;
  onOpenPhotoPicker: () => void;
}

export function JournalQuickAdd({
  trip,
  disabled = false,
  onAddNote,
  onOpenPhotoPicker,
}: JournalQuickAddProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [noteMode, setNoteMode] = useState(false);
  const [noteText, setNoteText] = useState('');

  const handleSaveNote = () => {
    const trimmed = noteText.trim();
    if (!trimmed) return;
    onAddNote(trimmed);
    setNoteText('');
    setNoteMode(false);
    setOpen(false);
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setNoteMode(false);
      }}
      align="end"
      className="w-72 p-3"
      trigger={
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={disabled}
          className="h-8 rounded-full px-3 text-xs gap-1.5"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">{t('atlas.journal.quickAdd')}</span>
        </Button>
      }
    >
      {!noteMode ? (
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-[var(--ink-primary)] px-1 pb-0.5 truncate">
            {trip.title}
          </p>
          <button
            type="button"
            onClick={() => setNoteMode(true)}
            className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] cursor-pointer"
          >
            <StickyNote className="h-4 w-4 text-[var(--walk-ink)] shrink-0" aria-hidden="true" />
            <span>{t('atlas.journal.quickAddNote')}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onOpenPhotoPicker();
            }}
            className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] cursor-pointer"
          >
            <Camera className="h-4 w-4 text-[var(--route-ink)] shrink-0" aria-hidden="true" />
            <span>{t('atlas.journal.quickAddPhoto')}</span>
          </button>
        </div>
      ) : (
        <div className="space-y-2.5">
          <label className="block text-xs font-semibold text-[var(--ink-primary)]">
            {t('atlas.journal.quickAddNote')}
          </label>
          <textarea
            value={noteText}
            maxLength={MAX_NOTE_LENGTH}
            rows={4}
            autoFocus
            onChange={(e) => setNoteText(e.target.value)}
            placeholder={t('atlas.journal.notePlaceholder')}
            className="w-full rounded-lg border border-[var(--border-input)] bg-[var(--journal-paper)] px-2.5 py-2 text-xs text-[var(--ink-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--route-primary)]"
          />
          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setNoteMode(false)}
            >
              {t('app.cancel')}
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={noteText.trim().length === 0}
              onClick={handleSaveNote}
            >
              {t('app.save')}
            </Button>
          </div>
        </div>
      )}
    </Popover>
  );
}

/* ============================================================================
 * Trip Photo Picker Dialog (existing trip images + Upload photo)
 * ========================================================================== */

export interface JournalPhotoPickerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trip: JournalTripDto | null;
  uploadOwner?: PhotoUploadOwner;
  isUploading: boolean;
  onUploadAndPlace: (
    tripId: string,
    file: File,
    owner?: PhotoUploadOwner
  ) => Promise<void>;
  onSelectExisting: (attachmentId: string, label: string) => void;
}

export function JournalPhotoPickerDialog({
  open,
  onOpenChange,
  trip,
  uploadOwner,
  isUploading,
  onUploadAndPlace,
  onSelectExisting,
}: JournalPhotoPickerDialogProps) {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement | null>(null);

  if (!trip) return null;

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('atlas.journal.photoPickerTitle')}
      description={t('atlas.journal.photoPickerSubtitle')}
      size="md"
    >
      <div className="space-y-4">
        {trip.canUploadPhotos && (
          <div>
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                void onUploadAndPlace(trip.tripId, file, uploadOwner);
              }}
            />
            <Button
              type="button"
              variant="primary"
              size="sm"
              loading={isUploading}
              onClick={() => inputRef.current?.click()}
              className="w-full justify-center"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>
                {isUploading
                  ? t('atlas.journal.uploadingPhoto')
                  : t('atlas.journal.uploadNewPhoto')}
              </span>
            </Button>
          </div>
        )}

        {trip.images.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--border-subtle)] p-6 text-center space-y-1.5">
            <ImageIcon
              className="h-6 w-6 mx-auto text-[var(--ink-muted)]"
              aria-hidden="true"
            />
            <p className="text-xs text-[var(--ink-muted)]">
              {t('atlas.journal.photoPickerEmpty')}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2.5 max-h-[48dvh] overflow-y-auto overscroll-contain atlas-scroll pr-0.5">
            {trip.images.map((img) => (
              <button
                key={img.id}
                type="button"
                onClick={() => {
                  onSelectExisting(img.id, img.label);
                  onOpenChange(false);
                }}
                className="group relative aspect-square rounded-lg overflow-hidden border border-[var(--border-subtle)] bg-[var(--surface-inset)] hover:border-[var(--journal-handle-brass)] cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--route-primary)]"
              >
                <img
                  src={api.attachments.url(img.id)}
                  alt={img.label || trip.title}
                  className="w-full h-full object-cover transition-transform duration-150 group-hover:scale-105"
                />
                {img.label && (
                  <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/65 to-transparent px-1.5 py-1 text-[10px] text-white truncate">
                    {img.label}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
      </div>
    </Dialog>
  );
}
