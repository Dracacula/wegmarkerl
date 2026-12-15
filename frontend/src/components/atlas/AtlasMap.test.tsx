import { createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { api } from '@/lib/api';
import type { AtlasCountryDto, PublicConfigDto } from '@/lib/types';
import { ThemeProvider } from '@/theme/ThemeProvider';
import type { CountriesDataset, CountryGeometry } from './countriesData';
import type { AtlasStroke } from './atlasStrokes';
import { renderAtlasCanvas, resetFoilRendererCaches } from './foilRenderer';
import {
  ATLAS_BASE_COUNTRIES_SOURCE_ID,
  ATLAS_COUNTRIES_SOURCE_ID,
  ATLAS_EARNED_FILL_LAYER_ID,
  ATLAS_EARNED_LINE_LAYER_ID,
  ATLAS_PLANNED_LINE_LAYER_ID,
  ATLAS_RASTER_SOURCE_ID,
} from './atlasMapStyle';
import {
  AtlasMap,
  type AtlasMapHandle,
  type AtlasViewportSnapshot,
} from './AtlasMap';

const { MockMapLibreMap, MockAttributionControl } = vi.hoisted(() => {
  type Listener = (...args: unknown[]) => void;

  interface MockMapLayerRecord {
    layer: Record<string, unknown>;
    beforeId?: string;
  }

  class MockMapLibreMap {
    static instances: MockMapLibreMap[] = [];

    options: Record<string, unknown>;
    listeners = new Map<string, Set<Listener>>();
    sources = new Map<string, { spec: Record<string, unknown>; setData: ReturnType<typeof vi.fn> }>();
    layers = new Map<string, MockMapLayerRecord>();
    styleLayers: Array<{ id: string; type: string }> = [
      { id: 'background', type: 'background' },
      { id: 'water', type: 'fill' },
      { id: 'place-label', type: 'symbol' },
      { id: 'country-label', type: 'symbol' },
    ];
    paintProps = new Map<string, Map<string, unknown>>();
    center = { lng: 14, lat: 47 };
    zoom = 2.0;
    maxZoom = 18;

    setProjection = vi.fn();
    setStyle = vi.fn();
    fitBounds = vi.fn();
    zoomIn = vi.fn();
    zoomOut = vi.fn();
    triggerRepaint = vi.fn();
    resize = vi.fn();
    remove = vi.fn();
    addControl = vi.fn();
    removeControl = vi.fn();
    touchZoomRotate = { disableRotation: vi.fn() };
    keyboard = { disableRotation: vi.fn() };
    setMaxZoom = vi.fn((z: number) => {
      this.maxZoom = z;
    });

    constructor(options: Record<string, unknown>) {
      this.options = options;
      if (Array.isArray(options.center)) {
        this.center = { lng: options.center[0] as number, lat: options.center[1] as number };
      }
      if (typeof options.zoom === 'number') {
        this.zoom = options.zoom;
      }
      if (typeof options.maxZoom === 'number') {
        this.maxZoom = options.maxZoom;
      }
      MockMapLibreMap.instances.push(this);
    }

    on(event: string, listener: Listener) {
      let set = this.listeners.get(event);
      if (!set) {
        set = new Set();
        this.listeners.set(event, set);
      }
      set.add(listener);
      return this;
    }

    off(event: string, listener: Listener) {
      this.listeners.get(event)?.delete(listener);
      return this;
    }

    once(event: string, listener: Listener) {
      const wrapped: Listener = (...args) => {
        this.off(event, wrapped);
        listener(...args);
      };
      return this.on(event, wrapped);
    }

    emit(event: string, payload?: unknown) {
      const listeners = this.listeners.get(event);
      if (!listeners) return;
      for (const fn of Array.from(listeners)) {
        fn(payload);
      }
    }

    getStyle() {
      return { layers: this.styleLayers };
    }

    addSource = vi.fn((id: string, spec: Record<string, unknown>) => {
      const setData = vi.fn();
      this.sources.set(id, { spec, setData });
    });

    getSource(id: string) {
      return this.sources.get(id);
    }

    addLayer = vi.fn((layer: Record<string, unknown>, beforeId?: string) => {
      this.layers.set(String(layer.id), { layer, beforeId });
    });

    getLayer(id: string) {
      return this.layers.get(id)?.layer;
    }

    getPaintProperty(layerId: string, prop: string) {
      return this.paintProps.get(layerId)?.get(prop);
    }

    setPaintProperty = vi.fn((layerId: string, prop: string, val: unknown) => {
      let map = this.paintProps.get(layerId);
      if (!map) {
        map = new Map();
        this.paintProps.set(layerId, map);
      }
      map.set(prop, val);
    });

    getCenter() {
      return { ...this.center };
    }

    getZoom() {
      return this.zoom;
    }

    getMaxZoom() {
      return this.maxZoom;
    }

    getBounds() {
      return {
        getNorth: () => this.center.lat + 10,
        getSouth: () => this.center.lat - 10,
        getEast: () => this.center.lng + 10,
        getWest: () => this.center.lng - 10,
      };
    }

    project([lng, lat]: [number, number]) {
      const scale = 20 * Math.pow(2, this.zoom - 2);
      return {
        x: 400 + (lng - this.center.lng) * scale,
        y: 300 - (lat - this.center.lat) * scale,
      };
    }

    unproject([x, y]: [number, number]) {
      const scale = 20 * Math.pow(2, this.zoom - 2);
      return {
        lng: this.center.lng + (x - 400) / scale,
        lat: this.center.lat - (y - 300) / scale,
      };
    }
  }

  class MockAttributionControl {
    options: unknown;
    constructor(options: unknown) {
      this.options = options;
    }
  }

  return { MockMapLibreMap, MockAttributionControl };
});

vi.mock('maplibre-gl', () => ({
  default: {
    Map: MockMapLibreMap,
    AttributionControl: MockAttributionControl,
  },
}));

vi.mock('./foilRenderer', () => ({
  renderAtlasCanvas: vi.fn(),
  resetFoilRendererCaches: vi.fn(),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: 'en' },
  }),
}));

function makeCountry(
  code: string,
  west: number,
  south: number,
  east: number,
  north: number
): CountryGeometry {
  return {
    code,
    bbox: [west, south, east, north],
    mainlandBbox: [west, south, east, north],
    label: [(west + east) / 2, (south + north) / 2],
    polygons: [
      {
        mainland: true,
        countsForProgress: true,
        bbox: [west, south, east, north],
        rings: [
          [
            [west, south],
            [east, south],
            [east, north],
            [west, north],
            [west, south],
          ],
        ],
      },
    ],
  };
}

function makeDataset(): CountriesDataset {
  const countries = [
    makeCountry('AT', 9.5, 46.4, 17.2, 49.0),
    makeCountry('DE', 5.9, 47.3, 15.0, 55.0),
    makeCountry('IT', 6.6, 36.6, 18.5, 47.1),
    makeCountry('NZ', 166.4, -47.3, 178.6, -34.4),
  ];
  return {
    version: 1,
    source: 'test',
    countries,
    byCode: new Map(countries.map((c) => [c.code, c])),
  };
}

const SAMPLE_COUNTRIES: AtlasCountryDto[] = [
  {
    code: 'AT',
    state: 'UnderFoil',
    firstVisit: {
      tripId: 't1',
      tripTitle: 'Vienna',
      startDate: '2026-05-01',
      endDate: '2026-05-04',
    },
    availableOn: '2026-05-05',
    strokes: null,
  },
  {
    code: 'DE',
    state: 'Scratched',
    firstVisit: {
      tripId: 't2',
      tripTitle: 'Munich',
      startDate: '2025-07-01',
      endDate: '2025-07-03',
    },
    availableOn: '2025-07-04',
    strokes: null,
  },
  {
    code: 'IT',
    state: 'Planned',
    firstVisit: null,
    availableOn: null,
    strokes: null,
  },
  {
    code: 'NZ',
    state: 'UnderFoil',
    firstVisit: {
      tripId: 't3',
      tripTitle: 'Auckland',
      startDate: '2026-01-10',
      endDate: '2026-01-15',
    },
    availableOn: '2026-01-16',
    strokes: null,
  },
];

const EMPTY_STROKES = new Map<string, readonly AtlasStroke[]>();
const EMPTY_NUMBERS = new Map<string, number>();

function makePublicConfig(overrides: Partial<PublicConfigDto> = {}): PublicConfigDto {
  return {
    osmTileUrl: 'https://tiles.openfreemap.org/styles/liberty',
    osmTileAttribution: 'OpenFreeMap',
    defaultUnits: 'km',
    maxUploadMb: 25,
    weatherEnabled: false,
    defaultTemperatureUnit: 'c',
    mapProvider: 'osm',
    googleMapType: 'roadmap',
    tileMaxZoom: 19,
    ...overrides,
  };
}

describe('AtlasMap', () => {
  beforeEach(() => {
    MockMapLibreMap.instances = [];
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it('applies globe projection, disables rotate/pitch, and inserts layers before first symbol layer on vector style', () => {
    const dataset = makeDataset();
    render(
      <ThemeProvider>
        <AtlasMap
          config={makePublicConfig({
            osmTileUrl: 'https://tiles.openfreemap.org/styles/liberty',
          })}
          dataset={dataset}
          countries={SAMPLE_COUNTRIES}
          routes={[]}
          strokesByCode={EMPTY_STROKES}
          progressByCode={EMPTY_NUMBERS}
          revealingAlphaByCode={EMPTY_NUMBERS}
          locale="en"
          rubHintText="Rub here"
          reducedMotion={false}
        />
      </ThemeProvider>
    );

    expect(MockMapLibreMap.instances).toHaveLength(1);
    const map = MockMapLibreMap.instances[0];

    expect(map.options.style).toBe('https://tiles.openfreemap.org/styles/liberty');
    expect(map.options.dragRotate).toBe(false);
    expect(map.options.pitchWithRotate).toBe(false);
    expect(map.options.touchPitch).toBe(false);
    expect(map.options.maxPitch).toBe(0);
    expect(map.options.attributionControl).toBe(false);
    expect(map.touchZoomRotate.disableRotation).toHaveBeenCalledTimes(1);
    expect(map.keyboard.disableRotation).toHaveBeenCalledTimes(1);

    expect(map.addControl).toHaveBeenCalledTimes(1);
    const [attrCtrl, attrPos] = map.addControl.mock.calls[0] as [
      InstanceType<typeof MockAttributionControl>,
      string,
    ];
    expect(attrPos).toBe('top-left');
    expect(attrCtrl.options).toEqual({
      compact: true,
      customAttribution: 'OpenFreeMap',
    });

    act(() => {
      map.emit('style.load');
    });

    expect(map.setProjection).toHaveBeenCalledWith({ type: 'globe' });
    expect(map.addSource).toHaveBeenCalledWith(
      ATLAS_COUNTRIES_SOURCE_ID,
      expect.objectContaining({ type: 'geojson' })
    );

    // ATLAS_COUNTRIES_SOURCE_ID emits ONLY Scratched and Planned features (not UnderFoil/None).
    const countriesSourceSpec = map.sources.get(ATLAS_COUNTRIES_SOURCE_ID)?.spec as {
      data: { features: Array<{ properties: { code: string; state: string } }> };
    };
    expect(countriesSourceSpec.data.features.map((f) => f.properties)).toEqual([
      { code: 'DE', state: 'Scratched' },
      { code: 'IT', state: 'Planned' },
    ]);

    expect(map.layers.get(ATLAS_EARNED_FILL_LAYER_ID)?.beforeId).toBe('place-label');
    expect(map.layers.get(ATLAS_EARNED_LINE_LAYER_ID)?.beforeId).toBe('place-label');
    expect(map.layers.get(ATLAS_PLANNED_LINE_LAYER_ID)?.beforeId).toBe('place-label');
  });

  it('constructs a globe raster style with tileSize 256 for raster tile templates', () => {
    const dataset = makeDataset();
    render(
      <ThemeProvider>
        <AtlasMap
          config={makePublicConfig({
            mapProvider: 'osm',
            osmTileUrl: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
            osmTileAttribution: 'OpenStreetMap',
            tileMaxZoom: 19,
          })}
          dataset={dataset}
          countries={SAMPLE_COUNTRIES}
          routes={[]}
          strokesByCode={EMPTY_STROKES}
          progressByCode={EMPTY_NUMBERS}
          revealingAlphaByCode={EMPTY_NUMBERS}
          locale="en"
          rubHintText="Rub here"
          reducedMotion={false}
        />
      </ThemeProvider>
    );

    expect(MockMapLibreMap.instances).toHaveLength(1);
    const map = MockMapLibreMap.instances[0];
    const style = map.options.style as {
      version: number;
      projection: { type: string };
      sources: Record<string, { type: string; tileSize: number; tiles: string[] }>;
    };

    expect(style.version).toBe(8);
    expect(style.projection).toEqual({ type: 'globe' });
    expect(style.sources[ATLAS_RASTER_SOURCE_ID].type).toBe('raster');
    expect(style.sources[ATLAS_RASTER_SOURCE_ID].tileSize).toBe(256);
    expect(style.sources[ATLAS_RASTER_SOURCE_ID].tiles).toEqual([
      'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    ]);
  });

  it('switches automatically to plain outline style when primary source emits error before ready', () => {
    const dataset = makeDataset();
    const onFallbackUsed = vi.fn();

    render(
      <ThemeProvider>
        <AtlasMap
          config={makePublicConfig()}
          dataset={dataset}
          countries={SAMPLE_COUNTRIES}
          routes={[]}
          strokesByCode={EMPTY_STROKES}
          progressByCode={EMPTY_NUMBERS}
          revealingAlphaByCode={EMPTY_NUMBERS}
          locale="en"
          rubHintText="Rub here"
          reducedMotion={false}
          onFallbackUsed={onFallbackUsed}
        />
      </ThemeProvider>
    );

    const map = MockMapLibreMap.instances[0];

    act(() => {
      map.emit('error', { error: new Error('Network unreachable') });
    });

    expect(map.setStyle).toHaveBeenCalledTimes(1);
    const fallbackStyle = map.setStyle.mock.calls[0][0] as {
      version: number;
      projection: { type: string };
      sources: Record<string, { type: string }>;
    };
    expect(fallbackStyle.version).toBe(8);
    expect(fallbackStyle.projection).toEqual({ type: 'globe' });
    expect(fallbackStyle.sources[ATLAS_BASE_COUNTRIES_SOURCE_ID].type).toBe('geojson');
    expect(onFallbackUsed).toHaveBeenCalledWith(true);

    // Subsequent errors must never trigger an infinite fallback loop.
    act(() => {
      map.emit('error', { error: new Error('Secondary error') });
    });
    expect(map.setStyle).toHaveBeenCalledTimes(1);
  });

  it('switches automatically to plain outline style when primary source times out past 5 seconds', () => {
    const dataset = makeDataset();
    const onFallbackUsed = vi.fn();

    render(
      <ThemeProvider>
        <AtlasMap
          config={makePublicConfig()}
          dataset={dataset}
          countries={SAMPLE_COUNTRIES}
          routes={[]}
          strokesByCode={EMPTY_STROKES}
          progressByCode={EMPTY_NUMBERS}
          revealingAlphaByCode={EMPTY_NUMBERS}
          locale="en"
          rubHintText="Rub here"
          reducedMotion={false}
          onFallbackUsed={onFallbackUsed}
        />
      </ThemeProvider>
    );

    const map = MockMapLibreMap.instances[0];

    act(() => {
      vi.advanceTimersByTime(4999);
    });
    expect(map.setStyle).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(map.setStyle).toHaveBeenCalledTimes(1);
    const fallbackStyle = map.setStyle.mock.calls[0][0] as {
      projection: { type: string };
      sources: Record<string, { type: string }>;
    };
    expect(fallbackStyle.projection).toEqual({ type: 'globe' });
    expect(fallbackStyle.sources[ATLAS_BASE_COUNTRIES_SOURCE_ID].type).toBe('geojson');
    expect(onFallbackUsed).toHaveBeenCalledWith(true);
  });

  it('respects reducedMotion in flyToCountry fitBounds duration', () => {
    const dataset = makeDataset();
    const mapHandleRef = createRef<AtlasMapHandle>();

    const { rerender } = render(
      <ThemeProvider>
        <AtlasMap
          ref={mapHandleRef}
          config={makePublicConfig()}
          dataset={dataset}
          countries={SAMPLE_COUNTRIES}
          routes={[]}
          strokesByCode={EMPTY_STROKES}
          progressByCode={EMPTY_NUMBERS}
          revealingAlphaByCode={EMPTY_NUMBERS}
          locale="en"
          rubHintText="Rub here"
          reducedMotion={true}
        />
      </ThemeProvider>
    );

    const map = MockMapLibreMap.instances[0];
    act(() => {
      mapHandleRef.current?.flyToCountry('AT');
    });

    expect(map.fitBounds).toHaveBeenLastCalledWith(
      [
        [9.5, 46.4],
        [17.2, 49.0],
      ],
      expect.objectContaining({ duration: 0, maxZoom: 10 })
    );

    rerender(
      <ThemeProvider>
        <AtlasMap
          ref={mapHandleRef}
          config={makePublicConfig()}
          dataset={dataset}
          countries={SAMPLE_COUNTRIES}
          routes={[]}
          strokesByCode={EMPTY_STROKES}
          progressByCode={EMPTY_NUMBERS}
          revealingAlphaByCode={EMPTY_NUMBERS}
          locale="en"
          rubHintText="Rub here"
          reducedMotion={false}
        />
      </ThemeProvider>
    );

    act(() => {
      mapHandleRef.current?.flyToCountry('AT');
    });

    const lastOptions = map.fitBounds.mock.calls[1][1] as { duration: number };
    expect(lastOptions.duration).toBeGreaterThan(0);
  });

  it('culls back-hemisphere pins, detects coin hit tests, and fires onCountryClick for UnderFoil countries', () => {
    const dataset = makeDataset();
    const mapHandleRef = createRef<AtlasMapHandle>();
    const onViewportChange = vi.fn<(snapshot: AtlasViewportSnapshot) => void>();
    const onCountryClick = vi.fn();

    render(
      <ThemeProvider>
        <AtlasMap
          ref={mapHandleRef}
          config={makePublicConfig()}
          dataset={dataset}
          countries={SAMPLE_COUNTRIES}
          routes={[]}
          strokesByCode={EMPTY_STROKES}
          progressByCode={EMPTY_NUMBERS}
          revealingAlphaByCode={EMPTY_NUMBERS}
          locale="en"
          rubHintText="Rub here"
          reducedMotion={false}
          onViewportChange={onViewportChange}
          onCountryClick={onCountryClick}
        />
      </ThemeProvider>
    );

    const container = screen.getByTestId('atlas-map-container');
    Object.defineProperty(container, 'clientWidth', { value: 800, configurable: true });
    Object.defineProperty(container, 'clientHeight', { value: 600, configurable: true });
    vi.spyOn(container, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      right: 800,
      bottom: 600,
      width: 800,
      height: 600,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    const map = MockMapLibreMap.instances[0];
    map.center = { lng: 13.35, lat: 47.7 };
    map.zoom = 5.5;

    act(() => {
      map.emit('style.load');
      map.emit('render');
    });

    const lastSnapshot = onViewportChange.mock.calls.at(-1)?.[0];
    expect(lastSnapshot).toBeDefined();
    // AT is centered in front hemisphere; NZ is on the back hemisphere and must be culled.
    expect(lastSnapshot?.underFoilPins.map((p) => p.code)).toEqual(['AT']);
    expect(lastSnapshot?.stampPins.map((p) => p.code)).toEqual(['DE']);
    expect(lastSnapshot?.activeScratchableCode).toBe('AT');

    // Coin hit test at center hits Austria with canScratch = true.
    const hit = mapHandleRef.current?.hitTestCoin(400, 300, 22);
    expect(hit).not.toBeNull();
    expect(hit?.underFoilCode).toBe('AT');
    expect(hit?.canScratch).toBe(true);
    expect(hit?.radiusDeg).toBeGreaterThan(0);

    // Clicking inside Austria triggers onCountryClick('AT'); clicking Germany (Scratched) does not.
    act(() => {
      map.emit('click', { lngLat: { lng: 13.5, lat: 47.8 } });
      map.emit('click', { lngLat: { lng: 10.0, lat: 51.0 } });
    });
    expect(onCountryClick).toHaveBeenCalledTimes(1);
    expect(onCountryClick).toHaveBeenCalledWith('AT');
  });

  it('keeps the 5s watchdog armed past style.load until load, resets styleReadyRef on fallback, and removes failed provider attribution', () => {
    const dataset = makeDataset();
    const onFallbackUsed = vi.fn();

    const { rerender } = render(
      <ThemeProvider>
        <AtlasMap
          config={makePublicConfig({
            osmTileUrl: 'https://tiles.openfreemap.org/styles/liberty',
            osmTileAttribution: 'OpenFreeMap',
          })}
          dataset={dataset}
          countries={SAMPLE_COUNTRIES}
          routes={[]}
          strokesByCode={EMPTY_STROKES}
          progressByCode={EMPTY_NUMBERS}
          revealingAlphaByCode={EMPTY_NUMBERS}
          locale="en"
          rubHintText="Rub here"
          reducedMotion={false}
          onFallbackUsed={onFallbackUsed}
        />
      </ThemeProvider>
    );

    const map = MockMapLibreMap.instances[0];
    const addedCtrl = map.addControl.mock.calls[0][0];

    // style.load fires quickly (like inline raster/Google or style.json), but tiles never finish loading.
    act(() => {
      map.emit('style.load');
      vi.advanceTimersByTime(5000);
    });

    expect(map.setStyle).toHaveBeenCalledTimes(1);
    expect(map.removeControl).toHaveBeenCalledWith(addedCtrl);
    expect(onFallbackUsed).toHaveBeenCalledWith(true);

    // While fallback style is loading (before its style.load), state changes must NOT touch map sources.
    const countriesSource = map.sources.get(ATLAS_COUNTRIES_SOURCE_ID)!;
    countriesSource.setData.mockClear();
    rerender(
      <ThemeProvider>
        <AtlasMap
          config={makePublicConfig({
            osmTileUrl: 'https://tiles.openfreemap.org/styles/liberty',
            osmTileAttribution: 'OpenFreeMap',
          })}
          dataset={dataset}
          countries={SAMPLE_COUNTRIES.slice(0, 2)}
          routes={[]}
          strokesByCode={EMPTY_STROKES}
          progressByCode={EMPTY_NUMBERS}
          revealingAlphaByCode={EMPTY_NUMBERS}
          locale="en"
          rubHintText="Rub here"
          reducedMotion={false}
          onFallbackUsed={onFallbackUsed}
        />
      </ThemeProvider>
    );
    expect(countriesSource.setData).not.toHaveBeenCalled();
  });

  it('falls back on pre-load primary vector tile errors and ignores transient errors after load', () => {
    const dataset = makeDataset();

    // 1) Pre-load vector tile error after style.load -> triggers fallback.
    render(
      <ThemeProvider>
        <AtlasMap
          config={makePublicConfig()}
          dataset={dataset}
          countries={SAMPLE_COUNTRIES}
          routes={[]}
          strokesByCode={EMPTY_STROKES}
          progressByCode={EMPTY_NUMBERS}
          revealingAlphaByCode={EMPTY_NUMBERS}
          locale="en"
          rubHintText="Rub here"
          reducedMotion={false}
        />
      </ThemeProvider>
    );
    const map1 = MockMapLibreMap.instances[0];
    act(() => {
      map1.emit('style.load');
      map1.emit('error', { sourceId: 'openmaptiles', error: new Error('500') });
    });
    expect(map1.setStyle).toHaveBeenCalledTimes(1);

    // 2) Post-load transient error -> ignored (no fallback).
    render(
      <ThemeProvider>
        <AtlasMap
          config={makePublicConfig()}
          dataset={dataset}
          countries={SAMPLE_COUNTRIES}
          routes={[]}
          strokesByCode={EMPTY_STROKES}
          progressByCode={EMPTY_NUMBERS}
          revealingAlphaByCode={EMPTY_NUMBERS}
          locale="en"
          rubHintText="Rub here"
          reducedMotion={false}
        />
      </ThemeProvider>
    );
    const map2 = MockMapLibreMap.instances[1];
    act(() => {
      map2.emit('style.load');
      map2.emit('load');
      map2.emit('error', { sourceId: 'openmaptiles', error: new Error('503') });
    });
    expect(map2.setStyle).not.toHaveBeenCalled();
  });

  it('places Google AttributionControl at top-left without double-escaping ampersands', async () => {
    const viewportSpy = vi.spyOn(api.map, 'viewport').mockResolvedValue({
      copyright: 'Map data ©2026 GeoBasis & Partners',
      maxZoom: 18,
      maxZoomRects: [],
    });

    const dataset = makeDataset();
    render(
      <ThemeProvider>
        <AtlasMap
          config={makePublicConfig({ mapProvider: 'google' })}
          dataset={dataset}
          countries={SAMPLE_COUNTRIES}
          routes={[]}
          strokesByCode={EMPTY_STROKES}
          progressByCode={EMPTY_NUMBERS}
          revealingAlphaByCode={EMPTY_NUMBERS}
          locale="en"
          rubHintText="Rub here"
          reducedMotion={false}
        />
      </ThemeProvider>
    );

    const map = MockMapLibreMap.instances[0];
    act(() => {
      map.emit('load');
    });

    await act(async () => {
      vi.advanceTimersByTime(450);
      await Promise.resolve();
    });

    expect(viewportSpy).toHaveBeenCalled();
    const lastAddCall = map.addControl.mock.calls.at(-1) as [
      InstanceType<typeof MockAttributionControl>,
      string,
    ];
    expect(lastAddCall[1]).toBe('top-left');
    const opts = lastAddCall[0].options as { customAttribution: string; compact: boolean };
    expect(opts.compact).toBe(false);
    expect(opts.customAttribution).toBe('Google · Map data ©2026 GeoBasis &amp; Partners');
    expect(opts.customAttribution).not.toContain('&amp;amp;');

    viewportSpy.mockRestore();
  });

  it('rejects off-globe unproject horizon snaps in hitTestCoin and click', () => {
    const dataset = makeDataset();
    const mapHandleRef = createRef<AtlasMapHandle>();
    const onCountryClick = vi.fn();

    render(
      <ThemeProvider>
        <AtlasMap
          ref={mapHandleRef}
          config={makePublicConfig()}
          dataset={dataset}
          countries={SAMPLE_COUNTRIES}
          routes={[]}
          strokesByCode={EMPTY_STROKES}
          progressByCode={EMPTY_NUMBERS}
          revealingAlphaByCode={EMPTY_NUMBERS}
          locale="en"
          rubHintText="Rub here"
          reducedMotion={false}
          onCountryClick={onCountryClick}
        />
      </ThemeProvider>
    );

    const container = screen.getByTestId('atlas-map-container');
    Object.defineProperty(container, 'clientWidth', { value: 800, configurable: true });
    Object.defineProperty(container, 'clientHeight', { value: 600, configurable: true });
    vi.spyOn(container, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      right: 800,
      bottom: 600,
      width: 800,
      height: 600,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    const map = MockMapLibreMap.instances[0];
    map.center = { lng: 13.35, lat: 47.7 };
    map.zoom = 5.5;
    // Simulate MapLibre globe off-surface unproject snapping pixel (20, 20) onto limb inside Austria.
    map.unproject = () => ({ lng: 13.5, lat: 47.8 });

    expect(mapHandleRef.current?.hitTestCoin(20, 20, 22)).toBeNull();

    act(() => {
      map.emit('click', {
        point: { x: 20, y: 20 },
        lngLat: { lng: 13.5, lat: 47.8 },
      });
    });
    expect(onCountryClick).not.toHaveBeenCalled();
  });

  it('redraws canvas overlay without rebuilding GeoJSON or triggering MapLibre repaint on stroke/fade updates, and clears caches on unmount', () => {
    const dataset = makeDataset();
    const { rerender, unmount } = render(
      <ThemeProvider>
        <AtlasMap
          config={makePublicConfig()}
          dataset={dataset}
          countries={SAMPLE_COUNTRIES}
          routes={[]}
          strokesByCode={EMPTY_STROKES}
          progressByCode={EMPTY_NUMBERS}
          revealingAlphaByCode={EMPTY_NUMBERS}
          locale="en"
          rubHintText="Rub here"
          reducedMotion={false}
        />
      </ThemeProvider>
    );

    const map = MockMapLibreMap.instances[0];
    act(() => {
      map.emit('style.load');
    });

    const source = map.sources.get(ATLAS_COUNTRIES_SOURCE_ID)!;
    source.setData.mockClear();
    map.triggerRepaint.mockClear();
    vi.mocked(renderAtlasCanvas).mockClear();

    rerender(
      <ThemeProvider>
        <AtlasMap
          config={makePublicConfig()}
          dataset={dataset}
          countries={SAMPLE_COUNTRIES}
          routes={[]}
          strokesByCode={new Map([['AT', [{ r: 0.5, p: [[13.5, 47.5]] }]]])}
          progressByCode={new Map([['AT', 0.25]])}
          revealingAlphaByCode={new Map([['AT', 0.8]])}
          locale="en"
          rubHintText="Rub here"
          reducedMotion={false}
        />
      </ThemeProvider>
    );

    expect(source.setData).not.toHaveBeenCalled();
    expect(map.triggerRepaint).not.toHaveBeenCalled();
    expect(renderAtlasCanvas).toHaveBeenCalledTimes(1);

    unmount();
    expect(resetFoilRendererCaches).toHaveBeenCalled();
  });

  it('queues focusCountryCode until style.load fires and invokes onFocusCountryHandled', () => {
    const dataset = makeDataset();
    const onFocusCountryHandled = vi.fn();

    render(
      <ThemeProvider>
        <AtlasMap
          config={makePublicConfig()}
          dataset={dataset}
          countries={SAMPLE_COUNTRIES}
          routes={[]}
          strokesByCode={EMPTY_STROKES}
          progressByCode={EMPTY_NUMBERS}
          revealingAlphaByCode={EMPTY_NUMBERS}
          locale="en"
          rubHintText="Rub here"
          reducedMotion={false}
          focusCountryCode="AT"
          onFocusCountryHandled={onFocusCountryHandled}
        />
      </ThemeProvider>
    );

    const map = MockMapLibreMap.instances[0];
    expect(map.fitBounds).not.toHaveBeenCalled();
    expect(onFocusCountryHandled).not.toHaveBeenCalled();

    act(() => {
      map.emit('style.load');
    });

    expect(map.fitBounds).toHaveBeenCalledWith(
      [
        [9.5, 46.4],
        [17.2, 49.0],
      ],
      expect.objectContaining({ maxZoom: 10 })
    );
    expect(onFocusCountryHandled).toHaveBeenCalledTimes(1);
  });
});
