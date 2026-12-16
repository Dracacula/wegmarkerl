import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Compass, MapPin } from 'lucide-react';
import { api } from '@/lib/api';
import { computeDayCarryOver } from '@/lib/schedule';
import { formatDateRange, formatLocalDate, getAppLocale } from '@/i18n';
import { useBreakpoint } from '@/lib/useBreakpoint';
import { useSharedDayWeather, useTemperatureUnit } from '@/lib/weather';
import { AppHeader, BrandMark } from '@/components/layout/Shell';
import {
  Badge,
  EmptyState,
  FullPageState,
  SegmentedControl,
  Skeleton,
  buttonClass,
} from '@/components/ui';
import { SettingsMenu } from '@/components/layout/SettingsMenu';
import { useTheme } from '@/theme/ThemeProvider';
import { ReadOnlyJournalBook } from '@/components/atlas/Journal';
import { loadCountriesData } from '@/components/atlas/countriesData';
import {
  TripLayout,
  type ItineraryLayoutMode,
  type TripView,
} from '@/components/layout/TripLayout';
import { StopCard } from '@/components/timeline/StopCard';
import { DayHeader } from '@/components/timeline/DayHeader';
import { DayCarryOverStrip } from '@/components/timeline/DayCarryOverStrip';
import { RouteConnector } from '@/components/timeline/RouteConnector';
import { TripMap, type MapCameraState, type MapFocusTarget } from '@/components/map/TripMap';
import { StopDetailDrawer } from '@/components/stops/StopDetailDrawer';
import { TicketsPanel } from '@/components/tickets/TicketsPanel';
import { NotesPanel } from '@/components/notes/NotesPanel';
import { DayWeatherStrip, DayWeatherToggle } from '@/components/weather/WeatherWidgets';

function parseSharedViewParam(raw: string | null, includeTickets: boolean): TripView {
  if (raw === 'map' || raw === 'notes' || raw === 'itinerary') return raw;
  if (raw === 'tickets' && includeTickets) return 'tickets';
  return 'itinerary';
}

export function SharedTripViewer() {
  const { token } = useParams<{ token: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { t } = useTranslation();
  const breakpoint = useBreakpoint();
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';

  const [activeDayId, setActiveDayId] = useState<string | null>(null);
  const [weatherExpanded, setWeatherExpanded] = useState(false);
  const [selectedStopId, setSelectedStopId] = useState<string | null>(null);
  const [highlightedLegId, setHighlightedLegId] = useState<string | null>(null);
  const [mapFocusTarget, setMapFocusTarget] = useState<MapFocusTarget | null>(null);
  const mapFocusNonceRef = useRef(0);
  const focusStopOnMap = useCallback((stopId: string) => {
    setMapFocusTarget({ kind: 'stop', stopId, nonce: ++mapFocusNonceRef.current });
  }, []);
  const focusLegOnMap = useCallback((legId: string) => {
    setMapFocusTarget({ kind: 'leg', legId, nonce: ++mapFocusNonceRef.current });
  }, []);
  const [layoutMode, setLayoutMode] = useState<ItineraryLayoutMode>(() =>
    breakpoint === 'desktop' ? 'split' : 'list'
  );
  const userChoseLayoutRef = useRef(false);
  const mapCameraRef = useRef<MapCameraState | null>(null);
  const pendingCarryOverFocusStopIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (userChoseLayoutRef.current) return;
    if (breakpoint === 'desktop') setLayoutMode('split');
    else if (breakpoint === 'tablet') setLayoutMode('list');
  }, [breakpoint]);

  const configQuery = useQuery({
    queryKey: ['public-config'],
    queryFn: () => api.config.get(),
    staleTime: 5 * 60_000,
  });

  const shareQuery = useQuery({
    queryKey: ['shared-trip', token],
    enabled: Boolean(token),
    queryFn: () => api.shares.getPublic(token!),
  });

  const trip = shareQuery.data;

  const hasSharedJournal = Boolean(trip?.journal);
  const isJournalOnly = Boolean(trip && trip.scopeType === 'Journal' && trip.journal);
  const activeSection: 'itinerary' | 'journal' = isJournalOnly
    ? 'journal'
    : hasSharedJournal && searchParams.get('section') === 'journal'
      ? 'journal'
      : 'itinerary';

  const countriesQuery = useQuery({
    queryKey: ['atlas', 'countries'],
    queryFn: loadCountriesData,
    enabled: hasSharedJournal && activeSection === 'journal',
    staleTime: Infinity,
  });

  useEffect(() => {
    if (!trip || trip.days.length === 0) return;
    if (!activeDayId || !trip.days.some((d) => d.id === activeDayId)) {
      setActiveDayId(trip.days[0].id);
    }
  }, [trip, activeDayId]);

  useEffect(() => {
    setWeatherExpanded(false);
    if (pendingCarryOverFocusStopIdRef.current) {
      const targetStopId = pendingCarryOverFocusStopIdRef.current;
      pendingCarryOverFocusStopIdRef.current = null;
      focusStopOnMap(targetStopId);
    } else {
      setMapFocusTarget(null);
    }
  }, [activeDayId, focusStopOnMap]);

  const activeDay = useMemo(
    () => trip?.days.find((d) => d.id === activeDayId) ?? trip?.days[0],
    [trip, activeDayId]
  );

  const orderedDays = useMemo(
    () => [...(trip?.days ?? [])].sort((a, b) => a.sortOrder - b.sortOrder),
    [trip?.days]
  );

  const prevDayCarryOver = useMemo(() => {
    if (!activeDay) return null;
    const idx = orderedDays.findIndex((d) => d.id === activeDay.id);
    if (idx <= 0) return null;
    return computeDayCarryOver(orderedDays[idx - 1]);
  }, [orderedDays, activeDay]);

  const weatherEnabled = configQuery.data?.weatherEnabled ?? false;
  const distanceUnit = configQuery.data?.defaultUnits ?? 'km';
  const [tempUnit] = useTemperatureUnit(
    configQuery.data?.defaultTemperatureUnit ?? 'c'
  );
  const dayWeatherQuery = useSharedDayWeather(token, activeDay, weatherEnabled);
  const dayWeather = dayWeatherQuery.data?.available
    ? dayWeatherQuery.data
    : undefined;

  const categoriesById = useMemo(
    () => new Map((trip?.categories ?? []).map((c) => [c.id, c])),
    [trip?.categories]
  );

  const selectedStop = useMemo(() => {
    if (!selectedStopId || !trip) return null;
    for (const d of trip.days) {
      const found = d.stops.find((s) => s.id === selectedStopId);
      if (found) return found;
    }
    return null;
  }, [selectedStopId, trip]);

  const view: TripView = parseSharedViewParam(
    searchParams.get('view'),
    Boolean(trip?.includeTickets)
  );

  const handleViewChange = (nextView: TripView) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (nextView === 'itinerary') next.delete('view');
        else next.set('view', nextView);
        return next;
      },
      { replace: true }
    );
  };

  const handleLayoutModeChange = (nextMode: ItineraryLayoutMode) => {
    userChoseLayoutRef.current = true;
    setLayoutMode(nextMode);
  };

  if (shareQuery.isLoading) {
    return (
      <div className="h-[100dvh] flex flex-col bg-[var(--canvas)] overflow-hidden">
        <AppHeader
          leading={<BrandMark to="/" />}
          trailing={<SettingsMenu />}
        />
        <div className="flex-1 p-6 max-w-3xl w-full mx-auto space-y-4">
          <Skeleton className="h-10 w-56" />
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
      </div>
    );
  }

  if (shareQuery.isError || !trip) {
    return (
      <FullPageState
        header={
          <AppHeader
            leading={<BrandMark to="/" />}
            trailing={<SettingsMenu />}
          />
        }
        icon={
          <div className="h-12 w-12 rounded-full bg-[var(--route-primary-soft)] text-[var(--route-ink)] inline-flex items-center justify-center">
            <Compass className="h-6 w-6" />
          </div>
        }
        title={t('app.name')}
        description={t('sharing.shareNotFound')}
        action={
          <Link to="/" className={buttonClass('primary', 'md')}>
            {t('app.goToWegmarkerl')}
          </Link>
        }
      />
    );
  }

  const locale = getAppLocale();
  const dateRangeLabel = formatDateRange(trip.startDate, trip.endDate, locale);
  const activeDayDateLabel = activeDay?.date
    ? formatLocalDate(activeDay.date, locale, {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      })
    : '';

  const headerLeading = (
    <div className="flex items-center gap-2.5 min-w-0">
      <div className="shrink-0">
        <BrandMark to="/" />
      </div>
      <span
        aria-hidden="true"
        className="hidden sm:inline-block h-4 w-px bg-[var(--border-strong)] shrink-0"
      />
      <div className="min-w-0">
        <h1 className="text-sm sm:text-[15px] font-semibold text-[var(--ink-primary)] truncate leading-tight">
          {trip.title}
        </h1>
        {dateRangeLabel && (
          <p className="hidden sm:block text-xs text-[var(--ink-muted)] font-numeric truncate leading-tight mt-0.5">
            {dateRangeLabel}
          </p>
        )}
      </div>
    </div>
  );

  const handleSectionChange = (nextSection: 'itinerary' | 'journal') => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (nextSection === 'itinerary') next.delete('section');
        else next.set('section', 'journal');
        return next;
      },
      { replace: true }
    );
  };

  const sectionToggle =
    !isJournalOnly && hasSharedJournal ? (
      <SegmentedControl<'itinerary' | 'journal'>
        value={activeSection}
        onValueChange={handleSectionChange}
        ariaLabel={t('sharing.sectionToggleAria')}
        options={[
          { value: 'itinerary', label: t('sharing.sectionItinerary') },
          { value: 'journal', label: t('sharing.sectionJournal') },
        ]}
      />
    ) : null;

  const headerTrailing = (
    <>
      {sectionToggle}
      <Badge tone="primary" className="shrink-0 hidden sm:inline-flex">
        {t('sharing.readOnlyBadge')}
      </Badge>
      <SettingsMenu />
    </>
  );

  if (activeSection === 'journal' && trip.journal && token) {
    return (
      <div className="h-[100dvh] flex flex-col min-w-0 bg-[var(--canvas)] overflow-hidden">
        <AppHeader leading={headerLeading} trailing={headerTrailing} />
        {countriesQuery.data ? (
          <ReadOnlyJournalBook
            sharedJournal={trip.journal}
            shareToken={token}
            dataset={countriesQuery.data}
            isDark={isDark}
            locale={locale}
          />
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center gap-3 p-6">
            <Skeleton className="h-10 w-56" />
            <Skeleton className="h-64 w-full max-w-2xl rounded-2xl" />
          </div>
        )}
      </div>
    );
  }

  const renderTimeline = (layoutToggle: React.ReactNode | null) => (
    <div className="flex flex-col h-full min-h-0 min-w-0 bg-[var(--canvas)]">
      {activeDay && (
        <>
          <DayHeader
            title={activeDay.title}
            dateLabel={activeDayDateLabel}
            stopsLabel={t('trips.stopsCount', { count: activeDay.stops.length })}
            weatherToggle={
              dayWeather?.daySummary ? (
                <DayWeatherToggle
                  summary={dayWeather.daySummary}
                  tempUnit={tempUnit}
                  expanded={weatherExpanded}
                  controlsId={`shared-day-weather-strip-${activeDay.id}`}
                  onToggle={() => setWeatherExpanded((prev) => !prev)}
                  compact
                />
              ) : undefined
            }
            layoutToggle={layoutToggle}
          />

          {weatherExpanded && dayWeather?.daySummary && (
            <DayWeatherStrip
              id={`shared-day-weather-strip-${activeDay.id}`}
              summary={dayWeather.daySummary}
              tempUnit={tempUnit}
              fetchedAt={dayWeather.fetchedAt}
            />
          )}
        </>
      )}

      <div className="flex-1 overflow-y-auto atlas-scroll p-3.5 sm:p-4">
        {!activeDay || activeDay.stops.length === 0 ? (
          <div className="space-y-3">
            {prevDayCarryOver && (
              <DayCarryOverStrip
                carryOver={prevDayCarryOver}
                showScheduleStatus={false}
                hasStops={false}
                onJumpToSource={(dayId, stopId) => {
                  pendingCarryOverFocusStopIdRef.current = stopId;
                  setActiveDayId(dayId);
                  setSelectedStopId(stopId);
                }}
              />
            )}
            <EmptyState
              icon={<MapPin className="h-6 w-6" />}
              title={t('days.emptyDay')}
            />
          </div>
        ) : (
          <div className="space-y-0">
            {prevDayCarryOver && (
              <DayCarryOverStrip
                carryOver={prevDayCarryOver}
                showScheduleStatus={false}
                hasStops={activeDay.stops.length > 0}
                onJumpToSource={(dayId, stopId) => {
                  pendingCarryOverFocusStopIdRef.current = stopId;
                  setActiveDayId(dayId);
                  setSelectedStopId(stopId);
                }}
              />
            )}
            {activeDay.stops.map((stop, idx) => {
              const nextStop = activeDay.stops[idx + 1];
              const leg = nextStop
                ? activeDay.legs.find(
                    (l) => l.fromStopId === stop.id && l.toStopId === nextStop.id
                  )
                : undefined;
              return (
                <React.Fragment key={stop.id}>
                  <StopCard
                    stop={stop}
                    index={idx}
                    isFirst={idx === 0 && !prevDayCarryOver}
                    isLast={idx === activeDay.stops.length - 1}
                    category={
                      stop.categoryId ? categoriesById.get(stop.categoryId) : undefined
                    }
                    days={trip.days}
                    selected={stop.id === selectedStopId}
                    readOnly
                    showScheduleStatus={false}
                    weather={dayWeather?.stops[stop.id]}
                    tempUnit={tempUnit}
                    onSelect={() => {
                      setSelectedStopId(stop.id);
                      focusStopOnMap(stop.id);
                    }}
                  />
                  {nextStop && (
                    <RouteConnector
                      leg={leg}
                      unit={configQuery.data?.defaultUnits ?? 'km'}
                      readOnly
                      showScheduleStatus={false}
                      highlighted={leg?.id === highlightedLegId}
                      onHighlight={setHighlightedLegId}
                      onFocusLeg={focusLegOnMap}
                    />
                  )}
                </React.Fragment>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );

  const renderMap = ({ showSearch }: { showSearch: boolean }) => (
    <TripMap
      config={configQuery.data}
      stops={activeDay?.stops ?? []}
      legs={activeDay?.legs ?? []}
      categories={trip.categories}
      selectedStopId={selectedStopId}
      highlightedLegId={highlightedLegId}
      focusTarget={mapFocusTarget}
      readOnly
      showSearch={showSearch}
      activeDayTitle={activeDay?.title}
      shareToken={token}
      cameraRef={mapCameraRef}
      onSelectStop={(id) => {
        setSelectedStopId(id);
        focusStopOnMap(id);
      }}
      onSelectLeg={(legId) => {
        setHighlightedLegId(legId);
        focusLegOnMap(legId);
      }}
    />
  );

  const renderTickets = () =>
    trip.includeTickets ? (
      <TicketsPanel
        trip={trip}
        selectedDayId={activeDay?.id ?? null}
        readOnly
        shareToken={token}
      />
    ) : null;

  const renderNotes = () => (
    <NotesPanel
      trip={trip}
      selectedDayId={activeDay?.id ?? null}
      readOnly
    />
  );

  return (
    <>
      <TripLayout
        readOnly
        hideTickets={!trip.includeTickets}
        view={view}
        onViewChange={handleViewChange}
        layoutMode={layoutMode}
        onLayoutModeChange={handleLayoutModeChange}
        days={trip.days}
        activeDay={activeDay}
        activeDayId={activeDay?.id ?? null}
        onSelectDay={setActiveDayId}
        headerLeading={headerLeading}
        headerTrailing={headerTrailing}
        renderTimeline={renderTimeline}
        renderMap={renderMap}
        renderTickets={renderTickets}
        renderNotes={renderNotes}
      />

      <StopDetailDrawer
        open={Boolean(selectedStop)}
        onOpenChange={(open) => {
          if (!open) setSelectedStopId(null);
        }}
        tripId={trip.tripId}
        stop={selectedStop}
        categories={trip.categories}
        readOnly
        shareToken={token}
        weather={selectedStop ? dayWeather?.stops[selectedStop.id] : undefined}
        weatherFetchedAt={dayWeather?.fetchedAt}
        tempUnit={tempUnit}
        distanceUnit={distanceUnit}
        onSaveStop={async () => {}}
      />
    </>
  );
}
