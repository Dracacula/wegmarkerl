import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { installFakeApp, keepTripsOnPhone, removeFakeApp } from '@/test/fakeAndroidApp';
import { isTileInView, useMissingTiles } from './useMissingTiles';

const VIENNA = { getWest: () => 16.3, getEast: () => 16.45, getSouth: () => 48.15, getNorth: () => 48.25 };
const GRAZ = { getWest: () => 15.4, getEast: () => 15.5, getSouth: () => 47.0, getNorth: () => 47.1 };
const VIENNA_TILE = { z: 12, x: 2234, y: 1420 };

let connected = true;

function fakeMap() {
  const listeners = new Map<string, Set<(event: unknown) => void>>();
  const map = {
    view: VIENNA,
    setStyle: vi.fn(),
    getBounds: () => map.view,
    getZoom: () => 12,
    on: (type: string, listener: (event: unknown) => void) => listeners.set(type, (listeners.get(type) ?? new Set()).add(listener)),
    off: (type: string, listener: (event: unknown) => void) => listeners.get(type)?.delete(listener),
    fire: (type: string, event: unknown = {}) => act(() => listeners.get(type)?.forEach((listener) => listener(event))),
  };
  return map;
}

function watched() {
  const { result } = renderHook(() => useMissingTiles());
  const map = fakeMap();
  result.current.watchTiles(map as unknown as MapLibreMap);
  return { result, map };
}

const tileEvent = (canonical: object) => ({ tile: { tileID: { canonical } } });

beforeEach(() => {
  connected = false;
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => connected);
  installFakeApp({});
  keepTripsOnPhone();
});
afterEach(() => {
  removeFakeApp();
  vi.restoreAllMocks();
});

describe('isTileInView', () => {
  it('knows where a tile lies and which zoom steps are drawn', () => {
    expect(isTileInView(VIENNA_TILE, VIENNA, 12)).toBe(true);
    expect(isTileInView(VIENNA_TILE, GRAZ, 12)).toBe(false);
    expect(isTileInView(VIENNA_TILE, VIENNA, 15)).toBe(false);
  });
});

describe('useMissingTiles', () => {
  it('reports a missing tile only while it is in view', () => {
    const { result, map } = watched();
    map.fire('style.load');
    map.fire('error', tileEvent(VIENNA_TILE));
    expect(result.current.missing).toBe(true);

    map.view = GRAZ;
    map.fire('moveend');
    expect(result.current.missing).toBe(false);

    map.view = VIENNA;
    map.fire('moveend');
    expect(result.current.missing).toBe(true);
    map.fire('sourcedata', tileEvent(VIENNA_TILE));
    expect(result.current.missing).toBe(false);
  });

  it('gives the map an empty style when none could be loaded, so pins and lines stay', () => {
    const { result, map } = watched();
    map.fire('error', { error: new Error('no internet') });
    map.fire('error', { error: new Error('no internet') });
    expect(map.setStyle).toHaveBeenCalledTimes(1);
    expect(result.current.missing).toBe(true);
  });

  it('asks for a new map once the connection is back', () => {
    const { result, map } = watched();
    map.fire('error', tileEvent(VIENNA_TILE));
    expect(result.current.attempt).toBe(0);
    connected = true;
    act(() => void window.dispatchEvent(new Event('online')));
    expect(result.current).toMatchObject({ missing: false, attempt: 1 });
  });

  it('stays quiet with a connection and on a server', () => {
    const { result, map } = watched();
    connected = true;
    map.fire('error', tileEvent(VIENNA_TILE));
    connected = false;
    removeFakeApp();
    map.fire('error', tileEvent(VIENNA_TILE));
    expect(result.current.missing).toBe(false);
    expect(map.setStyle).not.toHaveBeenCalled();
  });
});
