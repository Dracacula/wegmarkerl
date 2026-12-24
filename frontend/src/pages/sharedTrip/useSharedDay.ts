import { useMemo } from 'react';
import { useSharedDayWeather, useTemperatureUnit } from '@/lib/weather';
import type { PublicConfigDto, SharedTripDto, TripDayDto } from '@/lib/types';
import { carryOverInto } from './sharedViewRules';

export function useSharedDay(trip: SharedTripDto | undefined, activeDayId: string | null) {
  const activeDay = useMemo(
    () => trip?.days.find((d) => d.id === activeDayId) ?? trip?.days[0],
    [trip, activeDayId]
  );

  const orderedDays = useMemo(
    () => [...(trip?.days ?? [])].sort((a, b) => a.sortOrder - b.sortOrder),
    [trip?.days]
  );

  const prevDayCarryOver = useMemo(
    () => (activeDay ? carryOverInto(orderedDays, activeDay.id) : null),
    [orderedDays, activeDay]
  );

  return { activeDay, prevDayCarryOver };
}

export function useSharedWeather(
  token: string | undefined,
  day: TripDayDto | undefined,
  config: PublicConfigDto | undefined
) {
  const [tempUnit] = useTemperatureUnit(config?.defaultTemperatureUnit ?? 'c');
  const query = useSharedDayWeather(token, day, config?.weatherEnabled ?? false);
  const dayWeather = query.data?.available ? query.data : undefined;

  return { tempUnit, dayWeather };
}
