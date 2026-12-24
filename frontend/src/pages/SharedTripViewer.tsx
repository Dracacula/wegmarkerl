import React, { useMemo, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useParams, useSearchParams } from 'react-router-dom';
import { api } from '@/lib/api';
import { formatDateRange, formatLocalDate, getAppLocale } from '@/i18n';
import { AppHeader } from '@/components/layout/Shell';
import { Badge, SegmentedControl } from '@/components/ui';
import { SettingsMenu } from '@/components/layout/SettingsMenu';
import { BOOK_APP_CHROME } from '@/components/layout/bookAppChrome';
import { SharedJournalBook } from '@/components/book/SharedJournalBook';
import { TripLayout, type TripView } from '@/components/layout/TripLayout';
import { TripMap, useTripMapPreload } from '@/components/map/LazyTripMap';
import type { MapCameraState } from '@/components/map/TripMap';
import { StopDetailDrawer } from '@/components/stops/StopDetailDrawer';
import { TicketsPanel } from '@/components/tickets/TicketsPanel';
import { NotesPanel } from '@/components/notes/NotesPanel';
import { SharedTimeline } from './sharedTrip/SharedTimeline';
import { SharedTripLoading, SharedTripNotFound } from './sharedTrip/SharedTripStatus';
import { SharedTripTitle } from './sharedTrip/SharedTripTitle';
import {
  parseSharedViewParam,
  resolveSharedSection,
  withViewParam,
  type SharedSection,
} from './sharedTrip/sharedViewRules';
import { useSharedDay, useSharedWeather } from './sharedTrip/useSharedDay';
import { useSharedLayoutMode } from './sharedTrip/useSharedLayoutMode';
import { useSharedSelection } from './sharedTrip/useSharedSelection';

export function SharedTripViewer() {
  const { token } = useParams<{ token: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { t } = useTranslation();
  const [layoutMode, handleLayoutModeChange] = useSharedLayoutMode();
  useTripMapPreload();
  const mapCameraRef = useRef<MapCameraState | null>(null);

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
  const selection = useSharedSelection(trip);
  const { activeDayId, selectedStopId, selectedStop } = selection;

  const hasSharedJournal = Boolean(trip?.journal);
  const isJournalOnly = Boolean(trip && trip.scopeType === 'Journal' && trip.journal);
  const activeSection = resolveSharedSection(
    searchParams.get('section'),
    isJournalOnly,
    hasSharedJournal
  );

  const { activeDay, prevDayCarryOver } = useSharedDay(trip, activeDayId);
  const distanceUnit = configQuery.data?.defaultUnits ?? 'km';
  const { tempUnit, dayWeather } = useSharedWeather(token, activeDay, configQuery.data);

  const categoriesById = useMemo(
    () => new Map((trip?.categories ?? []).map((c) => [c.id, c])),
    [trip?.categories]
  );

  const view: TripView = parseSharedViewParam(
    searchParams.get('view'),
    Boolean(trip?.includeTickets)
  );

  const handleViewChange = (nextView: TripView) => {
    setSearchParams((prev) => withViewParam(prev, 'view', nextView), { replace: true });
  };

  if (shareQuery.isLoading) return <SharedTripLoading />;
  if (shareQuery.isError || !trip) return <SharedTripNotFound />;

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
    <SharedTripTitle title={trip.title} dateRangeLabel={dateRangeLabel} />
  );

  const handleSectionChange = (nextSection: SharedSection) => {
    setSearchParams((prev) => withViewParam(prev, 'section', nextSection), { replace: true });
  };

  const sectionToggle =
    !isJournalOnly && hasSharedJournal ? (
      <SegmentedControl<SharedSection>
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
        <SharedJournalBook
          journal={trip.journal}
          shareToken={token}
          appHeader={<AppHeader leading={headerLeading} trailing={headerTrailing} />}
          app={sectionToggle ? undefined : BOOK_APP_CHROME}
        />
      </div>
    );
  }

  const renderTimeline = (layoutToggle: React.ReactNode | null) => (
    <SharedTimeline
      days={trip.days}
      activeDay={activeDay}
      activeDayDateLabel={activeDayDateLabel}
      categoriesById={categoriesById}
      prevDayCarryOver={prevDayCarryOver}
      dayWeather={dayWeather}
      tempUnit={tempUnit}
      distanceUnit={distanceUnit}
      selection={selection}
      layoutToggle={layoutToggle}
    />
  );

  const renderMap = ({ showSearch }: { showSearch: boolean }) => (
    <TripMap
      config={configQuery.data}
      stops={activeDay?.stops ?? []}
      legs={activeDay?.legs ?? []}
      categories={trip.categories}
      selectedStopId={selectedStopId}
      highlightedLegId={selection.highlightedLegId}
      focusTarget={selection.mapFocusTarget}
      readOnly
      showSearch={showSearch}
      activeDayTitle={activeDay?.title}
      shareToken={token}
      cameraRef={mapCameraRef}
      onSelectStop={selection.selectStop}
      onSelectLeg={selection.selectLeg}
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
        onSelectDay={selection.setActiveDayId}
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
          if (!open) selection.setSelectedStopId(null);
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
