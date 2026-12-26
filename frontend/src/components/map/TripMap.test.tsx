import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@/i18n';
import type { PublicConfigDto, TravelLegDto, TripStopDto } from '@/lib/types';
import { TripMap } from './TripMap';

const theme = vi.hoisted(() => ({ resolvedTheme: 'light' }));
vi.mock('@/theme/ThemeProvider', () => ({ useTheme: () => theme }));
vi.mock('@/components/ui', async (original) => ({ ...(await original<object>()), useToast: () => ({ pushToast: vi.fn() }) }));

const maps = vi.hoisted(() => {
  type Listener = (event?: unknown) => void;
  /** Like the real map, it refuses to draw until its style has arrived. */
  class FakeMap {
    static all: FakeMap[] = [];
    style: unknown;
    loaded = false;
    removed = false;
    sources = new Map<string, { data: unknown; setData: (data: unknown) => void }>();
    layers = new Set<string>();
    markers = new Set<unknown>();
    private listeners = new Map<string, Listener[]>();

    constructor(options: { style: unknown }) {
      this.style = options.style;
      FakeMap.all.push(this);
    }
    on(name: string, listener: Listener) {
      this.listeners.set(name, [...(this.listeners.get(name) ?? []), listener]);
    }
    off(name: string, listener: Listener) {
      this.listeners.set(name, (this.listeners.get(name) ?? []).filter((one) => one !== listener));
    }
    load() {
      this.loaded = true;
      for (const listener of this.listeners.get('load') ?? []) listener();
    }
    private needStyle() {
      if (!this.loaded) throw new Error('Style is not done loading.');
    }
    isStyleLoaded = () => this.loaded;
    getSource = (id: string) => this.sources.get(id);
    getLayer = (id: string) => (this.layers.has(id) ? { id } : undefined);
    addSource(id: string, { data }: { data: unknown }) {
      this.needStyle();
      const source = { data, setData: (next: unknown) => void (source.data = next) };
      this.sources.set(id, source);
    }
    addLayer({ id }: { id: string }) {
      this.needStyle();
      this.layers.add(id);
    }
    getPaintProperty = () => undefined;
    setPaintProperty = () => this.needStyle();
    getCenter = () => ({ lng: 15, lat: 48 });
    getZoom = () => 10;
    getBounds = () => ({ getWest: () => 0, getEast: () => 0, getSouth: () => 0, getNorth: () => 0 });
    getCanvas = () => ({ style: {} });
    fitBounds = vi.fn();
    easeTo = vi.fn();
    flyTo = vi.fn();
    remove() {
      this.removed = true;
    }
  }
  class Marker {
    private map?: FakeMap;
    setLngLat = () => this;
    addTo(map: FakeMap) {
      this.map = map;
      map.markers.add(this);
      return this;
    }
    remove() {
      this.map?.markers.delete(this);
      return this;
    }
  }
  class LngLatBounds {
    extend = () => this;
  }
  return { FakeMap, module: { Map: FakeMap, Marker, LngLatBounds } };
});
vi.mock('maplibre-gl', () => ({ default: maps.module, ...maps.module }));

const config = { mapProvider: 'Osm', osmTileUrl: 'https://tiles.openfreemap.org/styles/liberty' } as unknown as PublicConfigDto;
const stop = (id: string, longitude: number) => ({ id, title: id, latitude: 48.2, longitude }) as unknown as TripStopDto;
const stops = [stop('melk', 15.3), stop('krems', 15.6)];
const leg = {
  id: 'leg',
  fromStopId: 'melk',
  toStopId: 'krems',
  mode: 'Car',
  routingStatus: 'Calculated',
} as unknown as TravelLegDto;

const newestMap = () => maps.FakeMap.all[maps.FakeMap.all.length - 1];

describe('TripMap', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
    maps.FakeMap.all = [];
    theme.resolvedTheme = 'light';
  });
  afterEach(() => vi.restoreAllMocks());

  it('survives a change between light and dark and draws the route again on the new map', () => {
    const map = () => <TripMap config={config} stops={stops} legs={[leg]} categories={[]} />;
    const view = render(map());
    const lightMap = newestMap();
    act(() => lightMap.load());
    expect(lightMap.sources.size).toBeGreaterThan(0);

    theme.resolvedTheme = 'dark';
    view.rerender(map());
    const darkMap = newestMap();
    expect(darkMap).not.toBe(lightMap);
    expect(lightMap.removed).toBe(true);
    expect(darkMap.sources.size).toBe(0);

    act(() => darkMap.load());
    expect([...darkMap.sources.keys()]).toEqual([...lightMap.sources.keys()]);
    expect([...darkMap.layers]).toEqual([...lightMap.layers]);
  });

  it('puts the stops on the new map when the language changes', async () => {
    render(<TripMap config={config} stops={stops} legs={[leg]} categories={[]} />);
    const englishMap = newestMap();
    act(() => englishMap.load());
    expect(englishMap.markers.size).toBe(2);

    await act(() => i18n.changeLanguage('de'));
    expect(newestMap()).not.toBe(englishMap);
    expect(newestMap().markers.size).toBe(2);
  });
});
