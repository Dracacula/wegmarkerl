import { describe, expect, it, vi } from 'vitest';
import { isGoogleRouted, legLine, shouldRerouteGoogleLegs } from './routeGeometry';
import type { TravelLegDto, TripStopDto } from '@/lib/types';

const line = { type: 'LineString', coordinates: [[16.37, 48.2], [16.4, 48.25], [16.5, 48.3]] };
const googleFeature = JSON.stringify({ type: 'Feature', properties: { provider: 'google' }, geometry: line });

const leg = (routeGeoJson: string | null, extra: Partial<TravelLegDto> = {}): TravelLegDto =>
  ({
    id: 'l1',
    tripDayId: 'd1',
    fromStopId: 'a',
    toStopId: 'b',
    mode: 'Car',
    isManualOverride: false,
    durationMinutes: 10,
    distanceMeters: 1000,
    routeGeoJson,
    carrier: null,
    lineOrFlightNumber: null,
    departureTime: null,
    arrivalTime: null,
    bookingRef: null,
    notes: null,
    ...extra,
  }) as TravelLegDto;

const stops = new Map<string, TripStopDto>([
  ['a', { id: 'a', latitude: 48.2, longitude: 16.37 } as TripStopDto],
  ['b', { id: 'b', latitude: 48.3, longitude: 16.5 } as TripStopDto],
]);
const straight = [
  [16.37, 48.2],
  [16.5, 48.3],
];

describe('isGoogleRouted', () => {
  it('is true only for a route tagged with provider google', () => {
    expect(isGoogleRouted(leg(googleFeature))).toBe(true);
    expect(isGoogleRouted(leg(JSON.stringify(line)))).toBe(false);
    expect(isGoogleRouted(leg(JSON.stringify({ ...JSON.parse(googleFeature), properties: { provider: 'osrm' } })))).toBe(false);
    expect(isGoogleRouted(leg(null))).toBe(false);
    expect(isGoogleRouted(leg('not json'))).toBe(false);
  });
});

describe('legLine', () => {
  it('reads the points of a leg only once, and again when the leg changed', () => {
    const parse = vi.spyOn(JSON, 'parse');
    const drive = leg(JSON.stringify(line));
    const first = legLine(drive, stops, false);
    expect(legLine(drive, stops, false)).toBe(first);
    expect(isGoogleRouted(drive)).toBe(false);
    expect(parse).toHaveBeenCalledTimes(1);

    expect(legLine({ ...drive, routeGeoJson: null }, stops, false)).toEqual(straight);
    parse.mockRestore();
  });

  it('draws a Google route on the Google map', () => {
    expect(legLine(leg(googleFeature), stops, true)).toEqual(line.coordinates);
  });

  it('draws a straight stop-to-stop line for a Google route on any other map', () => {
    expect(legLine(leg(googleFeature), stops, false)).toEqual(straight);
  });

  it('keeps drawing older untagged routes on every map', () => {
    expect(legLine(leg(JSON.stringify(line)), stops, false)).toEqual(line.coordinates);
    expect(legLine(leg(JSON.stringify(line)), stops, true)).toEqual(line.coordinates);
  });

  it('falls back to a straight line without a route and to nothing without coordinates', () => {
    expect(legLine(leg(null), stops, false)).toEqual(straight);
    expect(legLine(leg('broken'), stops, false)).toEqual(straight);
    expect(legLine(leg(null), new Map(), false)).toBeNull();
  });

  it('wraps longitudes across the antimeridian so trans-Pacific legs draw the short way round', () => {
    const pacific = new Map<string, TripStopDto>([
      ['tyo', { id: 'tyo', latitude: 35.68, longitude: 139.69 } as TripStopDto],
      ['lax', { id: 'lax', latitude: 34.05, longitude: -118.24 } as TripStopDto],
    ]);
    expect(legLine(leg(null, { fromStopId: 'tyo', toStopId: 'lax', mode: 'Flight' }), pacific, false)).toEqual([
      [139.69, 35.68],
      [241.76, 34.05],
    ]);
    expect(legLine(leg(null, { fromStopId: 'lax', toStopId: 'tyo', mode: 'Flight' }), pacific, false)).toEqual([
      [-118.24, 34.05],
      [-220.31, 35.68],
    ]);
  });
});

describe('shouldRerouteGoogleLegs', () => {
  const day = (legs: TravelLegDto[]) => ({ legs });

  it('re-routes when an editor opens a day with Google legs on a non-Google map', () => {
    expect(shouldRerouteGoogleLegs(day([leg(googleFeature)]), false, false)).toBe(true);
  });

  it('does nothing on the Google map, for read-only members or without Google legs', () => {
    expect(shouldRerouteGoogleLegs(day([leg(googleFeature)]), true, false)).toBe(false);
    expect(shouldRerouteGoogleLegs(day([leg(googleFeature)]), false, true)).toBe(false);
    expect(shouldRerouteGoogleLegs(day([leg(JSON.stringify(line)), leg(null)]), false, false)).toBe(false);
    expect(shouldRerouteGoogleLegs(undefined, false, false)).toBe(false);
  });

  it('ignores legs whose times were entered by hand', () => {
    expect(shouldRerouteGoogleLegs(day([leg(googleFeature, { isManualOverride: true })]), false, false)).toBe(false);
  });
});
