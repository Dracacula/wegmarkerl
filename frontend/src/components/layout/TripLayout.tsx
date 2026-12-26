import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Columns2,
  FileText,
  List,
  Luggage,
  Map as MapIcon,
  Ticket,
} from 'lucide-react';
import type { DayKind, TripDayDto } from '@/lib/types';
import { formatShortTime } from '@/lib/categories';
import { CloseOnEscape } from '@/lib/CloseOnEscape';
import { useBoxHeight } from '@/lib/useBoxHeight';
import { useBreakpoint } from '@/lib/useBreakpoint';
import { SegmentedControl, type SegmentedOption } from '@/components/ui';
import { AppHeader, BottomNav, type BottomNavItem } from '@/components/layout/Shell';
import type { TripMapProps } from '@/components/map/TripMap';
import { DayRail } from '@/components/timeline/DayRail';

export type TripView = 'itinerary' | 'map' | 'tickets' | 'notes' | 'packing';
export type ItineraryLayoutMode = 'list' | 'split' | 'map';
type ContentTab = 'itinerary' | 'tickets' | 'notes' | 'packing';
type SheetSnap = 'peek' | 'half' | 'full';

const SNAP_ORDER: SheetSnap[] = ['peek', 'half', 'full'];
const PEEK_HEIGHT_PX = 96;
const DEFAULT_STAGE_HEIGHT_PX = 600;
const HALF_SNAP_STAGE_RATIO = 0.52;
const FULL_SNAP_STAGE_RATIO = 0.92;
const MAX_DRAG_STAGE_RATIO = 0.94;
const MIN_HALF_SNAP_PX = 180;
const MIN_FULL_SNAP_PX = 260;
const MIN_DRAG_HEIGHT_PX = 72;
const DRAG_MOVED_THRESHOLD_PX = 4;
const SWIPE_BIAS_THRESHOLD_PX = 24;
const SWIPE_BIAS_PX = 40;
const SLIDE = 'transition-transform duration-200 ease-[var(--ease-out)] motion-reduce:transition-none';

/** What the layout decides about the map in it. */
export type MapSlot = Pick<TripMapProps, 'showSearch' | 'fullscreen' | 'covered'>;

export interface TripLayoutProps {
  readOnly?: boolean;
  hideTickets?: boolean;
  view: TripView;
  onViewChange: (view: TripView) => void;
  layoutMode: ItineraryLayoutMode;
  onLayoutModeChange: (mode: ItineraryLayoutMode) => void;
  days: TripDayDto[];
  activeDay?: TripDayDto;
  activeDayId: string | null;
  onSelectDay: (dayId: string) => void;
  onAddDay?: (payload: { kind: DayKind; title: string; date?: string | null }) => Promise<void>;
  onRequestDeleteDay?: (day: TripDayDto) => void;
  addDayOpen?: boolean;
  onAddDayOpenChange?: (open: boolean) => void;
  banner?: React.ReactNode;
  headerLeading: React.ReactNode;
  headerTrailing: React.ReactNode;
  renderTimeline: (layoutToggle: React.ReactNode | null) => React.ReactNode;
  renderMap: (slot: MapSlot) => React.ReactNode;
  renderTickets: () => React.ReactNode;
  renderNotes: () => React.ReactNode;
  renderPacking?: () => React.ReactNode;
}

export function TripLayout({
  readOnly = false,
  hideTickets = false,
  view,
  onViewChange,
  layoutMode,
  onLayoutModeChange,
  days,
  activeDay,
  activeDayId,
  onSelectDay,
  onAddDay,
  onRequestDeleteDay,
  addDayOpen,
  onAddDayOpenChange,
  banner,
  headerLeading,
  headerTrailing,
  renderTimeline,
  renderMap,
  renderTickets,
  renderNotes,
  renderPacking,
}: TripLayoutProps) {
  const { t } = useTranslation();
  const breakpoint = useBreakpoint();

  const stageRef = useRef<HTMLDivElement>(null);
  const [stageHeight, setStageHeight] = useState(DEFAULT_STAGE_HEIGHT_PX);
  const [sheetSnap, setSheetSnap] = useState<SheetSnap>('peek');
  const [dragHeightPx, setDragHeightPx] = useState<number | null>(null);
  const dragStartRef = useRef<{ y: number; startPx: number; moved: boolean } | null>(null);

  // On the phone the map fills the whole screen and the bars, the days and the card lie on it, so that fullscreen only moves them.
  const onPhoneMap = breakpoint === 'phone' && view === 'map';
  const [mapFullscreen, setMapFullscreen] = useState(false);
  const fullscreen = onPhoneMap && mapFullscreen;
  const topBar = useBoxHeight(breakpoint === 'phone');
  const dayStrip = useBoxHeight(breakpoint === 'phone' && (view === 'map' || view === 'itinerary'));
  const bottomBar = useBoxHeight(breakpoint === 'phone');
  const cardFoot = useBoxHeight(fullscreen);
  const aboveMap = (fullscreen ? 0 : topBar.height) + dayStrip.height;
  const belowCard = fullscreen ? 0 : bottomBar.height;

  useEffect(() => {
    if (breakpoint !== 'phone' || view !== 'map') return;
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      if (el.clientHeight > 0) setStageHeight(el.clientHeight);
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [breakpoint, view]);

  useEffect(() => {
    if (breakpoint !== 'phone' || view !== 'map') {
      setSheetSnap('peek');
      setDragHeightPx(null);
      setMapFullscreen(false);
    }
  }, [breakpoint, view]);

  const peekPx = PEEK_HEIGHT_PX;
  const openHeight = stageHeight - aboveMap - belowCard - cardFoot.height;
  const halfPx = Math.max(MIN_HALF_SNAP_PX, Math.round(openHeight * HALF_SNAP_STAGE_RATIO));
  const fullPx = Math.max(MIN_FULL_SNAP_PX, Math.round(openHeight * FULL_SNAP_STAGE_RATIO));

  const snapPxMap: Record<SheetSnap, number> = {
    peek: peekPx,
    half: halfPx,
    full: fullPx,
  };

  const sheetHeightPx = dragHeightPx ?? snapPxMap[sheetSnap];
  const isDraggingSheet = dragHeightPx !== null;
  const snapIndex = SNAP_ORDER.indexOf(sheetSnap);

  const handleSheetPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const startPx = snapPxMap[sheetSnap];
    dragStartRef.current = { y: e.clientY, startPx, moved: false };
    setDragHeightPx(startPx);
  };

  const handleSheetPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    if (!start) return;
    const deltaY = start.y - e.clientY;
    if (Math.abs(deltaY) > DRAG_MOVED_THRESHOLD_PX) start.moved = true;
    const minPx = Math.min(MIN_DRAG_HEIGHT_PX, peekPx);
    const maxPx = Math.max(fullPx, Math.round(openHeight * MAX_DRAG_STAGE_RATIO));
    const nextPx = Math.max(minPx, Math.min(maxPx, start.startPx + deltaY));
    setDragHeightPx(nextPx);
  };

  const handleSheetPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    if (!start) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const finalPx = dragHeightPx ?? start.startPx;
    dragStartRef.current = null;
    setDragHeightPx(null);

    if (!start.moved) {
      const nextIdx = (SNAP_ORDER.indexOf(sheetSnap) + 1) % SNAP_ORDER.length;
      setSheetSnap(SNAP_ORDER[nextIdx]);
      return;
    }

    const deltaPx = finalPx - start.startPx;
    const biased = finalPx + (Math.abs(deltaPx) > SWIPE_BIAS_THRESHOLD_PX ? Math.sign(deltaPx) * SWIPE_BIAS_PX : 0);
    const closest = SNAP_ORDER.reduce((best, candidate) =>
      Math.abs(snapPxMap[candidate] - biased) < Math.abs(snapPxMap[best] - biased)
        ? candidate
        : best
    );
    setSheetSnap(closest);
  };

  const handleSheetKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSheetSnap((prev) => SNAP_ORDER[Math.min(SNAP_ORDER.length - 1, SNAP_ORDER.indexOf(prev) + 1)]);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSheetSnap((prev) => SNAP_ORDER[Math.max(0, SNAP_ORDER.indexOf(prev) - 1)]);
    } else if (e.key === 'Home') {
      e.preventDefault();
      setSheetSnap('peek');
    } else if (e.key === 'End') {
      e.preventDefault();
      setSheetSnap('full');
    }
  };

  const activeContentTab: ContentTab =
    view === 'tickets' && !hideTickets
      ? 'tickets'
      : view === 'notes'
      ? 'notes'
      : view === 'packing' && renderPacking
      ? 'packing'
      : 'itinerary';

  const effectiveLayoutMode: ItineraryLayoutMode =
    view === 'map' ? 'map' : layoutMode;

  const handleContentTabChange = (nextTab: ContentTab) => {
    if (nextTab === 'itinerary') {
      onViewChange(layoutMode === 'map' ? 'map' : 'itinerary');
    } else {
      onViewChange(nextTab);
    }
  };

  const handleLayoutToggleChange = (nextMode: ItineraryLayoutMode) => {
    onLayoutModeChange(nextMode);
    if (nextMode === 'map') {
      onViewChange('map');
    } else {
      onViewChange('itinerary');
    }
  };

  const contentTabOptions: SegmentedOption<ContentTab>[] = [
    {
      value: 'itinerary',
      label: (
        <>
          <List className="h-3.5 w-3.5 shrink-0" />
          <span>{t('timeline.plan')}</span>
        </>
      ),
    },
    ...(!hideTickets
      ? [
          {
            value: 'tickets' as const,
            label: (
              <>
                <Ticket className="h-3.5 w-3.5 shrink-0" />
                <span>{t('timeline.tickets')}</span>
              </>
            ),
          },
        ]
      : []),
    {
      value: 'notes',
      label: (
        <>
          <FileText className="h-3.5 w-3.5 shrink-0" />
          <span>{t('timeline.notes')}</span>
        </>
      ),
    },
    ...(renderPacking
      ? [
          {
            value: 'packing' as const,
            label: (
              <>
                <Luggage className="h-3.5 w-3.5 shrink-0" />
                <span>{t('timeline.packing')}</span>
              </>
            ),
          },
        ]
      : []),
  ];

  const layoutToggle = (
    <SegmentedControl<ItineraryLayoutMode>
      value={effectiveLayoutMode}
      onValueChange={handleLayoutToggleChange}
      ariaLabel={t('timeline.workspaceViewLabel')}
      compact
      options={[
        {
          value: 'list',
          label: <List className="h-3.5 w-3.5" />,
          ariaLabel: t('timeline.layoutList'),
          title: t('timeline.layoutList'),
        },
        {
          value: 'split',
          label: <Columns2 className="h-3.5 w-3.5" />,
          ariaLabel: t('timeline.layoutSplit'),
          title: t('timeline.layoutSplit'),
        },
        {
          value: 'map',
          label: <MapIcon className="h-3.5 w-3.5" />,
          ariaLabel: t('timeline.layoutMap'),
          title: t('timeline.layoutMap'),
        },
      ]}
    />
  );

  const mapModeHeader = (
    <div className="px-4 py-2 border-b border-[var(--border-subtle)] bg-[var(--surface)] flex items-center justify-between gap-2 shrink-0">
      <div className="flex items-baseline gap-2 min-w-0">
        {activeDay && (
          <>
            <h2 className="text-sm font-semibold text-[var(--ink-primary)] truncate">
              {activeDay.title}
            </h2>
            <span className="text-xs text-[var(--ink-muted)] font-numeric shrink-0">
              {t('trips.stopsCount', { count: activeDay.stops.length })}
            </span>
          </>
        )}
      </div>
      <div className="shrink-0">{layoutToggle}</div>
    </div>
  );

  if (breakpoint === 'phone') {
    const phoneActiveTab: TripView =
      (view === 'tickets' && hideTickets) || (view === 'packing' && !renderPacking)
        ? 'itinerary'
        : view;

    const navItems: BottomNavItem<TripView>[] = [
      { id: 'itinerary', label: t('timeline.plan'), icon: <List className="h-4 w-4" /> },
      { id: 'map', label: t('timeline.map'), icon: <MapIcon className="h-4 w-4" /> },
      ...(!hideTickets
        ? [{ id: 'tickets' as const, label: t('timeline.tickets'), icon: <Ticket className="h-4 w-4" /> }]
        : []),
      { id: 'notes', label: t('timeline.notes'), icon: <FileText className="h-4 w-4" /> },
      ...(renderPacking
        ? [{ id: 'packing' as const, label: t('timeline.packing'), icon: <Luggage className="h-4 w-4" /> }]
        : []),
    ];

    const firstStop = activeDay?.stops[0];
    const showPeekSummary = sheetSnap === 'peek' && !isDraggingSheet;

    return (
      <div className="h-[100dvh] flex flex-col min-w-0 bg-[var(--canvas)] overflow-hidden">
        {fullscreen && <CloseOnEscape onClose={() => setMapFullscreen(false)} />}
        <div
          ref={topBar.ref}
          inert={fullscreen}
          className={`relative z-30 shrink-0 ${SLIDE} ${fullscreen ? '-translate-y-full' : ''}`}
        >
          {banner}
          <AppHeader leading={headerLeading} trailing={headerTrailing} />
        </div>

        {(phoneActiveTab === 'itinerary' || phoneActiveTab === 'map') && (
          <div
            ref={dayStrip.ref}
            style={fullscreen ? { translate: `0 -${topBar.height}px`, paddingTop: 'var(--safe-top)' } : undefined}
            className={`relative z-20 shrink-0 ${SLIDE}`}
          >
            <DayRail
              days={days}
              activeDayId={activeDayId}
              onSelectDay={onSelectDay}
              readOnly={readOnly}
              variant="strip"
              floating={fullscreen}
              onAddDay={onAddDay}
              addDialogOpen={addDayOpen}
              onAddDialogOpenChange={onAddDayOpenChange}
            />
          </div>
        )}

        <main
          ref={stageRef}
          style={
            onPhoneMap
              ? { marginTop: -(topBar.height + dayStrip.height), marginBottom: -bottomBar.height }
              : undefined
          }
          className="flex-1 min-h-0 min-w-0 overflow-hidden relative"
        >
          {phoneActiveTab === 'itinerary' && (
            <div className="h-full min-h-0 min-w-0">{renderTimeline(null)}</div>
          )}

          {phoneActiveTab === 'map' && (
            <div className="relative h-full w-full min-h-0 min-w-0">
              <div className="absolute inset-0">
                {renderMap({
                  showSearch: true,
                  fullscreen: { active: fullscreen, onToggle: () => setMapFullscreen((on) => !on) },
                  covered: { top: aboveMap, bottom: Math.min(sheetHeightPx, halfPx) + belowCard + cardFoot.height },
                })}
              </div>

              <div
                style={{ height: `${sheetHeightPx + cardFoot.height}px`, translate: `0 -${belowCard}px` }}
                className={`absolute inset-x-0 bottom-0 z-20 bg-[var(--canvas)] rounded-t-[var(--radius-drawer)] shadow-[var(--elevation-drawer)] border-t border-[var(--border-subtle)] flex flex-col overscroll-contain overflow-hidden ${
                  isDraggingSheet
                    ? 'transition-none select-none'
                    : 'transition-[height,translate] duration-200 ease-[var(--ease-out)] motion-reduce:transition-none'
                }`}
              >
                <div
                  role="slider"
                  tabIndex={0}
                  aria-label={t('timeline.dragSheet')}
                  aria-valuemin={0}
                  aria-valuemax={SNAP_ORDER.length - 1}
                  aria-valuenow={snapIndex}
                  aria-valuetext={sheetSnap}
                  onPointerDown={handleSheetPointerDown}
                  onPointerMove={handleSheetPointerMove}
                  onPointerUp={handleSheetPointerUp}
                  onPointerCancel={handleSheetPointerUp}
                  onKeyDown={handleSheetKeyDown}
                  style={{ touchAction: 'none' }}
                  className="py-2.5 flex items-center justify-center shrink-0 cursor-ns-resize select-none bg-[var(--surface)]"
                >
                  <span className="h-1.5 w-11 rounded-full bg-[var(--border-strong)]" />
                </div>

                {showPeekSummary ? (
                  <button
                    type="button"
                    onClick={() => setSheetSnap('half')}
                    className="flex-1 min-h-0 px-4 pb-2 bg-[var(--surface)] text-start flex flex-col justify-center gap-0.5 cursor-pointer"
                  >
                    <div className="flex items-baseline justify-between gap-2 min-w-0">
                      <span className="text-sm font-semibold text-[var(--ink-primary)] truncate">
                        {activeDay?.title ?? t('days.day')}
                      </span>
                      <span className="text-xs text-[var(--ink-muted)] font-numeric shrink-0">
                        {t('trips.stopsCount', { count: activeDay?.stops.length ?? 0 })}
                      </span>
                    </div>
                    <div className="text-xs text-[var(--ink-muted)] truncate flex items-center gap-1.5">
                      {firstStop ? (
                        <>
                          {firstStop.startTime && (
                            <span className="font-numeric font-semibold text-[var(--ink-secondary)] shrink-0">
                              {formatShortTime(firstStop.startTime)}
                            </span>
                          )}
                          <span className="truncate">{firstStop.title}</span>
                        </>
                      ) : (
                        <span>{t('days.emptyDay')}</span>
                      )}
                    </div>
                  </button>
                ) : (
                  <div className="flex-1 min-h-0">{renderTimeline(null)}</div>
                )}
                {fullscreen && <div ref={cardFoot.ref} aria-hidden="true" className="shrink-0 h-[var(--safe-bottom)] bg-[var(--surface)]" />}
              </div>
            </div>
          )}

          {phoneActiveTab === 'tickets' && !hideTickets && (
            <div className="h-full min-h-0 min-w-0">{renderTickets()}</div>
          )}

          {phoneActiveTab === 'notes' && (
            <div className="h-full min-h-0 min-w-0">{renderNotes()}</div>
          )}

          {phoneActiveTab === 'packing' && renderPacking && (
            <div className="h-full min-h-0 min-w-0">{renderPacking()}</div>
          )}
        </main>

        <div
          ref={bottomBar.ref}
          inert={fullscreen}
          className={`relative z-30 shrink-0 ${SLIDE} ${fullscreen ? 'translate-y-full' : ''}`}
        >
          <BottomNav
            items={navItems}
            activeId={phoneActiveTab}
            onSelect={onViewChange}
          />
        </div>
      </div>
    );
  }

  const headerCenter = (
    <SegmentedControl<ContentTab>
      value={activeContentTab}
      onValueChange={handleContentTabChange}
      ariaLabel={readOnly ? t('timeline.sharedViewLabel') : t('timeline.workspaceViewLabel')}
      options={contentTabOptions}
    />
  );

  if (breakpoint === 'tablet') {
    return (
      <div className="h-[100dvh] flex flex-col min-w-0 bg-[var(--canvas)] overflow-hidden">
        {banner}
        <AppHeader
          leading={headerLeading}
          center={headerCenter}
          trailing={headerTrailing}
        />

        <DayRail
          days={days}
          activeDayId={activeDayId}
          onSelectDay={onSelectDay}
          readOnly={readOnly}
          variant="strip"
          onAddDay={onAddDay}
          addDialogOpen={addDayOpen}
          onAddDialogOpenChange={onAddDayOpenChange}
        />

        <main className="flex-1 min-h-0 min-w-0 overflow-hidden flex flex-col">
          {activeContentTab === 'itinerary' && effectiveLayoutMode === 'list' && (
            <div className="flex-1 min-h-0 min-w-0 bg-[var(--canvas)] flex justify-center">
              <div className="w-full max-w-3xl h-full min-h-0 border-x border-[var(--border-subtle)]">
                {renderTimeline(layoutToggle)}
              </div>
            </div>
          )}

          {activeContentTab === 'itinerary' && effectiveLayoutMode === 'split' && (
            <div className="grid grid-cols-[minmax(340px,44%)_minmax(0,1fr)] flex-1 min-h-0 min-w-0">
              <div className="border-e border-[var(--border-subtle)] min-h-0 min-w-0">
                {renderTimeline(layoutToggle)}
              </div>
              <div className="min-h-0 min-w-0">{renderMap({ showSearch: false })}</div>
            </div>
          )}

          {activeContentTab === 'itinerary' && effectiveLayoutMode === 'map' && (
            <div className="flex-1 min-h-0 min-w-0 flex flex-col">
              {mapModeHeader}
              <div className="flex-1 min-h-0 min-w-0">{renderMap({ showSearch: true })}</div>
            </div>
          )}

          {activeContentTab === 'tickets' && !hideTickets && (
            <div className="flex-1 min-h-0 min-w-0 bg-[var(--canvas)] flex justify-center">
              <div className="w-full max-w-3xl h-full min-h-0 border-x border-[var(--border-subtle)]">
                {renderTickets()}
              </div>
            </div>
          )}

          {activeContentTab === 'notes' && (
            <div className="flex-1 min-h-0 min-w-0 bg-[var(--canvas)] flex justify-center">
              <div className="w-full max-w-3xl h-full min-h-0 border-x border-[var(--border-subtle)]">
                {renderNotes()}
              </div>
            </div>
          )}

          {activeContentTab === 'packing' && renderPacking && (
            <div className="flex-1 min-h-0 min-w-0 bg-[var(--canvas)]">
              {renderPacking()}
            </div>
          )}
        </main>
      </div>
    );
  }

  const isSplit = activeContentTab === 'itinerary' && effectiveLayoutMode === 'split';

  return (
    <div className="h-[100dvh] flex flex-col min-w-0 bg-[var(--canvas)] overflow-hidden">
      {banner}
      <AppHeader
        leading={headerLeading}
        center={headerCenter}
        trailing={headerTrailing}
      />

      <main
        className={`grid flex-1 min-h-0 min-w-0 ${
          isSplit
            ? 'grid-cols-[232px_440px_minmax(0,1fr)]'
            : 'grid-cols-[232px_minmax(0,1fr)]'
        }`}
      >
        <DayRail
          days={days}
          activeDayId={activeDayId}
          onSelectDay={onSelectDay}
          readOnly={readOnly}
          variant="rail"
          onAddDay={onAddDay}
          onRequestDeleteDay={onRequestDeleteDay}
          addDialogOpen={addDayOpen}
          onAddDialogOpenChange={onAddDayOpenChange}
        />

        {activeContentTab === 'itinerary' && effectiveLayoutMode === 'list' && (
          <div className="min-h-0 min-w-0 bg-[var(--canvas)] flex justify-center">
            <div className="w-full max-w-3xl h-full min-h-0 border-x border-[var(--border-subtle)]">
              {renderTimeline(layoutToggle)}
            </div>
          </div>
        )}

        {activeContentTab === 'itinerary' && effectiveLayoutMode === 'split' && (
          <>
            <div className="border-e border-[var(--border-subtle)] min-h-0 min-w-0">
              {renderTimeline(layoutToggle)}
            </div>
            <div className="min-h-0 min-w-0">{renderMap({ showSearch: false })}</div>
          </>
        )}

        {activeContentTab === 'itinerary' && effectiveLayoutMode === 'map' && (
          <div className="min-h-0 min-w-0 flex flex-col">
            {mapModeHeader}
            <div className="flex-1 min-h-0 min-w-0">{renderMap({ showSearch: true })}</div>
          </div>
        )}

        {activeContentTab === 'tickets' && !hideTickets && (
          <div className="min-h-0 min-w-0 bg-[var(--canvas)] flex justify-center">
            <div className="w-full max-w-3xl h-full min-h-0 border-x border-[var(--border-subtle)]">
              {renderTickets()}
            </div>
          </div>
        )}

        {activeContentTab === 'notes' && (
          <div className="min-h-0 min-w-0 bg-[var(--canvas)] flex justify-center">
            <div className="w-full max-w-3xl h-full min-h-0 border-x border-[var(--border-subtle)]">
              {renderNotes()}
            </div>
          </div>
        )}

        {activeContentTab === 'packing' && renderPacking && (
          <div className="min-h-0 min-w-0 bg-[var(--canvas)]">
            {renderPacking()}
          </div>
        )}
      </main>
    </div>
  );
}
