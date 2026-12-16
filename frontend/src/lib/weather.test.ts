import { beforeEach, describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import {
  TEMP_UNIT_STORAGE_KEY,
  WEATHER_CACHE_MAX_AGE_MS,
  WEATHER_CACHE_MAX_ENTRIES,
  WEATHER_CACHE_STORAGE_KEY,
  WEATHER_STALE_MS,
  buildDayWeatherSignature,
  celsiusToFahrenheit,
  convertTemperature,
  formatTemperature,
  formatTemperatureRange,
  formatWeatherHour,
  formatWindSpeed,
  isDateInWeatherHorizon,
  isSignificantPrecipitation,
  isSignificantWeather,
  isWeatherStale,
  readWeatherCache,
  setStoredTemperatureUnit,
  useTemperatureUnit,
  writeWeatherCache,
} from './weather';
import type { DayWeatherDto, TripDayDto, TripStopDto } from './types';

function makeStop(overrides: Partial<TripStopDto> = {}): TripStopDto {
  return {
    id: 'stop-1',
    tripDayId: 'day-1',
    categoryId: null,
    sortOrder: 0,
    title: 'Stephansdom',
    startTime: '09:00',
    endTime: '11:00',
    isTimeFixed: false,
    latitude: 48.2082,
    longitude: 16.3738,
    address: null,
    websiteUrl: null,
    bookingRef: null,
    metadataJson: null,
    notes: null,
    isPrivateNotes: false,
    rowVersion: 1,
    attachments: [],
    ...overrides,
  };
}

function makeDay(stops: TripStopDto[] = [makeStop()]): TripDayDto {
  return {
    id: 'day-1',
    kind: 'Day',
    date: '2026-12-18',
    title: 'Day 1',
    sortOrder: 0,
    notes: null,
    stops,
    legs: [],
  };
}

function makeWeather(overrides: Partial<DayWeatherDto> = {}): DayWeatherDto {
  return {
    available: true,
    provider: 'open-meteo',
    date: '2026-12-18',
    fetchedAt: '2026-12-18T08:00:00Z',
    daySummary: {
      condition: 'PartlyCloudy',
      tempMinC: 12.1,
      tempMaxC: 21.4,
      precipitationProbability: 25,
      windSpeedKmh: 14,
      locationLabel: 'Stephansdom',
      slots: [],
    },
    stops: {},
    ...overrides,
  };
}

describe('weather formatting & conversion helpers', () => {
  it('converts Celsius to Fahrenheit accurately and normalizes -0', () => {
    expect(celsiusToFahrenheit(0)).toBe(32);
    expect(celsiusToFahrenheit(100)).toBe(212);
    expect(convertTemperature(-0.2, 'c')).toBe(0);
    expect(Object.is(convertTemperature(-0.2, 'c'), -0)).toBe(false);
    expect(convertTemperature(20, 'f')).toBe(68);
    expect(convertTemperature(-10, 'f')).toBe(14);
  });

  it('formats single temperatures and ranges for °C and °F', () => {
    expect(formatTemperature(18.4, 'c')).toBe('18°');
    expect(formatTemperature(18.4, 'c', true)).toBe('18 °C');
    expect(formatTemperature(18.4, 'f')).toBe('65°');
    expect(formatTemperature(18.4, 'f', true)).toBe('65 °F');

    expect(formatTemperatureRange(12.1, 21.4, 'c')).toBe('12°/21°');
    expect(formatTemperatureRange(12.1, 21.4, 'f')).toBe('54°/71°');
    expect(formatTemperatureRange(12.1, 21.4, 'c', ' / ', true)).toBe('12 °C / 21 °C');
  });

  it('formats wind speed in km/h and mph', () => {
    expect(formatWindSpeed(18.4, 'km')).toBe('18 km/h');
    expect(formatWindSpeed(18.4, 'mi')).toBe('11 mph');
    expect(formatWindSpeed(0, 'mi')).toBe('0 mph');
  });

  it('formats 24h hours cleanly with clamping', () => {
    expect(formatWeatherHour(6)).toBe('06:00');
    expect(formatWeatherHour(14)).toBe('14:00');
    expect(formatWeatherHour(-2)).toBe('00:00');
    expect(formatWeatherHour(29)).toBe('23:00');
  });

  it('highlights significant weather at >= 30% precip or severe condition only', () => {
    expect(isSignificantPrecipitation(29)).toBe(false);
    expect(isSignificantPrecipitation(30)).toBe(true);
    expect(isSignificantPrecipitation(70)).toBe(true);

    expect(isSignificantWeather('Clear', 0)).toBe(false);
    expect(isSignificantWeather('PartlyCloudy', 29)).toBe(false);
    expect(isSignificantWeather('Drizzle', 25)).toBe(false);
    expect(isSignificantWeather('Clear', 30)).toBe(true);
    expect(isSignificantWeather('Rain', 10)).toBe(true);
    expect(isSignificantWeather('HeavyRain', 0)).toBe(true);
    expect(isSignificantWeather('Snow', 5)).toBe(true);
    expect(isSignificantWeather('Thunderstorm', 0)).toBe(true);
  });
});

describe('isDateInWeatherHorizon', () => {
  const now = new Date(2026, 11, 13, 12, 0, 0); // 2026-12-13 local noon

  it('accepts dates from -1 to +16 days inclusive', () => {
    expect(isDateInWeatherHorizon('2026-12-12', now)).toBe(true); // -1
    expect(isDateInWeatherHorizon('2026-12-13', now)).toBe(true); // 0
    expect(isDateInWeatherHorizon('2026-12-29', now)).toBe(true); // +16
  });

  it('rejects dates outside -1..+16 days and invalid values', () => {
    expect(isDateInWeatherHorizon('2026-12-11', now)).toBe(false); // -2
    expect(isDateInWeatherHorizon('2026-12-30', now)).toBe(false); // +17
    expect(isDateInWeatherHorizon('2027-06-01', now)).toBe(false);
    expect(isDateInWeatherHorizon(null, now)).toBe(false);
    expect(isDateInWeatherHorizon(undefined, now)).toBe(false);
    expect(isDateInWeatherHorizon('', now)).toBe(false);
    expect(isDateInWeatherHorizon('2026-02-30', now)).toBe(false);
    expect(isDateInWeatherHorizon('not-a-date', now)).toBe(false);
  });
});

describe('buildDayWeatherSignature', () => {
  it('ignores non-geocoded stops and buckets coordinates to 0.05 degrees', () => {
    const dayA = makeDay([
      makeStop({ id: 's1', latitude: 48.2082, longitude: 16.3738, startTime: '09:00' }),
      makeStop({ id: 's2', latitude: null, longitude: null, startTime: '12:00' }),
    ]);
    const dayB = makeDay([
      makeStop({ id: 's1', latitude: 48.21, longitude: 16.37, startTime: '09:00' }),
    ]);
    const dayMoved = makeDay([
      makeStop({ id: 's1', latitude: 48.3, longitude: 16.37, startTime: '09:00' }),
    ]);
    const dayRetimed = makeDay([
      makeStop({ id: 's1', latitude: 48.2082, longitude: 16.3738, startTime: '14:00' }),
    ]);

    expect(buildDayWeatherSignature(dayA)).toBe(buildDayWeatherSignature(dayB));
    expect(buildDayWeatherSignature(dayA)).not.toBe(buildDayWeatherSignature(dayMoved));
    expect(buildDayWeatherSignature(dayA)).not.toBe(buildDayWeatherSignature(dayRetimed));
  });
});

describe('offline weather cache & stale detection', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('caches available forecasts, ignores unavailable ones, and evicts entries older than 24h', () => {
    const t0 = Date.UTC(2026, 11, 13, 10, 0, 0);
    writeWeatherCache('trip:1:d1', makeWeather({ available: false }), t0);
    expect(readWeatherCache('trip:1:d1', t0)).toBeUndefined();

    const valid = makeWeather();
    writeWeatherCache('trip:1:d1', valid, t0);
    expect(readWeatherCache('trip:1:d1', t0 + 60_000)).toEqual(valid);

    // Expired after 24h
    expect(readWeatherCache('trip:1:d1', t0 + WEATHER_CACHE_MAX_AGE_MS + 1)).toBeUndefined();
  });

  it('caps cache at 30 entries and evicts oldest entries first', () => {
    const base = Date.UTC(2026, 11, 13, 10, 0, 0);
    for (let i = 0; i < WEATHER_CACHE_MAX_ENTRIES + 5; i++) {
      writeWeatherCache(`trip:1:day-${i}`, makeWeather(), base + i * 1000);
    }

    const raw = JSON.parse(window.localStorage.getItem(WEATHER_CACHE_STORAGE_KEY) || '{}');
    expect(Object.keys(raw)).toHaveLength(WEATHER_CACHE_MAX_ENTRIES);
    // Oldest 5 (0..4) evicted, newest (5..34) kept
    expect(readWeatherCache('trip:1:day-0', base + 60_000)).toBeUndefined();
    expect(readWeatherCache('trip:1:day-4', base + 60_000)).toBeUndefined();
    expect(readWeatherCache('trip:1:day-5', base + 60_000)).toBeDefined();
    expect(readWeatherCache('trip:1:day-34', base + 60_000)).toBeDefined();
  });

  it('detects stale forecasts strictly past 3 hours', () => {
    const fetched = '2026-12-13T10:00:00Z';
    const fetchedMs = Date.parse(fetched);
    expect(isWeatherStale(fetched, fetchedMs + WEATHER_STALE_MS - 1000)).toBe(false);
    expect(isWeatherStale(fetched, fetchedMs + WEATHER_STALE_MS)).toBe(false);
    expect(isWeatherStale(fetched, fetchedMs + WEATHER_STALE_MS + 1000)).toBe(true);
    expect(isWeatherStale(null, fetchedMs)).toBe(false);
    expect(isWeatherStale('invalid', fetchedMs)).toBe(false);
  });
});

describe('useTemperatureUnit store', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('defaults to server default and syncs live changes across hook instances', () => {
    const first = renderHook(() => useTemperatureUnit('f'));
    const second = renderHook(() => useTemperatureUnit('f'));

    expect(first.result.current[0]).toBe('f');
    expect(second.result.current[0]).toBe('f');

    act(() => {
      first.result.current[1]('c');
    });

    expect(window.localStorage.getItem(TEMP_UNIT_STORAGE_KEY)).toBe('c');
    expect(first.result.current[0]).toBe('c');
    expect(second.result.current[0]).toBe('c');

    act(() => {
      setStoredTemperatureUnit('f');
    });

    expect(first.result.current[0]).toBe('f');
    expect(second.result.current[0]).toBe('f');
  });
});
