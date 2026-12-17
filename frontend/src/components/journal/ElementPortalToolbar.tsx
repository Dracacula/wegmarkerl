import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Lock,
  Minus,
  Plus,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  Trash2,
  Unlock,
} from 'lucide-react';
import { api } from '@/lib/api';
import type { JournalTripDto } from '@/lib/types';
import { cn } from '@/lib/utils';
import { getCountryName } from '@/components/atlas/atlasMath';
import {
  MAX_FONT_SCALE,
  MIN_FONT_SCALE,
  STICKER_COLOR_VARIANT_IDS,
  type JournalElement,
  type StickerColorVariant,
} from './journalDocument';
import {
  ARCHIVAL_INK_PALETTE,
  NOTE_FONT_FAMILIES,
  NOTE_PAPER_TINTS,
} from '@/components/book/config/palettes';
import { NOTE_DESIGNS, resolveNoteDesign } from '@/components/book/config/noteDesigns';
import { STAMP_DESIGNS } from '@/components/book/config/stampDesigns';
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
} from '@/components/book/config/elementStyles';
import { formatCoordinatesLabel } from './elements/ExtendedKeepsakeViews';
import { STICKER_COLOR_VARIANTS } from '@/components/book/render/elements/StickerPack';
import { nudgeRotation } from './canvasTransform';

export interface ElementPortalToolbarProps {
  element: JournalElement | null;
  anchorNode: HTMLElement | null;
  trip: JournalTripDto | null;
  placedStampCountries?: ReadonlySet<string>;
  locale: string;
  onUpdate: (updater: (el: JournalElement) => JournalElement) => void;
  onBringForward: () => void;
  onSendBackward: () => void;
  onDuplicate?: () => void;
  onDelete: () => void;
}

const GAP_PX = 10;
const VIEWPORT_PAD_PX = 12;

export function ElementPortalToolbar({
  element,
  anchorNode,
  trip,
  placedStampCountries,
  locale,
  onUpdate,
  onBringForward,
  onSendBackward,
  onDuplicate,
  onDelete,
}: ElementPortalToolbarProps) {
  const { t } = useTranslation();
  const barRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [inspectorOpen, setInspectorOpen] = useState(false);

  const [barPos, setBarPos] = useState<{
    top: number;
    left: number;
    placement: 'above' | 'below';
    visible: boolean;
  }>({ top: 0, left: 0, placement: 'above', visible: false });

  const [popPos, setPopPos] = useState<{ top: number; left: number }>({
    top: 0,
    left: 0,
  });

  useEffect(() => {
    setInspectorOpen(false);
  }, [element?.id]);

  const recomputePosition = useCallback(() => {
    if (!element || !anchorNode || !barRef.current) {
      setBarPos((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }

    const rect = anchorNode.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      return;
    }

    const barRect = barRef.current.getBoundingClientRect();
    const barW = Math.max(barRect.width, 160);
    const barH = Math.max(barRect.height, 36);
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let placement: 'above' | 'below' = 'above';
    let top = rect.top - barH - GAP_PX;
    if (top < VIEWPORT_PAD_PX) {
      const belowTop = rect.bottom + GAP_PX;
      if (belowTop + barH <= vh - VIEWPORT_PAD_PX) {
        placement = 'below';
        top = belowTop;
      } else {
        top = Math.max(VIEWPORT_PAD_PX, Math.min(vh - barH - VIEWPORT_PAD_PX, top));
      }
    }

    const idealLeft = rect.left + rect.width / 2 - barW / 2;
    const left = Math.max(
      VIEWPORT_PAD_PX,
      Math.min(vw - barW - VIEWPORT_PAD_PX, idealLeft)
    );

    setBarPos({ top: Math.round(top), left: Math.round(left), placement, visible: true });

    if (inspectorOpen && popoverRef.current) {
      const popRect = popoverRef.current.getBoundingClientRect();
      const popW = Math.max(popRect.width, 256);
      const popH = Math.max(popRect.height, 140);
      let popTop = placement === 'above' ? top - popH - 8 : top + barH + 8;
      if (popTop < VIEWPORT_PAD_PX) {
        popTop = Math.min(vh - popH - VIEWPORT_PAD_PX, rect.bottom + GAP_PX);
      }
      if (popTop + popH > vh - VIEWPORT_PAD_PX) {
        popTop = Math.max(VIEWPORT_PAD_PX, vh - popH - VIEWPORT_PAD_PX);
      }
      const popLeft = Math.max(
        VIEWPORT_PAD_PX,
        Math.min(vw - popW - VIEWPORT_PAD_PX, left + barW / 2 - popW / 2)
      );
      setPopPos({ top: Math.round(popTop), left: Math.round(popLeft) });
    }
  }, [anchorNode, element, inspectorOpen]);

  useLayoutEffect(() => {
    recomputePosition();
  }, [
    recomputePosition,
    element?.id,
    element?.x,
    element?.y,
    element?.w,
    element?.h,
    element?.rotation,
    inspectorOpen,
  ]);

  useEffect(() => {
    if (!anchorNode || !element) return;
    let rafId: number | null = null;
    const schedule = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        recomputePosition();
      });
    };

    const ro =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
    ro?.observe(anchorNode);
    if (barRef.current) ro?.observe(barRef.current);
    window.addEventListener('resize', schedule);
    window.addEventListener('scroll', schedule, true);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      ro?.disconnect();
      window.removeEventListener('resize', schedule);
      window.removeEventListener('scroll', schedule, true);
    };
  }, [anchorNode, element, recomputePosition]);

  if (!element || !anchorNode || typeof document === 'undefined') {
    return null;
  }

  const isLocked = Boolean(element.locked);
  const canDuplicate =
    Boolean(onDuplicate) && element.type !== 'map' && element.type !== 'stamp';

  const tripDays = (trip?.days ?? []).filter(
    (d) => d.kind === 'Day' && typeof d.dayNumber === 'number'
  );

  const btnClass =
    'h-8 sm:h-7 px-2 inline-flex items-center justify-center gap-1 rounded-md text-[11px] font-medium whitespace-nowrap text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-40 cursor-pointer transition-colors';

  const iconBtnClass =
    'h-8 w-8 sm:h-7 sm:w-7 inline-flex items-center justify-center rounded-md text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-40 cursor-pointer transition-colors shrink-0';

  const sectionLabel =
    'text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-muted)]';

  const content = (
    <>
      <div
        ref={barRef}
        data-testid="journal-element-portal-toolbar"
        data-placement={barPos.placement}
        data-no-book-swipe="true"
        onPointerDown={(e) => e.stopPropagation()}
        style={{
          position: 'fixed',
          top: barPos.top,
          left: barPos.left,
          zIndex: 80,
          opacity: barPos.visible ? 1 : 0,
          pointerEvents: barPos.visible ? 'auto' : 'none',
        }}
        className="w-max max-w-[calc(100vw-24px)] overflow-x-auto whitespace-nowrap flex flex-nowrap items-center gap-0.5 px-1.5 py-1 rounded-lg border border-[var(--journal-toolbox-border)] bg-[var(--journal-microbar-bg)] shadow-[var(--elevation-popover)] backdrop-blur-md select-none"
      >
        {!isLocked && element.type === 'note' && (
          <>
            <button
              type="button"
              className={iconBtnClass}
              title={t('journal.toolbar.smallerText')}
              aria-label={t('journal.toolbar.smallerText')}
              onClick={() =>
                onUpdate((cur) =>
                  cur.type === 'note'
                    ? {
                        ...cur,
                        fontScale: Math.max(
                          MIN_FONT_SCALE,
                          Math.round((cur.fontScale - 0.1) * 100) / 100
                        ),
                      }
                    : cur
                )
              }
            >
              <Minus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <span className="text-[10px] font-numeric tabular-nums text-[var(--ink-muted)] px-0.5">
              {Math.round(element.fontScale * 100)}%
            </span>
            <button
              type="button"
              className={iconBtnClass}
              title={t('journal.toolbar.largerText')}
              aria-label={t('journal.toolbar.largerText')}
              onClick={() =>
                onUpdate((cur) =>
                  cur.type === 'note'
                    ? {
                        ...cur,
                        fontScale: Math.min(
                          MAX_FONT_SCALE,
                          Math.round((cur.fontScale + 0.1) * 100) / 100
                        ),
                      }
                    : cur
                )
              }
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <span className="w-px h-4 bg-[var(--border-subtle)] mx-0.5" />
          </>
        )}

        {!isLocked && (
          <>
            <button
              type="button"
              data-testid="journal-toolbar-style-toggle"
              aria-expanded={inspectorOpen}
              onClick={() => setInspectorOpen((v) => !v)}
              className={cn(
                btnClass,
                inspectorOpen && 'bg-[var(--route-primary-soft)] text-[var(--route-ink)]'
              )}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('journal.toolbar.style')}</span>
            </button>
            <span className="w-px h-4 bg-[var(--border-subtle)] mx-0.5" />
          </>
        )}

        {!isLocked && (
          <>
            <button
              type="button"
              className={iconBtnClass}
              title={t('journal.toolbar.rotateLeft')}
              aria-label={t('journal.toolbar.rotateLeft')}
              onClick={() =>
                onUpdate((cur) => ({
                  ...cur,
                  rotation: nudgeRotation(cur.rotation, -5),
                }))
              }
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              className={iconBtnClass}
              title={t('journal.toolbar.rotateRight')}
              aria-label={t('journal.toolbar.rotateRight')}
              onClick={() =>
                onUpdate((cur) => ({
                  ...cur,
                  rotation: nudgeRotation(cur.rotation, 5),
                }))
              }
            >
              <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </>
        )}

        {!isLocked && (
          <>
            <button
              type="button"
              className={iconBtnClass}
              title={t('journal.toolbar.bringForward')}
              aria-label={t('journal.toolbar.bringForward')}
              onClick={onBringForward}
            >
              <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              className={iconBtnClass}
              title={t('journal.toolbar.sendBackward')}
              aria-label={t('journal.toolbar.sendBackward')}
              onClick={onSendBackward}
            >
              <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </>
        )}

        {!isLocked && canDuplicate && (
          <button
            type="button"
            className={iconBtnClass}
            title={t('journal.toolbar.duplicate')}
            aria-label={t('journal.toolbar.duplicate')}
            onClick={onDuplicate}
          >
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}

        <button
          type="button"
          className={cn(
            iconBtnClass,
            isLocked && 'text-[var(--walk-ink)] bg-[var(--walk-accent-soft)]'
          )}
          title={isLocked ? t('journal.toolbar.unlock') : t('journal.toolbar.lock')}
          aria-label={isLocked ? t('journal.toolbar.unlock') : t('journal.toolbar.lock')}
          onClick={() =>
            onUpdate((cur) => ({
              ...cur,
              locked: cur.locked ? undefined : true,
            }))
          }
        >
          {isLocked ? (
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>

        {!isLocked && (
          <>
            <span className="w-px h-4 bg-[var(--border-subtle)] mx-0.5" />
            <button
              type="button"
              className="h-8 w-8 sm:h-7 sm:w-7 inline-flex items-center justify-center rounded-md text-[var(--danger)] hover:bg-[var(--danger-soft)] cursor-pointer transition-colors shrink-0"
              title={t('journal.toolbar.delete')}
              aria-label={t('journal.toolbar.delete')}
              onClick={onDelete}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </>
        )}
      </div>

      {inspectorOpen && !isLocked && (
        <div
          ref={popoverRef}
          data-testid="journal-element-portal-inspector"
          data-no-book-swipe="true"
          onPointerDown={(e) => e.stopPropagation()}
          style={{
            position: 'fixed',
            top: popPos.top,
            left: popPos.left,
            zIndex: 81,
          }}
          className="w-68 max-w-[calc(100vw-24px)] max-h-[65dvh] overflow-y-auto overscroll-contain rounded-xl border border-[var(--journal-toolbox-border)] bg-[var(--journal-microbar-bg)] p-3 shadow-[var(--elevation-popover)] backdrop-blur-md space-y-2.5 text-xs text-[var(--ink-primary)]"
        >
          {element.type === 'note' && (() => {
            const currentSpec = resolveNoteDesign(element.variant);
            const currentHeading =
              typeof element.showHeading === 'boolean'
                ? element.showHeading
                : currentSpec.defaultShowHeading;
            return (
              <>
                <div className="space-y-1.5">
                  <div className={sectionLabel}>{t('journal.toolbar.paperStyle')}</div>
                  <div className="grid grid-cols-2 gap-1">
                    {NOTE_DESIGNS.map((spec) => {
                      const active = currentSpec.id === spec.id;
                      return (
                        <button
                          key={spec.id}
                          type="button"
                          onClick={() =>
                            onUpdate((cur) =>
                              cur.type === 'note'
                                ? {
                                    ...cur,
                                    variant: spec.id,
                                    stickyColor:
                                      cur.stickyColor ?? spec.defaultTint,
                                  }
                                : cur
                            )
                          }
                          className={cn(
                            'px-2 py-1.5 rounded-md border text-[11px] font-medium cursor-pointer text-left truncate',
                            active
                              ? 'border-[var(--route-primary)] bg-[var(--route-primary-soft)] text-[var(--route-ink)]'
                              : 'border-[var(--border-subtle)] hover:bg-[var(--surface-hover)]'
                          )}
                        >
                          {t(spec.labelKey)}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <label className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--border-subtle)] cursor-pointer">
                  <span className="text-[11px] font-medium">
                    {t('journal.toolbar.showHeading')}
                  </span>
                  <input
                    type="checkbox"
                    data-testid="journal-note-heading-toggle"
                    checked={currentHeading}
                    onChange={(e) =>
                      onUpdate((cur) =>
                        cur.type === 'note'
                          ? { ...cur, showHeading: e.target.checked }
                          : cur
                      )
                    }
                  />
                </label>

                {currentSpec.usesPaperTint && (
                  <div className="space-y-1.5 pt-1 border-t border-[var(--border-subtle)]">
                    <div className={sectionLabel}>{t('journal.toolbar.stickyTint')}</div>
                    <div className="flex items-center gap-2 flex-wrap">
                      {NOTE_PAPER_TINTS.map((tint) => (
                        <button
                          key={tint.id}
                          type="button"
                          aria-label={t(tint.labelKey)}
                          onClick={() =>
                            onUpdate((cur) =>
                              cur.type === 'note'
                                ? { ...cur, stickyColor: tint.id }
                                : cur
                            )
                          }
                          className={cn(
                            'h-6 w-6 rounded-full border-2 cursor-pointer transition-transform',
                            (element.stickyColor ?? currentSpec.defaultTint) === tint.id
                              ? 'border-[var(--route-primary)] scale-110'
                              : 'border-black/15'
                          )}
                          style={{ backgroundColor: tint.bgHex }}
                        />
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-1.5 pt-1 border-t border-[var(--border-subtle)]">
                  <div className={sectionLabel}>{t('journal.toolbar.fontFamily')}</div>
                  <div className="grid grid-cols-3 gap-1">
                    {NOTE_FONT_FAMILIES.map((font) => (
                      <button
                        key={font.id}
                        type="button"
                        onClick={() =>
                          onUpdate((cur) =>
                            cur.type === 'note'
                              ? { ...cur, fontFamily: font.id }
                              : cur
                          )
                        }
                        className={cn(
                          'px-2 py-1 rounded-md border text-[11px] font-medium cursor-pointer',
                          (element.fontFamily ?? 'serif') === font.id
                            ? 'border-[var(--route-primary)] bg-[var(--route-primary-soft)] text-[var(--route-ink)]'
                            : 'border-[var(--border-subtle)] hover:bg-[var(--surface-hover)]'
                        )}
                      >
                        {t(font.labelKey)}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            );
          })()}

          {element.type === 'photo' && (
            <>
              <div className="space-y-1.5">
                <div className={sectionLabel}>{t('journal.toolbar.photoFrame')}</div>
                <div className="grid grid-cols-2 gap-1">
                  {PHOTO_FRAME_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onUpdate((cur) =>
                          cur.type === 'photo' ? { ...cur, frame: opt.id } : cur
                        )
                      }
                      className={cn(
                        'px-2 py-1.5 rounded-md border text-[11px] font-medium cursor-pointer',
                        element.frame === opt.id
                          ? 'border-[var(--route-primary)] bg-[var(--route-primary-soft)] text-[var(--route-ink)]'
                          : 'border-[var(--border-subtle)] hover:bg-[var(--surface-hover)]'
                      )}
                    >
                      {t(opt.labelKey)}
                    </button>
                  ))}
                </div>
              </div>
              <label className="flex items-center justify-between gap-2 pt-1 cursor-pointer">
                <span className="text-[11px] font-medium">
                  {t('journal.toolbar.showCaption')}
                </span>
                <input
                  type="checkbox"
                  checked={element.showCaption !== false}
                  onChange={(e) =>
                    onUpdate((cur) =>
                      cur.type === 'photo'
                        ? { ...cur, showCaption: e.target.checked }
                        : cur
                    )
                  }
                />
              </label>
            </>
          )}

          {element.type === 'map' && (
            <div className="space-y-1.5">
              <div className={sectionLabel}>{t('journal.toolbar.mapFrame')}</div>
              <div className="grid grid-cols-3 gap-1">
                {MAP_STYLE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onUpdate((cur) =>
                        cur.type === 'map' ? { ...cur, style: opt.id } : cur
                      )
                    }
                    className={cn(
                      'px-2 py-1.5 rounded-md border text-[11px] font-medium cursor-pointer',
                      (element.style ?? 'taped') === opt.id
                        ? 'border-[var(--route-primary)] bg-[var(--route-primary-soft)] text-[var(--route-ink)]'
                        : 'border-[var(--border-subtle)] hover:bg-[var(--surface-hover)]'
                    )}
                  >
                    {t(opt.labelKey)}
                  </button>
                ))}
              </div>
            </div>
          )}

          {element.type === 'stops' && (
            <div className="space-y-2.5">
              <div className="space-y-1.5">
                <div className={sectionLabel}>{t('journal.toolbar.layout')}</div>
                <div className="grid grid-cols-2 gap-1">
                  {STOPS_LAYOUT_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onUpdate((cur) =>
                          cur.type === 'stops' ? { ...cur, layout: opt.id } : cur
                        )
                      }
                      className={cn(
                        'px-2 py-1.5 rounded-md border text-[11px] font-medium cursor-pointer',
                        (element.layout ?? 'list') === opt.id
                          ? 'border-[var(--route-primary)] bg-[var(--route-primary-soft)] text-[var(--route-ink)]'
                          : 'border-[var(--border-subtle)] hover:bg-[var(--surface-hover)]'
                      )}
                    >
                      {t(opt.labelKey)}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="text-[11px] font-medium">
                  {t('journal.toolbar.connectingLine')}
                </span>
                <input
                  type="checkbox"
                  checked={element.showConnectingLines !== false}
                  onChange={(e) =>
                    onUpdate((cur) =>
                      cur.type === 'stops'
                        ? { ...cur, showConnectingLines: e.target.checked }
                        : cur
                    )
                  }
                />
              </label>

              {tripDays.length > 0 && (
                <div className="space-y-1.5 pt-1 border-t border-[var(--border-subtle)]">
                  <div className={sectionLabel}>{t('journal.toolbar.dayScope')}</div>
                  <div className="flex flex-wrap gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdate((cur) =>
                          cur.type === 'stops'
                            ? { ...cur, scope: 'all', dayId: null, dayNumber: null }
                            : cur
                        )
                      }
                      className={cn(
                        'px-2 py-1 rounded-md border text-[11px] cursor-pointer',
                        element.scope === 'all'
                          ? 'border-[var(--route-primary)] bg-[var(--route-primary-soft)] text-[var(--route-ink)]'
                          : 'border-[var(--border-subtle)]'
                      )}
                    >
                      {t('journal.toolbox.allDays')}
                    </button>
                    {tripDays.map((d) => (
                      <button
                        key={d.dayId}
                        type="button"
                        onClick={() =>
                          onUpdate((cur) =>
                            cur.type === 'stops'
                              ? {
                                  ...cur,
                                  scope: 'day',
                                  dayId: d.dayId,
                                  dayNumber: d.dayNumber ?? null,
                                }
                              : cur
                          )
                        }
                        className={cn(
                          'px-2 py-1 rounded-md border text-[11px] cursor-pointer',
                          element.scope === 'day' && element.dayId === d.dayId
                            ? 'border-[var(--route-primary)] bg-[var(--route-primary-soft)] text-[var(--route-ink)]'
                            : 'border-[var(--border-subtle)]'
                        )}
                      >
                        {t('journal.toolbox.dayShort', { day: d.dayNumber })}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {element.type === 'gallery' && (
            <div className="space-y-2.5">
              <div className="space-y-1.5">
                <div className={sectionLabel}>{t('journal.toolbar.layout')}</div>
                <div className="grid grid-cols-3 gap-1">
                  {GALLERY_LAYOUT_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onUpdate((cur) =>
                          cur.type === 'gallery' ? { ...cur, layout: opt.id } : cur
                        )
                      }
                      className={cn(
                        'px-2 py-1.5 rounded-md border text-[11px] font-medium cursor-pointer',
                        (element.layout ?? 'grid') === opt.id
                          ? 'border-[var(--route-primary)] bg-[var(--route-primary-soft)] text-[var(--route-ink)]'
                          : 'border-[var(--border-subtle)] hover:bg-[var(--surface-hover)]'
                      )}
                    >
                      {t(opt.labelKey)}
                    </button>
                  ))}
                </div>
              </div>

              {tripDays.length > 0 && (
                <div className="space-y-1.5 pt-1 border-t border-[var(--border-subtle)]">
                  <div className={sectionLabel}>{t('journal.toolbar.dayScope')}</div>
                  <div className="flex flex-wrap gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdate((cur) =>
                          cur.type === 'gallery'
                            ? { ...cur, scope: 'all', dayId: null, dayNumber: null }
                            : cur
                        )
                      }
                      className={cn(
                        'px-2 py-1 rounded-md border text-[11px] cursor-pointer',
                        element.scope === 'all'
                          ? 'border-[var(--route-primary)] bg-[var(--route-primary-soft)] text-[var(--route-ink)]'
                          : 'border-[var(--border-subtle)]'
                      )}
                    >
                      {t('journal.toolbox.allDays')}
                    </button>
                    {tripDays.map((d) => (
                      <button
                        key={d.dayId}
                        type="button"
                        onClick={() =>
                          onUpdate((cur) =>
                            cur.type === 'gallery'
                              ? {
                                  ...cur,
                                  scope: 'day',
                                  dayId: d.dayId,
                                  dayNumber: d.dayNumber ?? null,
                                }
                              : cur
                          )
                        }
                        className={cn(
                          'px-2 py-1 rounded-md border text-[11px] cursor-pointer',
                          element.scope === 'day' && element.dayId === d.dayId
                            ? 'border-[var(--route-primary)] bg-[var(--route-primary-soft)] text-[var(--route-ink)]'
                            : 'border-[var(--border-subtle)]'
                        )}
                      >
                        {t('journal.toolbox.dayShort', { day: d.dayNumber })}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {element.type === 'stamp' && (
            <div className="space-y-2.5">
              <div className="space-y-1.5">
                <div className={sectionLabel}>{t('journal.toolbar.stampDesign')}</div>
                <div className="grid grid-cols-2 gap-1">
                  {STAMP_DESIGNS.map((design) => (
                    <button
                      key={design.id}
                      type="button"
                      onClick={() =>
                        onUpdate((cur) =>
                          cur.type === 'stamp'
                            ? { ...cur, stampStyle: design.id }
                            : cur
                        )
                      }
                      className={cn(
                        'px-2 py-1.5 rounded-md border text-[11px] font-medium cursor-pointer text-left truncate',
                        (element.stampStyle ?? 'round') === design.id
                          ? 'border-[var(--route-primary)] bg-[var(--route-primary-soft)] text-[var(--route-ink)]'
                          : 'border-[var(--border-subtle)] hover:bg-[var(--surface-hover)]'
                      )}
                    >
                      {t(design.labelKey)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5 pt-1 border-t border-[var(--border-subtle)]">
                <div className={sectionLabel}>{t('journal.toolbar.inkColor')}</div>
                <div className="flex items-center gap-2">
                  {ARCHIVAL_INK_PALETTE.map((ink) => (
                    <button
                      key={ink.id}
                      type="button"
                      aria-label={t(ink.labelKey)}
                      onClick={() =>
                        onUpdate((cur) =>
                          cur.type === 'stamp' ? { ...cur, inkColor: ink.id } : cur
                        )
                      }
                      className={cn(
                        'h-6 w-6 rounded-full border-2 cursor-pointer transition-transform',
                        (element.inkColor ?? 'terracotta') === ink.id
                          ? 'border-[var(--route-primary)] scale-110'
                          : 'border-black/15'
                      )}
                      style={{ backgroundColor: ink.swatchHex }}
                    />
                  ))}
                </div>
              </div>

              {trip && trip.countries.length > 0 && (
                <div className="space-y-1.5 pt-1 border-t border-[var(--border-subtle)]">
                  <div className={sectionLabel}>{t('journal.toolbar.stampCountry')}</div>
                  <div className="flex flex-col gap-1">
                    {trip.countries.map((c) => {
                      const code = c.code.toUpperCase();
                      const isCurrent = element.countryCode?.toUpperCase() === code;
                      const usedElsewhere =
                        !isCurrent && Boolean(placedStampCountries?.has(code));
                      return (
                        <button
                          key={code}
                          type="button"
                          disabled={usedElsewhere}
                          onClick={() =>
                            onUpdate((cur) =>
                              cur.type === 'stamp'
                                ? { ...cur, countryCode: code }
                                : cur
                            )
                          }
                          className={cn(
                            'px-2 py-1 rounded-md border text-left text-[11px] flex items-center justify-between gap-2',
                            isCurrent
                              ? 'border-[var(--route-primary)] bg-[var(--route-primary-soft)] text-[var(--route-ink)]'
                              : usedElsewhere
                                ? 'border-[var(--border-subtle)] opacity-45 cursor-not-allowed'
                                : 'border-[var(--border-subtle)] hover:bg-[var(--surface-hover)] cursor-pointer'
                          )}
                        >
                          <span className="truncate">
                            {getCountryName(code, locale)} ({code})
                          </span>
                          {usedElsewhere && (
                            <span className="text-[10px] opacity-75">
                              {t('journal.toolbox.placed')}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {element.type === 'sticker' && (
            <div className="space-y-1.5">
              <div className={sectionLabel}>{t('journal.toolbar.inkColor')}</div>
              <div className="flex items-center gap-2">
                {STICKER_COLOR_VARIANT_IDS.map((cv: StickerColorVariant) => (
                  <button
                    key={cv}
                    type="button"
                    aria-label={t(STICKER_COLOR_VARIANTS[cv].labelKey)}
                    onClick={() =>
                      onUpdate((cur) =>
                        cur.type === 'sticker'
                          ? { ...cur, colorVariant: cv }
                          : cur
                      )
                    }
                    className={cn(
                      'h-6 w-6 rounded-full border-2 cursor-pointer transition-transform',
                      element.colorVariant === cv
                        ? 'border-[var(--route-primary)] scale-110'
                        : 'border-black/15'
                    )}
                    style={{
                      backgroundColor: STICKER_COLOR_VARIANTS[cv].cssColor,
                    }}
                  />
                ))}
              </div>
            </div>
          )}

          {element.type === 'stats' && (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-1">
                {STATS_STYLE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onUpdate((cur) =>
                        cur.type === 'stats' ? { ...cur, style: opt.id } : cur
                      )
                    }
                    className={cn(
                      'px-2 py-1.5 rounded-md border text-[11px] font-medium cursor-pointer',
                      (element.style ?? 'ledger') === opt.id
                        ? 'border-[var(--route-primary)] bg-[var(--route-primary-soft)] text-[var(--route-ink)]'
                        : 'border-[var(--border-subtle)] hover:bg-[var(--surface-hover)]'
                    )}
                  >
                    {t(opt.labelKey)}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-1">
                {(['km', 'mi'] as const).map((unit) => (
                  <button
                    key={unit}
                    type="button"
                    onClick={() =>
                      onUpdate((cur) =>
                        cur.type === 'stats'
                          ? { ...cur, distanceUnit: unit }
                          : cur
                      )
                    }
                    className={cn(
                      'px-2 py-1 rounded-md border text-[11px] font-medium uppercase cursor-pointer',
                      (element.distanceUnit ?? 'km') === unit
                        ? 'border-[var(--route-primary)] bg-[var(--route-primary-soft)] text-[var(--route-ink)]'
                        : 'border-[var(--border-subtle)] hover:bg-[var(--surface-hover)]'
                    )}
                  >
                    {unit}
                  </button>
                ))}
              </div>
            </div>
          )}

          {element.type === 'quote' && (
            <div className="grid grid-cols-3 gap-1">
              {QUOTE_STYLE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    onUpdate((cur) =>
                      cur.type === 'quote' ? { ...cur, style: opt.id } : cur
                    )
                  }
                  className={cn(
                    'px-2 py-1.5 rounded-md border text-[11px] font-medium cursor-pointer',
                    (element.style ?? 'serif') === opt.id
                      ? 'border-[var(--route-primary)] bg-[var(--route-primary-soft)] text-[var(--route-ink)]'
                      : 'border-[var(--border-subtle)] hover:bg-[var(--surface-hover)]'
                  )}
                >
                  {t(opt.labelKey)}
                </button>
              ))}
            </div>
          )}

          {element.type === 'ticket' && (
            <div className="space-y-1.5">
              <div className={sectionLabel}>{t('journal.toolbar.transportMode')}</div>
              <div className="grid grid-cols-3 gap-1">
                {TICKET_MODE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onUpdate((cur) =>
                        cur.type === 'ticket' ? { ...cur, mode: opt.id } : cur
                      )
                    }
                    className={cn(
                      'px-2 py-1 rounded-md border text-[11px] font-medium cursor-pointer',
                      (element.mode ?? 'train') === opt.id
                        ? 'border-[var(--route-primary)] bg-[var(--route-primary-soft)] text-[var(--route-ink)]'
                        : 'border-[var(--border-subtle)] hover:bg-[var(--surface-hover)]'
                    )}
                  >
                    {t(opt.labelKey)}
                  </button>
                ))}
              </div>
            </div>
          )}

          {element.type === 'weather' && (
            <div className="space-y-2.5">
              <div className="space-y-1">
                <div className={sectionLabel}>{t('journal.toolbar.weatherCondition')}</div>
                <div className="grid grid-cols-2 gap-1">
                  {WEATHER_CONDITION_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onUpdate((cur) =>
                          cur.type === 'weather'
                            ? { ...cur, condition: opt.id }
                            : cur
                        )
                      }
                      className={cn(
                        'px-2 py-1 rounded-md border text-[11px] font-medium cursor-pointer text-left truncate',
                        (element.condition ?? 'partly-cloudy') === opt.id
                          ? 'border-[var(--route-primary)] bg-[var(--route-primary-soft)] text-[var(--route-ink)]'
                          : 'border-[var(--border-subtle)] hover:bg-[var(--surface-hover)]'
                      )}
                    >
                      {t(opt.labelKey)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-1.5 items-end">
                <label className="space-y-0.5">
                  <span className="text-[10px] text-[var(--ink-muted)]">
                    {t('journal.toolbar.tempHigh')}
                  </span>
                  <input
                    type="number"
                    min={-50}
                    max={55}
                    value={Math.round(element.tempHighC ?? 18)}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (!Number.isFinite(val)) return;
                      onUpdate((cur) =>
                        cur.type === 'weather'
                          ? { ...cur, tempHighC: val }
                          : cur
                      );
                    }}
                    className="w-full h-7 rounded border border-[var(--border-input)] bg-[var(--surface)] px-1.5 text-xs font-numeric tabular-nums"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-[var(--ink-muted)]">
                    {t('journal.toolbar.tempLow')}
                  </span>
                  <input
                    type="number"
                    min={-50}
                    max={55}
                    value={Math.round(element.tempLowC ?? 10)}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (!Number.isFinite(val)) return;
                      onUpdate((cur) =>
                        cur.type === 'weather'
                          ? { ...cur, tempLowC: val }
                          : cur
                      );
                    }}
                    className="w-full h-7 rounded border border-[var(--border-input)] bg-[var(--surface)] px-1.5 text-xs font-numeric tabular-nums"
                  />
                </label>
                <div className="flex gap-1">
                  {(['C', 'F'] as const).map((u) => (
                    <button
                      key={u}
                      type="button"
                      onClick={() =>
                        onUpdate((cur) =>
                          cur.type === 'weather' ? { ...cur, unit: u } : cur
                        )
                      }
                      className={cn(
                        'flex-1 h-7 rounded border text-[11px] font-semibold cursor-pointer',
                        (element.unit ?? 'C') === u
                          ? 'border-[var(--route-primary)] bg-[var(--route-primary-soft)] text-[var(--route-ink)]'
                          : 'border-[var(--border-subtle)]'
                      )}
                    >
                      °{u}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {element.type === 'checklist' && (
            <div className="space-y-1.5">
              <div className={sectionLabel}>{t('journal.toolbar.stickyTint')}</div>
              <div className="flex items-center gap-2 flex-wrap">
                {NOTE_PAPER_TINTS.map((tint) => (
                  <button
                    key={tint.id}
                    type="button"
                    aria-label={t(tint.labelKey)}
                    onClick={() =>
                      onUpdate((cur) =>
                        cur.type === 'checklist'
                          ? { ...cur, tint: tint.id }
                          : cur
                      )
                    }
                    className={cn(
                      'h-6 w-6 rounded-full border-2 cursor-pointer transition-transform',
                      (element.tint ?? 'cream') === tint.id
                        ? 'border-[var(--route-primary)] scale-110'
                        : 'border-black/15'
                    )}
                    style={{ backgroundColor: tint.bgHex }}
                  />
                ))}
              </div>
            </div>
          )}

          {element.type === 'location-pin' && (
            <div className="space-y-2.5">
              <div className="space-y-1.5">
                <div className={sectionLabel}>{t('journal.toolbar.style')}</div>
                <div className="grid grid-cols-3 gap-1">
                  {LOCATION_PIN_STYLE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onUpdate((cur) =>
                          cur.type === 'location-pin'
                            ? { ...cur, style: opt.id }
                            : cur
                        )
                      }
                      className={cn(
                        'px-2 py-1.5 rounded-md border text-[11px] font-medium cursor-pointer',
                        (element.style ?? 'badge') === opt.id
                          ? 'border-[var(--route-primary)] bg-[var(--route-primary-soft)] text-[var(--route-ink)]'
                          : 'border-[var(--border-subtle)] hover:bg-[var(--surface-hover)]'
                      )}
                    >
                      {t(opt.labelKey)}
                    </button>
                  ))}
                </div>
              </div>

              {trip && trip.stops.length > 0 && (
                <div className="space-y-1 pt-1 border-t border-[var(--border-subtle)]">
                  <div className={sectionLabel}>{t('atlas.journal.stopsLabel')}</div>
                  <div className="flex flex-col gap-1 max-h-28 overflow-y-auto atlas-scroll">
                    {trip.stops.slice(0, 10).map((s, idx) => (
                      <button
                        key={s.stopId ?? idx}
                        type="button"
                        onClick={() =>
                          onUpdate((cur) =>
                            cur.type === 'location-pin'
                              ? {
                                  ...cur,
                                  stopId: s.stopId ?? null,
                                  label: s.title,
                                  coordinates:
                                    formatCoordinatesLabel(s.latitude, s.longitude) ||
                                    cur.coordinates,
                                  elevationLabel: s.countryCode?.toUpperCase() ?? '',
                                }
                              : cur
                          )
                        }
                        className="px-2 py-1 rounded-md border border-[var(--border-subtle)] hover:bg-[var(--surface-hover)] text-left text-[11px] truncate cursor-pointer"
                      >
                        {s.title}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {element.type === 'divider' && (
            <div className="space-y-2.5">
              <div className="space-y-1.5">
                <div className={sectionLabel}>{t('journal.toolbar.style')}</div>
                <div className="grid grid-cols-2 gap-1">
                  {DIVIDER_STYLE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onUpdate((cur) =>
                          cur.type === 'divider'
                            ? { ...cur, style: opt.id }
                            : cur
                        )
                      }
                      className={cn(
                        'px-2 py-1.5 rounded-md border text-[11px] font-medium cursor-pointer',
                        (element.style ?? 'ribbon') === opt.id
                          ? 'border-[var(--route-primary)] bg-[var(--route-primary-soft)] text-[var(--route-ink)]'
                          : 'border-[var(--border-subtle)] hover:bg-[var(--surface-hover)]'
                      )}
                    >
                      {t(opt.labelKey)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5 pt-1 border-t border-[var(--border-subtle)]">
                <div className={sectionLabel}>{t('journal.toolbar.inkColor')}</div>
                <div className="flex items-center gap-2">
                  {ARCHIVAL_INK_PALETTE.map((ink) => (
                    <button
                      key={ink.id}
                      type="button"
                      aria-label={t(ink.labelKey)}
                      onClick={() =>
                        onUpdate((cur) =>
                          cur.type === 'divider'
                            ? { ...cur, inkColor: ink.id }
                            : cur
                        )
                      }
                      className={cn(
                        'h-6 w-6 rounded-full border-2 cursor-pointer transition-transform',
                        (element.inkColor ?? 'terracotta') === ink.id
                          ? 'border-[var(--route-primary)] scale-110'
                          : 'border-black/15'
                      )}
                      style={{ backgroundColor: ink.swatchHex }}
                    />
                  ))}
                </div>
              </div>
            </div>
          )}

          {element.type === 'photo-strip' && (
            <div className="space-y-2.5">
              <div className="space-y-1.5">
                <div className={sectionLabel}>{t('journal.toolbar.style')}</div>
                <div className="grid grid-cols-3 gap-1">
                  {PHOTO_STRIP_STYLE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onUpdate((cur) =>
                          cur.type === 'photo-strip'
                            ? { ...cur, stripStyle: opt.id }
                            : cur
                        )
                      }
                      className={cn(
                        'px-2 py-1.5 rounded-md border text-[11px] font-medium cursor-pointer',
                        (element.stripStyle ?? 'classic') === opt.id
                          ? 'border-[var(--route-primary)] bg-[var(--route-primary-soft)] text-[var(--route-ink)]'
                          : 'border-[var(--border-subtle)] hover:bg-[var(--surface-hover)]'
                      )}
                    >
                      {t(opt.labelKey)}
                    </button>
                  ))}
                </div>
              </div>

              {trip && trip.images.length > 0 && (
                <div className="space-y-1.5 pt-1 border-t border-[var(--border-subtle)]">
                  <div className={sectionLabel}>
                    {t('journal.elements.photo')} ({element.attachmentIds.length}/3)
                  </div>
                  <div className="grid grid-cols-4 gap-1 max-h-24 overflow-y-auto atlas-scroll">
                    {trip.images.slice(0, 12).map((img) => {
                      const active = element.attachmentIds.includes(img.id);
                      return (
                        <button
                          key={img.id}
                          type="button"
                          onClick={() =>
                            onUpdate((cur) => {
                              if (cur.type !== 'photo-strip') return cur;
                              const exists = cur.attachmentIds.includes(img.id);
                              const nextIds = exists
                                ? cur.attachmentIds.filter((id) => id !== img.id)
                                : [...cur.attachmentIds, img.id].slice(0, 3);
                              return { ...cur, attachmentIds: nextIds };
                            })
                          }
                          className={cn(
                            'aspect-square rounded overflow-hidden border-2 cursor-pointer',
                            active
                              ? 'border-[var(--route-primary)]'
                              : 'border-transparent opacity-75 hover:opacity-100'
                          )}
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
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </>
  );

  return createPortal(content, document.body);
}
