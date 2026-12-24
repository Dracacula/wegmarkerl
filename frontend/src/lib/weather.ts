import { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { QueryClient, QueryClientContext, useQuery } from '@tanstack/react-query';
import { isTempStopId } from './tripCache';
import { api } from './api';
import { keepsTripsOnPhone } from './androidApp';
import { dateFormatter } from './dateFormat';
import type {
  DayWeatherDto,
  DistanceUnit,
  PublicConfigDto,
  TemperatureUnit,
  TripDayDto,
  WeatherCondition,
} from './types';

export const TEMP_UNIT_STORAGE_KEY = 'wegmarkerl-temp-unit';
export const TEMP_UNIT_EVENT = 'wegmarkerl:temp-unit';
export const WEATHER_CACHE_STORAGE_KEY = 'wegmarkerl-weather-cache-v1';

export const WEATHER_CACHE_MAX_ENTRIES = 30;
export const WEATHER_CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
export const WEATHER_STALE_MS = 3 * 60 * 60 * 1000;
export const WEATHER_QUERY_STALE_TIME_MS = 30 * 60 * 1000;
export const PRECIP_HIGHLIGHT_THRESHOLD = 30;

const SEVERE_CONDITIONS: ReadonlySet<WeatherCondition> = new Set([
  'Rain',
  'HeavyRain',
  'Thunderstorm',
  'Snow',
]);

const fallbackQueryClient = new QueryClient();


export function getStoredTemperatureUnit(): TemperatureUnit | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(TEMP_UNIT_STORAGE_KEY);
    return raw === 'c' || raw === 'f' ? raw : null;
  } catch {
    return null;
  }
}

export function setStoredTemperatureUnit(unit: TemperatureUnit): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TEMP_UNIT_STORAGE_KEY, unit);
  } catch {
    // ignore storage failures in private/restricted contexts
  }
  window.dispatchEvent(new CustomEvent<TemperatureUnit>(TEMP_UNIT_EVENT, { detail: unit }));
}

export function useTemperatureUnit(
  serverDefault: TemperatureUnit = 'c'
): [TemperatureUnit, (unit: TemperatureUnit) => void] {
  const [override, setOverride] = useState<TemperatureUnit | null>(() =>
    getStoredTemperatureUnit()
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleCustomEvent = (event: Event) => {
      const detail = (event as CustomEvent<TemperatureUnit>).detail;
      if (detail === 'c' || detail === 'f') {
        setOverride(detail);
      } else {
        setOverride(getStoredTemperatureUnit());
      }
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key === TEMP_UNIT_STORAGE_KEY) {
        setOverride(getStoredTemperatureUnit());
      }
    };

    window.addEventListener(TEMP_UNIT_EVENT, handleCustomEvent);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(TEMP_UNIT_EVENT, handleCustomEvent);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const updateUnit = useCallback((next: TemperatureUnit) => {
    setOverride(next);
    setStoredTemperatureUnit(next);
  }, []);

  return [override ?? serverDefault, updateUnit];
}

/**
 * Reads `['public-config']` when inside a QueryClientProvider, and safely
 * degrades to undefined in isolated tests without a provider.
 */
export function usePublicConfigOptional(): PublicConfigDto | undefined {
  const ctxClient = useContext(QueryClientContext);
  const query = useQuery<PublicConfigDto>(
    {
      queryKey: ['public-config'],
      queryFn: () => api.config.get(),
      staleTime: 5 * 60_000,
      enabled: Boolean(ctxClient),
    },
    ctxClient ?? fallbackQueryClient
  );
  return ctxClient ? query.data : undefined;
}


export function celsiusToFahrenheit(tempC: number): number {
  return (tempC * 9) / 5 + 32;
}

export function convertTemperature(tempC: number, unit: TemperatureUnit): number {
  const raw = Math.round(unit === 'f' ? celsiusToFahrenheit(tempC) : tempC);
  return raw === 0 ? 0 : raw;
}

export function formatTemperature(
  tempC: number,
  unit: TemperatureUnit,
  includeUnit = false
): string {
  const value = convertTemperature(tempC, unit);
  if (includeUnit) {
    return `${value} °${unit.toUpperCase()}`;
  }
  return `${value}°`;
}

export function formatTemperatureRange(
  minC: number,
  maxC: number,
  unit: TemperatureUnit,
  separator = '/',
  includeUnit = false
): string {
  const minVal = convertTemperature(minC, unit);
  const maxVal = convertTemperature(maxC, unit);
  if (includeUnit) {
    return `${minVal} °${unit.toUpperCase()}${separator}${maxVal} °${unit.toUpperCase()}`;
  }
  return `${minVal}°${separator}${maxVal}°`;
}

export function formatWindSpeed(kmh: number, distanceUnit: DistanceUnit = 'km'): string {
  if (distanceUnit === 'mi') {
    const mph = Math.round(kmh * 0.621371);
    return `${mph} mph`;
  }
  return `${Math.round(kmh)} km/h`;
}

export function formatWeatherHour(hour: number): string {
  const clamped = Math.max(0, Math.min(23, Math.floor(hour)));
  return `${String(clamped).padStart(2, '0')}:00`;
}

export function isSignificantPrecipitation(precipProb: number | null | undefined): boolean {
  return precipProb != null && precipProb >= PRECIP_HIGHLIGHT_THRESHOLD;
}

export function isSignificantWeather(
  condition: WeatherCondition,
  precipProb: number | null | undefined
): boolean {
  return (
    (precipProb != null && precipProb >= PRECIP_HIGHLIGHT_THRESHOLD) ||
    SEVERE_CONDITIONS.has(condition)
  );
}


export function isDateInWeatherHorizon(
  dateStr: string | null | undefined,
  now: Date = new Date()
): boolean {
  if (!dateStr) return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr.trim());
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const targetUtc = Date.UTC(year, month - 1, day);
  const verify = new Date(targetUtc);
  if (
    verify.getUTCFullYear() !== year ||
    verify.getUTCMonth() !== month - 1 ||
    verify.getUTCDate() !== day
  ) {
    return false;
  }

  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.round((targetUtc - todayUtc) / 86_400_000);
  return diffDays >= -1 && diffDays <= 16;
}

export function hasGeocodedStops(day: TripDayDto | undefined): boolean {
  return Boolean(day?.stops.some((s) => s.latitude != null && s.longitude != null));
}

function roundCoordBucket(value: number): string {
  return (Math.round(value * 20) / 20).toFixed(2);
}

export function buildDayWeatherSignature(day: TripDayDto | undefined): string {
  if (!day || day.stops.length === 0) return '';
  return day.stops
    .filter(
      (s) => !isTempStopId(s.id) && s.latitude != null && s.longitude != null
    )
    .map(
      (s) =>
        `${s.id}:${roundCoordBucket(s.latitude!)},${roundCoordBucket(s.longitude!)}:${
          s.startTime ?? ''
        }`
    )
    .join('|');
}


interface WeatherCacheEntry {
  savedAt: number;
  data: DayWeatherDto;
}

type WeatherCacheStore = Record<string, WeatherCacheEntry>;

function loadWeatherCacheStore(now: number): WeatherCacheStore {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(WEATHER_CACHE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};

    const cleaned: WeatherCacheStore = {};
    for (const [key, entry] of Object.entries(parsed as Record<string, unknown>)) {
      if (
        entry &&
        typeof entry === 'object' &&
        typeof (entry as WeatherCacheEntry).savedAt === 'number' &&
        now - (entry as WeatherCacheEntry).savedAt <= WEATHER_CACHE_MAX_AGE_MS &&
        (entry as WeatherCacheEntry).data &&
        typeof (entry as WeatherCacheEntry).data === 'object'
      ) {
        cleaned[key] = entry as WeatherCacheEntry;
      }
    }
    return cleaned;
  } catch {
    return {};
  }
}

export function clearWeatherCache(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(WEATHER_CACHE_STORAGE_KEY);
  } catch {
    // ignore storage access errors
  }
}

function saveWeatherCacheStore(store: WeatherCacheStore): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(WEATHER_CACHE_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // ignore quota / storage errors
  }
}

export function readWeatherCache(
  cacheKey: string,
  now: number = Date.now()
): DayWeatherDto | undefined {
  const store = loadWeatherCacheStore(now);
  return store[cacheKey]?.data;
}

export function writeWeatherCache(
  cacheKey: string,
  data: DayWeatherDto,
  now: number = Date.now()
): void {
  if (!data.available) return;
  const store = loadWeatherCacheStore(now);
  store[cacheKey] = { savedAt: now, data };

  const entries = Object.entries(store);
  if (entries.length > WEATHER_CACHE_MAX_ENTRIES) {
    entries.sort((a, b) => a[1].savedAt - b[1].savedAt);
    const toRemove = entries.length - WEATHER_CACHE_MAX_ENTRIES;
    for (let i = 0; i < toRemove; i++) {
      delete store[entries[i][0]];
    }
  }

  saveWeatherCacheStore(store);
}

export function isWeatherStale(
  fetchedAt: string | null | undefined,
  now: number = Date.now()
): boolean {
  if (!fetchedAt) return false;
  const parsed = Date.parse(fetchedAt);
  if (Number.isNaN(parsed)) return false;
  return now - parsed > WEATHER_STALE_MS;
}

export function formatFetchedTime(
  fetchedAt: string | null | undefined,
  locale = 'en'
): string {
  if (!fetchedAt) return '';
  const date = new Date(fetchedAt);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return dateFormatter(locale === 'de' ? 'de-DE' : 'en-GB', {
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return '';
  }
}


function useDayWeatherQuery({
  scope,
  scopeId,
  day,
  weatherEnabled,
  fetcher,
}: {
  scope: 'trip' | 'share';
  scopeId: string | undefined;
  day: TripDayDto | undefined;
  weatherEnabled: boolean;
  fetcher: (signal?: AbortSignal) => Promise<DayWeatherDto>;
}) {
  const stopSignature = useMemo(() => buildDayWeatherSignature(day), [day]);
  const inHorizon = useMemo(() => isDateInWeatherHorizon(day?.date), [day?.date]);
  const hasGeo = useMemo(() => hasGeocodedStops(day), [day]);
  const enabled = Boolean(weatherEnabled && scopeId && day?.id && day.date && hasGeo && inHorizon);
  const cacheKey = scopeId && day?.id ? `${scope}:${scopeId}:${day.id}` : undefined;

  return useQuery<DayWeatherDto>({
    queryKey: ['weather', scope, scopeId, day?.id, day?.date, stopSignature],
    enabled,
    staleTime: WEATHER_QUERY_STALE_TIME_MS,
    // On the phone an answer without weather counts as fresh, although it only means that there was no internet.
    refetchOnReconnect: keepsTripsOnPhone() ? 'always' : true,
    retry: 1,
    placeholderData: () => {
      if (!cacheKey || !day?.date) return undefined;
      const cached = readWeatherCache(cacheKey);
      return cached && cached.available && cached.date === day.date ? cached : undefined;
    },
    queryFn: async ({ signal }) => {
      try {
        const fresh = await fetcher(signal);
        if (fresh.available && cacheKey) {
          writeWeatherCache(cacheKey, fresh);
        }
        return fresh;
      } catch (err) {
        if (signal?.aborted) {
          throw err;
        }
        if (cacheKey && day?.date) {
          const cached = readWeatherCache(cacheKey);
          if (cached && cached.available && cached.date === day.date) {
            return cached;
          }
        }
        throw err;
      }
    },
  });
}

export function useTripDayWeather(
  tripId: string | undefined,
  day: TripDayDto | undefined,
  weatherEnabled: boolean
) {
  return useDayWeatherQuery({
    scope: 'trip',
    scopeId: tripId,
    day,
    weatherEnabled,
    fetcher: (signal) => api.weather.forTripDay(tripId!, day!.id, signal),
  });
}

export function useSharedDayWeather(
  token: string | undefined,
  day: TripDayDto | undefined,
  weatherEnabled: boolean
) {
  return useDayWeatherQuery({
    scope: 'share',
    scopeId: token,
    day,
    weatherEnabled,
    fetcher: (signal) => api.weather.forSharedDay(token!, day!.id, signal),
  });
}
