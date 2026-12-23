import React from 'react';
import { useTranslation } from 'react-i18next';
import { MapPin } from 'lucide-react';
import type { computeDayCarryOver } from '@/lib/schedule';
import type {
  CategoryDto,
  DayWeatherDto,
  DistanceUnit,
  TemperatureUnit,
  TripDayDto,
} from '@/lib/types';
import { EmptyState } from '@/components/ui';
import { StopCard } from '@/components/timeline/StopCard';
import { DayHeader } from '@/components/timeline/DayHeader';
import { DayCarryOverStrip } from '@/components/timeline/DayCarryOverStrip';
import { RouteConnector } from '@/components/timeline/RouteConnector';
import { DayWeatherStrip, DayWeatherToggle } from '@/components/weather/WeatherWidgets';
import type { useSharedSelection } from './useSharedSelection';

export function SharedTimeline({
  days,
  activeDay,
  activeDayDateLabel,
  categoriesById,
  prevDayCarryOver,
  dayWeather,
  tempUnit,
  distanceUnit,
  selection,
  layoutToggle,
}: {
  days: TripDayDto[];
  activeDay: TripDayDto | undefined;
  activeDayDateLabel: string;
  categoriesById: Map<string, CategoryDto>;
  prevDayCarryOver: ReturnType<typeof computeDayCarryOver> | null;
  dayWeather: DayWeatherDto | undefined;
  tempUnit: TemperatureUnit;
  distanceUnit: DistanceUnit;
  selection: ReturnType<typeof useSharedSelection>;
  layoutToggle: React.ReactNode | null;
}) {
  const { t } = useTranslation();
  const { weatherExpanded, setWeatherExpanded, selectedStopId, highlightedLegId } = selection;

  const carryOverStrip = prevDayCarryOver && (
    <DayCarryOverStrip
      carryOver={prevDayCarryOver}
      showScheduleStatus={false}
      hasStops={Boolean(activeDay?.stops.length)}
      onJumpToSource={selection.jumpToCarryOverSource}
    />
  );

  return (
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
            {carryOverStrip}
            <EmptyState
              icon={<MapPin className="h-6 w-6" />}
              title={t('days.emptyDay')}
            />
          </div>
        ) : (
          <div className="space-y-0">
            {carryOverStrip}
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
                    days={days}
                    selected={stop.id === selectedStopId}
                    readOnly
                    showScheduleStatus={false}
                    weather={dayWeather?.stops[stop.id]}
                    tempUnit={tempUnit}
                    onSelect={() => selection.selectStop(stop.id)}
                  />
                  {nextStop && (
                    <RouteConnector
                      leg={leg}
                      unit={distanceUnit}
                      readOnly
                      showScheduleStatus={false}
                      highlighted={leg?.id === highlightedLegId}
                      onHighlight={selection.setHighlightedLegId}
                      onFocusLeg={selection.focusLegOnMap}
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
}
