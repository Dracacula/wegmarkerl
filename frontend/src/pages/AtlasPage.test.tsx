import { forwardRef, useEffect, useImperativeHandle } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAppLocale } from '@/i18n';
import { defaultBookDocument } from '@/components/book/domain/bookDocument';
import { AuthProvider } from '@/app/AuthContext';
import { ThemeProvider } from '@/theme/ThemeProvider';
import { AppHeader, BrandMark } from '@/components/layout/Shell';
import { ToastProvider } from '@/components/ui';
import { api } from '@/lib/api';
import type {
  AtlasResponseDto,
  AuthMeDto,
  AuthStatusDto,
  JournalResponseDto,
  PublicConfigDto,
} from '@/lib/types';
import type {
  AtlasHitTestResult,
  AtlasMapHandle,
  AtlasMapProps,
  AtlasViewportSnapshot,
} from '@/components/atlas/AtlasMap';
import type { CountriesDataset, CountryGeometry } from '@/components/atlas/countriesData';
import * as countriesDataModule from '@/components/atlas/countriesData';
import * as journalPlateRenderer from '@/components/book/render/mapPlate';
import { AtlasPage } from './AtlasPage';
import { JournalPage } from './JournalPage';

const mockFlyToCountry = vi.fn();
const mockZoomIn = vi.fn();
const mockZoomOut = vi.fn();
let mockHitTestImpl: (
  clientX: number,
  clientY: number,
  coinRadiusPx: number
) => AtlasHitTestResult | null = () => null;
let mockScratchableCodes = new Set<string>(['IT']);
let mockEmitViewport = true;
let lastRenderedStrokesByCode: ReadonlyMap<string, readonly unknown[]> = new Map();

vi.mock('@/components/atlas/AtlasMap', () => ({
  AtlasMap: forwardRef<AtlasMapHandle, AtlasMapProps>(function MockAtlasMap(
    { countries, strokesByCode, focusCountryCode, onFocusCountryHandled, onViewportChange },
    ref
  ) {
    lastRenderedStrokesByCode = strokesByCode;

    useEffect(() => {
      if (focusCountryCode) {
        mockFlyToCountry(focusCountryCode);
        onFocusCountryHandled?.();
      }
    }, [focusCountryCode, onFocusCountryHandled]);

    useImperativeHandle(
      ref,
      () => ({
        flyToCountry: (code: string) => mockFlyToCountry(code),
        zoomIn: () => mockZoomIn(),
        zoomOut: () => mockZoomOut(),
        hitTestCoin: (clientX: number, clientY: number, coinRadiusPx: number) =>
          mockHitTestImpl(clientX, clientY, coinRadiusPx),
      }),
      []
    );

    useEffect(() => {
      if (!onViewportChange || !mockEmitViewport) return;

      const underFoilPins = countries
        .filter((c) => c.state === 'UnderFoil')
        .map((c, idx) => ({
          code: c.code,
          x: 240 + idx * 80,
          y: 220,
          canScratch: mockScratchableCodes.has(c.code),
          screenWidth: mockScratchableCodes.has(c.code) ? 180 : 32,
        }));

      const stampPins = countries
        .filter((c) => c.state === 'Scratched')
        .map((c, idx) => ({
          code: c.code,
          x: 320 + idx * 90,
          y: 260,
          screenWidth: 160,
        }));

      const activeScratchable =
        underFoilPins.find((pin) => pin.canScratch)?.code ?? null;

      const snapshot: AtlasViewportSnapshot = {
        width: 1000,
        height: 700,
        zoom: 4.5,
        underFoilPins,
        stampPins,
        activeScratchableCode: activeScratchable,
      };
      onViewportChange(snapshot);
    }, [countries, onViewportChange]);

    return <div data-testid="mock-atlas-map" />;
  }),
}));

const AUTH_STATUS: AuthStatusDto = {
  hasUsers: true,
  allowLocalRegistration: false,
  oidcEnabled: false,
  oidcDisplayName: 'SSO',
};

const AUTH_USER: AuthMeDto = {
  id: 'user-1',
  email: 'explorer@example.com',
  displayName: 'Explorer',
  role: 'User',
  locale: 'en',
  csrfToken: 'csrf-token',
  atlasWaiting: 0,
};

const PUBLIC_CONFIG: PublicConfigDto = {
  mapProvider: 'osm',
  osmTileUrl: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  osmTileAttribution: 'OpenStreetMap',
  defaultUnits: 'km',
  maxUploadMb: 25,
  tileMaxZoom: 19,
  googleMapType: 'roadmap',
  weatherEnabled: false,
  defaultTemperatureUnit: 'c',
};

function makeCountryGeom(
  code: string,
  bbox: [number, number, number, number]
): CountryGeometry {
  const [west, south, east, north] = bbox;
  return {
    code,
    bbox,
    mainlandBbox: bbox,
    label: [(west + east) / 2, (south + north) / 2],
    polygons: [
      {
        mainland: true,
        countsForProgress: true,
        bbox,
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
  const list = [
    makeCountryGeom('AT', [9.5, 46.4, 17.2, 49.0]),
    makeCountryGeom('IT', [6.6, 36.6, 18.5, 47.1]),
    makeCountryGeom('NO', [4.6, 57.9, 31.1, 71.2]),
    makeCountryGeom('JP', [129.4, 31.0, 145.8, 45.5]),
  ];
  return {
    version: 1,
    source: 'test',
    countries: list,
    byCode: new Map(list.map((c) => [c.code, c])),
  };
}

function makeAtlasPayload(overrides: Partial<AtlasResponseDto> = {}): AtlasResponseDto {
  return {
    countries: [
      {
        code: 'AT',
        state: 'Scratched',
        firstVisit: {
          tripId: 'trip-at-1',
          tripTitle: 'Alpine Spring',
          startDate: '2026-05-01',
          endDate: '2026-05-04',
        },
        availableOn: null,
        strokes: null,
      },
      {
        code: 'IT',
        state: 'UnderFoil',
        firstVisit: {
          tripId: 'trip-it-1',
          tripTitle: 'Dolomites Escape',
          startDate: '2026-06-10',
          endDate: '2026-06-14',
        },
        availableOn: null,
        strokes: null,
      },
      {
        code: 'NO',
        state: 'UnderFoil',
        firstVisit: {
          tripId: 'trip-no-1',
          tripTitle: 'Fjord Rail',
          startDate: '2026-07-02',
          endDate: '2026-07-09',
        },
        availableOn: null,
        strokes: null,
      },
      {
        code: 'JP',
        state: 'Planned',
        firstVisit: null,
        availableOn: '2027-04-01',
        strokes: null,
      },
    ],
    scratchedCount: 1,
    underFoilCount: 2,
    plannedCount: 1,
    routes: [],
    ...overrides,
  };
}

function makeJournalPayload(): JournalResponseDto {
  return {
    today: '2026-06-01',
    scratchedCount: 1,
    underFoilCount: 2,
    trips: [
      {
        tripId: 'trip-at-1',
        title: 'Alpine Spring',
        startDate: '2026-05-01',
        endDate: '2026-05-04',
        countries: [{ code: 'AT', state: 'Scratched', isFirstVisit: true }],
        stops: [
          { title: 'Vienna', countryCode: 'AT', latitude: 48.2, longitude: 16.37 },
          { title: 'Salzburg', countryCode: 'AT', latitude: 47.8, longitude: 13.05 },
        ],
        note: 'Fresh alpine air',
        imageAttachmentIds: [],
        images: [],
        canUploadPhotos: true,
      },
      {
        tripId: 'trip-it-1',
        title: 'Dolomites Escape',
        startDate: '2026-06-10',
        endDate: '2026-06-14',
        countries: [{ code: 'IT', state: 'UnderFoil', isFirstVisit: true }],
        stops: [{ title: 'Bolzano', countryCode: 'IT', latitude: 46.5, longitude: 11.35 }],
        note: '',
        imageAttachmentIds: [],
        images: [],
        canUploadPhotos: true,
      },
    ],
  };
}

function NonAtlasStubPage() {
  const location = useLocation();
  return (
    <div>
      <AppHeader leading={<BrandMark to="/" />} />
      <div data-testid="non-atlas-route">
        {location.pathname}
        {location.search}
      </div>
    </div>
  );
}

function renderAtlasPage(initialPath = '/atlas') {
  const testQueryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });

  return render(
    <QueryClientProvider client={testQueryClient}>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <RouterProvider
              router={createMemoryRouter(
                [
                  { path: '/', element: <NonAtlasStubPage /> },
                  { path: '/trips/:tripId', element: <NonAtlasStubPage /> },
                  { path: '/atlas', element: <AtlasPage /> },
                  { path: '/journal', element: <JournalPage /> },
                  { path: '/journal/:tripId', element: <JournalPage /> },
                  { path: '/atlas/journal', element: <JournalPage /> },
                  { path: '/atlas/journal/:tripId', element: <JournalPage /> },
                ],
                { initialEntries: [initialPath] }
              )}
            />
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

beforeAll(() => {
  if (typeof globalThis.PointerEvent === 'undefined') {
    class MockPointerEvent extends MouseEvent {
      readonly pointerId: number;
      readonly pointerType: string;

      constructor(type: string, params: PointerEventInit = {}) {
        super(type, params);
        this.pointerId = params.pointerId ?? 0;
        this.pointerType = params.pointerType ?? 'mouse';
      }
    }
    Object.defineProperty(globalThis, 'PointerEvent', {
      configurable: true,
      writable: true,
      value: MockPointerEvent,
    });
  }
});

describe('AtlasPage', () => {
  beforeEach(() => {
    setAppLocale('en');
    localStorage.clear();
    sessionStorage.clear();
    mockFlyToCountry.mockReset();
    mockZoomIn.mockReset();
    mockZoomOut.mockReset();
    mockHitTestImpl = () => null;
    mockScratchableCodes = new Set(['IT']);
    mockEmitViewport = true;
    lastRenderedStrokesByCode = new Map();

    vi.spyOn(api.auth, 'status').mockResolvedValue(AUTH_STATUS);
    vi.spyOn(api.auth, 'me').mockResolvedValue(AUTH_USER);
    vi.spyOn(api.config, 'get').mockResolvedValue(PUBLIC_CONFIG);
    vi.spyOn(api.atlas, 'journal').mockResolvedValue(makeJournalPayload());
    vi.spyOn(api.atlas, 'book').mockResolvedValue({
      documentJson: JSON.stringify(defaultBookDocument()),
      revision: 1,
      updatedAt: null,
    });
    vi.spyOn(countriesDataModule, 'loadCountriesData').mockResolvedValue(makeDataset());
    vi.spyOn(journalPlateRenderer, 'drawJournalMapPlate').mockImplementation(() => {});
    vi.spyOn(journalPlateRenderer, 'drawUnderFoilPageSheet').mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('renders separate Atlas & Journal header buttons without tab switcher, omits summary chip, and shows compact progress pill', async () => {
    vi.spyOn(api.atlas, 'get').mockResolvedValue(makeAtlasPayload());

    renderAtlasPage('/atlas');

    await waitFor(() => {
      expect(screen.getByTestId('mock-atlas-map')).toBeInTheDocument();
    });

    // Top-left floating summary chip is completely removed
    expect(screen.queryByText(/countr(y|ies) on your map/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/waiting under foil/i)).not.toBeInTheDocument();

    // No SegmentedControl switcher above map
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: 'Map' })).not.toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: 'Journal' })).not.toBeInTheDocument();

    // Compact scratch progress pill renders country name, %, and Reveal for me button
    const progressPill = screen.getByTestId('atlas-scratch-progress-pill');
    expect(progressPill).toHaveTextContent('Italy');
    expect(progressPill).toHaveTextContent('0%');
    expect(screen.getByRole('button', { name: 'Reveal for me' })).toBeInTheDocument();

    // Pulsing waiting circle for NO (not zoomed in) and coin button with count 2
    expect(screen.getByRole('button', { name: 'Fly to Norway' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', {
        name: /Scratch coin, 2 countries waiting/i,
      })
    ).toBeInTheDocument();

    // AuthContext synced underFoilCount=2 -> AppHeader Atlas toggle shows gold waiting dot, Journal button sits next to it
    await waitFor(() => {
      expect(screen.getByTestId('atlas-waiting-dot')).toBeInTheDocument();
    });
    const atlasBtn = screen.getByRole('button', {
      name: 'Atlas (2 countries waiting under foil)',
    });
    const journalBtn = screen.getByRole('button', { name: 'Journal' });
    expect(atlasBtn).toHaveTextContent('');
    expect(journalBtn).toHaveTextContent('');
    expect(atlasBtn).toHaveAttribute('aria-pressed', 'true');
    expect(atlasBtn).toHaveAttribute('aria-current', 'page');
    expect(atlasBtn).toHaveAttribute('title', 'Close Atlas');
    expect(journalBtn).toHaveAttribute('aria-pressed', 'false');
    expect(journalBtn).not.toHaveAttribute('aria-current');
  });

  it('toggles Atlas and Journal open/closed back to remembered non-atlas route or "/" fallback', async () => {
    vi.spyOn(api.atlas, 'get').mockResolvedValue(makeAtlasPayload());

    renderAtlasPage('/trips/trip-42?tab=packing');

    expect(screen.getByTestId('non-atlas-route')).toHaveTextContent('/trips/trip-42?tab=packing');

    // Open Atlas from trip page
    const atlasFromTrip = await screen.findByRole('button', { name: /^Atlas/i });
    fireEvent.click(atlasFromTrip);

    await waitFor(() => {
      expect(screen.getByTestId('mock-atlas-map')).toBeInTheDocument();
    });

    // Click Atlas while already on /atlas -> closes back to /trips/trip-42?tab=packing
    fireEvent.click(screen.getByRole('button', { name: /^Atlas/i }));
    await waitFor(() => {
      expect(screen.getByTestId('non-atlas-route')).toHaveTextContent('/trips/trip-42?tab=packing');
    });

    // Open Journal from trip page -> click Journal again -> returns to remembered route
    fireEvent.click(screen.getByRole('button', { name: 'Journal' }));
    await waitFor(() => {
      expect(screen.getByTestId('book')).toBeInTheDocument();
    });
    const journalActiveBtn = screen.getByRole('button', { name: 'Journal' });
    expect(journalActiveBtn).toHaveAttribute('aria-pressed', 'true');
    expect(journalActiveBtn).toHaveAttribute('aria-current', 'page');
    expect(journalActiveBtn).toHaveAttribute('title', 'Close Journal');
    expect(screen.getByRole('button', { name: /^Atlas/i })).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(journalActiveBtn);
    await waitFor(() => {
      expect(screen.getByTestId('non-atlas-route')).toHaveTextContent('/trips/trip-42?tab=packing');
    });
  });

  it('toggles back to "/" by default when landing directly on /atlas or /journal', async () => {
    vi.spyOn(api.atlas, 'get').mockResolvedValue(makeAtlasPayload());

    const first = renderAtlasPage('/atlas');
    await waitFor(() => {
      expect(screen.getByTestId('mock-atlas-map')).toBeInTheDocument();
    });
    fireEvent.click(await screen.findByRole('button', { name: /^Atlas/i }));
    await waitFor(() => {
      expect(screen.getByTestId('non-atlas-route')).toHaveTextContent('/');
    });
    first.unmount();
    sessionStorage.clear();

    renderAtlasPage('/journal/trip-at-1');
    await waitFor(() => {
      expect(screen.getByTestId('book')).toBeInTheDocument();
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Journal' }));
    await waitFor(() => {
      expect(screen.getByTestId('non-atlas-route')).toHaveTextContent('/');
    });
  });

  it('reveals active country optimistically via "Reveal for me" and clears AppHeader dot at 0 waiting', async () => {
    const singleWaitingPayload = makeAtlasPayload({
      countries: [
        {
          code: 'AT',
          state: 'Scratched',
          firstVisit: {
            tripId: 'trip-at-1',
            tripTitle: 'Alpine Spring',
            startDate: '2026-05-01',
            endDate: '2026-05-04',
          },
          availableOn: null,
          strokes: null,
        },
        {
          code: 'IT',
          state: 'UnderFoil',
          firstVisit: {
            tripId: 'trip-it-1',
            tripTitle: 'Dolomites Escape',
            startDate: '2026-06-10',
            endDate: '2026-06-14',
          },
          availableOn: null,
          strokes: null,
        },
      ],
      scratchedCount: 1,
      underFoilCount: 1,
      plannedCount: 0,
    });

    vi.spyOn(api.atlas, 'get').mockResolvedValue(singleWaitingPayload);
    const revealSpy = vi.spyOn(api.atlas, 'reveal').mockResolvedValue(undefined);

    renderAtlasPage('/atlas');

    await waitFor(() => {
      expect(screen.getByTestId('atlas-waiting-dot')).toBeInTheDocument();
    });

    const revealBtn = await screen.findByRole('button', { name: 'Reveal for me' });
    fireEvent.click(revealBtn);

    expect(revealSpy).toHaveBeenCalledTimes(1);
    expect(revealSpy).toHaveBeenCalledWith('IT');

    // Optimistic update: stamp appears for Italy, compact progress pill hides, header dot gone
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Open Italy in journal' })).toBeInTheDocument();
      expect(screen.queryByTestId('atlas-scratch-progress-pill')).not.toBeInTheDocument();
      expect(screen.queryByTestId('atlas-waiting-dot')).not.toBeInTheDocument();
    });
  });

  it('opens /journal/:tripId from a passport stamp and switches back to /atlas via header Atlas button', async () => {
    vi.spyOn(api.atlas, 'get').mockResolvedValue(makeAtlasPayload());

    renderAtlasPage('/atlas');

    const stampBtn = await screen.findByRole('button', {
      name: 'Open Austria in journal',
    });
    fireEvent.click(stampBtn);

    await waitFor(() => {
      expect(screen.getByTestId('book')).toBeInTheDocument();
      expect(screen.getAllByText('Alpine Spring')).not.toHaveLength(0);
    });

    // Switch back to Map via AppHeader Atlas button
    fireEvent.click(screen.getByRole('button', { name: /^Atlas/i }));

    await waitFor(() => {
      expect(screen.getByTestId('mock-atlas-map')).toBeInTheDocument();
    });
  });

  it('opens under-foil trip directly in Journal without any under-foil badge in the journal toolbar', async () => {
    vi.spyOn(api.atlas, 'get').mockResolvedValue(makeAtlasPayload());

    renderAtlasPage('/journal/trip-it-1');

    expect(await screen.findAllByText('Dolomites Escape')).not.toHaveLength(0);
    expect(
      screen.queryByRole('button', { name: /Scratch Italy on the globe/i })
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/waiting under foil/i)).not.toBeInTheDocument();
  });

  it('saves encoded strokes <= 32 KB on coin release after dragging over under-foil country', async () => {
    vi.spyOn(api.atlas, 'get').mockResolvedValue(makeAtlasPayload());
    const saveScratchSpy = vi
      .spyOn(api.atlas, 'saveScratch')
      .mockResolvedValue(undefined);

    let step = 0;
    mockHitTestImpl = () => {
      step += 1;
      return {
        lng: 11.5 + step * 0.15,
        lat: 43.2 + step * 0.08,
        underFoilCode: 'IT',
        canScratch: true,
        radiusDeg: 0.45,
      };
    };

    renderAtlasPage('/atlas');

    const coinBtn = await screen.findByRole('button', {
      name: /Scratch coin, 2 countries waiting/i,
    });

    fireEvent.pointerDown(coinBtn, {
      pointerId: 1,
      pointerType: 'mouse',
      button: 0,
      clientX: 40,
      clientY: 640,
    });
    fireEvent.pointerMove(coinBtn, {
      pointerId: 1,
      pointerType: 'mouse',
      clientX: 120,
      clientY: 500,
    });
    fireEvent.pointerMove(coinBtn, {
      pointerId: 1,
      pointerType: 'mouse',
      clientX: 160,
      clientY: 460,
    });
    fireEvent.pointerUp(coinBtn, {
      pointerId: 1,
      pointerType: 'mouse',
      clientX: 160,
      clientY: 460,
    });

    await waitFor(() => {
      expect(saveScratchSpy).toHaveBeenCalledTimes(1);
    });

    const [savedCode, encodedStrokes] = saveScratchSpy.mock.calls[0];
    expect(savedCode).toBe('IT');
    expect(typeof encodedStrokes).toBe('string');
    const byteLength = new TextEncoder().encode(encodedStrokes).length;
    expect(byteLength).toBeGreaterThan(2);
    expect(byteLength).toBeLessThanOrEqual(32768);
    expect(JSON.parse(encodedStrokes)).toHaveLength(1);
  });

  it('rolls back counts, waiting dot, and shows error toast if reveal fails', async () => {
    vi.spyOn(api.atlas, 'get').mockResolvedValue(makeAtlasPayload());
    vi.spyOn(api.atlas, 'reveal').mockRejectedValue(new Error('Network error'));

    renderAtlasPage('/atlas');

    const revealBtn = await screen.findByRole('button', { name: 'Reveal for me' });
    fireEvent.click(revealBtn);

    await waitFor(() => {
      expect(
        screen.getByText('Could not reveal country. Please try again.')
      ).toBeInTheDocument();
    });

    // Rolled back to 2 waiting under foil with header dot and coin count intact
    expect(
      screen.getByRole('button', {
        name: 'Atlas (2 countries waiting under foil)',
      })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', {
        name: /Scratch coin, 2 countries waiting/i,
      })
    ).toBeInTheDocument();
    expect(screen.getByTestId('atlas-waiting-dot')).toBeInTheDocument();
  });

  it('preserves unsaved strokes on failed reveal and does not clobber a concurrent reveal on another country', async () => {
    vi.spyOn(api.atlas, 'get').mockResolvedValue(makeAtlasPayload());
    vi.spyOn(api.atlas, 'saveScratch').mockResolvedValue(undefined);

    let rejectItaly!: (err: Error) => void;
    let resolveNorway!: () => void;

    vi.spyOn(api.atlas, 'reveal').mockImplementation((code: string) => {
      if (code === 'IT') {
        return new Promise<void>((_, reject) => {
          rejectItaly = reject;
        });
      }
      return new Promise<void>((resolve) => {
        resolveNorway = resolve;
      });
    });

    mockScratchableCodes = new Set(['IT', 'NO']);
    mockHitTestImpl = () => ({
      lng: 12.5,
      lat: 42.0,
      underFoilCode: 'IT',
      canScratch: true,
      radiusDeg: 1.4,
    });

    renderAtlasPage('/atlas');

    const coinBtn = await screen.findByRole('button', {
      name: /Scratch coin, 2 countries waiting/i,
    });

    // Scratch IT without releasing the coin (so strokes are unsaved and dirty before 2.5s throttle fires).
    fireEvent.pointerDown(coinBtn, {
      pointerId: 1,
      pointerType: 'mouse',
      button: 0,
      clientX: 40,
      clientY: 640,
    });
    fireEvent.pointerMove(coinBtn, {
      pointerId: 1,
      pointerType: 'mouse',
      clientX: 160,
      clientY: 460,
    });

    await waitFor(() => {
      const bar = screen.getByRole('progressbar', { name: 'Italy' });
      expect(Number(bar.getAttribute('aria-valuenow'))).toBeGreaterThan(0);
    });
    const progressBeforeReveal = Number(
      screen.getByRole('progressbar', { name: 'Italy' }).getAttribute('aria-valuenow')
    );

    // Reveal IT (pending, will reject)
    fireEvent.click(screen.getByRole('button', { name: 'Reveal for me' }));

    // Next scratchable country becomes NO -> reveal NO concurrently (will resolve)
    await waitFor(() => {
      expect(screen.getByRole('progressbar', { name: 'Norway' })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Reveal for me' }));

    // NO resolves first, then IT rejects
    resolveNorway();
    rejectItaly(new Error('IT reveal failed'));

    await waitFor(() => {
      expect(
        screen.getByText('Could not reveal country. Please try again.')
      ).toBeInTheDocument();
    });

    // NO stays Scratched, IT rolls back to UnderFoil (1 waiting)
    expect(
      screen.getByRole('button', {
        name: 'Atlas (1 country waiting under foil)',
      })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', {
        name: /Scratch coin, 1 country waiting/i,
      })
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open Norway in journal' })).toBeInTheDocument();

    // IT unsaved strokes and progress survived hydration without being wiped
    const restoredBar = screen.getByRole('progressbar', { name: 'Italy' });
    expect(Number(restoredBar.getAttribute('aria-valuenow'))).toBe(progressBeforeReveal);
    expect(lastRenderedStrokesByCode.get('IT')?.length).toBeGreaterThan(0);
  });

  it('resets stale viewport pins when switching Map -> Journal -> Map before remount emits a snapshot', async () => {
    vi.spyOn(api.atlas, 'get').mockResolvedValue(makeAtlasPayload());

    renderAtlasPage('/atlas');

    // Initial map mount emits pins
    expect(await screen.findByRole('button', { name: 'Fly to Norway' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open Austria in journal' })).toBeInTheDocument();

    // Leave Map -> Journal via header Journal button
    fireEvent.click(screen.getByRole('button', { name: 'Journal' }));
    await waitFor(() => {
      expect(screen.getByTestId('book')).toBeInTheDocument();
    });

    // Suppress snapshot emission on remount to verify no stale pins flash
    mockEmitViewport = false;
    fireEvent.click(screen.getByRole('button', { name: /^Atlas/i }));

    await waitFor(() => {
      expect(screen.getByTestId('mock-atlas-map')).toBeInTheDocument();
    });

    expect(screen.queryByRole('button', { name: 'Fly to Norway' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Open Austria in journal' })
    ).not.toBeInTheDocument();
  });
});
