import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@/i18n';
import type { CategoryDto, PublicConfigDto, TravelLegDto, TripStopDto } from '@/lib/types';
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
    sources = new Map<string, { data: unknown; drawn: number; setData: (data: unknown) => void }>();
    layers = new Set<string>();
    markers = new Set<{ element: HTMLElement }>();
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
      const source = {
        data,
        drawn: 1,
        setData: (next: unknown) => {
          source.data = next;
          source.drawn++;
        },
      };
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
    readonly element: HTMLElement;
    constructor({ element }: { element: HTMLElement }) {
      this.element = element;
    }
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

const noCategories: CategoryDto[] = [];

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

  const pins = () => [...newestMap().markers].map((marker) => marker.element);

  it('keeps the pins when the page redraws, and a pin calls the newest handler', () => {
    const map = (onSelectStop: (id: string) => void) => <TripMap config={config} stops={stops} legs={[leg]} categories={noCategories} onSelectStop={onSelectStop} />;
    const older = vi.fn();
    const newer = vi.fn();
    const view = render(map(older));
    act(() => newestMap().load());
    const before = pins();

    view.rerender(map(newer));
    expect(pins()).toEqual(before);
    pins().forEach((pin, i) => expect(pin).toBe(before[i]));
    fireEvent.click(pins()[1]);
    expect(newer).toHaveBeenCalledWith('krems');
    expect(older).not.toHaveBeenCalled();
  });

  it('enlarges the picked pin only, without making the pins again', () => {
    const map = (selectedStopId: string | null) => <TripMap config={config} stops={stops} legs={[leg]} categories={noCategories} selectedStopId={selectedStopId} />;
    const view = render(map('melk'));
    act(() => newestMap().load());
    const [melk, krems] = pins();
    expect([melk.style.width, krems.style.width]).toEqual(['32px', '28px']);

    view.rerender(map('krems'));
    expect(pins()).toEqual([melk, krems]);
    expect([melk.style.width, krems.style.width]).toEqual(['28px', '32px']);
    view.rerender(map(null));
    expect([melk.style.width, krems.style.width]).toEqual(['28px', '28px']);
    expect(krems.style.boxShadow).toBe(melk.style.boxShadow);
  });

  it('draws only the highlight again when a route is pointed at', () => {
    const legs = [leg];
    const map = (highlightedLegId: string | null) => <TripMap config={config} stops={stops} legs={legs} categories={noCategories} highlightedLegId={highlightedLegId} />;
    const view = render(map(null));
    act(() => newestMap().load());
    const drawn = () => Object.fromEntries([...newestMap().sources].map(([id, source]) => [id, source.drawn]));
    const before = drawn();

    view.rerender(map('leg'));
    expect(drawn()).toEqual({ ...before, 'wegmarkerl-highlight-leg': before['wegmarkerl-highlight-leg'] + 1 });
    expect(newestMap().sources.get('wegmarkerl-highlight-leg')?.data).toMatchObject({ features: [{ properties: { id: 'leg' } }] });
  });

  describe('on a phone', () => {
    beforeEach(() => {
      vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }));
    });
    afterEach(() => vi.unstubAllGlobals());

    it('has a fullscreen button when the page can make room, and leaves the rest to the page', () => {
      const onToggle = vi.fn();
      const view = render(<TripMap config={config} stops={stops} legs={[]} categories={noCategories} />);
      expect(view.queryByRole('button', { name: 'Fullscreen map' })).toBeNull();

      view.rerender(<TripMap config={config} stops={stops} legs={[]} categories={noCategories} fullscreen={{ active: false, onToggle }} />);
      fireEvent.click(view.getByRole('button', { name: 'Fullscreen map' }));
      expect(onToggle).toHaveBeenCalledOnce();

      view.rerender(<TripMap config={config} stops={stops} legs={[]} categories={noCategories} fullscreen={{ active: true, onToggle }} />);
      expect(view.getByRole('button', { name: 'Exit fullscreen' })).toHaveAttribute('aria-pressed', 'true');
    });

    it('shows a day in the part of the map that nothing lies on, and does not move when that part changes', () => {
      const map = (covered: { top: number; bottom: number }) => (
        <TripMap config={config} stops={stops} legs={[]} categories={noCategories} covered={covered} />
      );
      const view = render(map({ top: 101, bottom: 152 }));
      act(() => newestMap().load());
      expect(newestMap().fitBounds).toHaveBeenCalledOnce();
      const { padding } = newestMap().fitBounds.mock.calls[0][1];
      expect(padding.top).toBeGreaterThanOrEqual(101);
      expect(padding.bottom).toBeGreaterThanOrEqual(152);

      view.rerender(map({ top: 49, bottom: 96 }));
      expect(newestMap().fitBounds).toHaveBeenCalledOnce();
    });
  });
});
