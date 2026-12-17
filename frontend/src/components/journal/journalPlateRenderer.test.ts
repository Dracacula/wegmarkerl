import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { JournalTripDto } from '@/lib/types';
import type { CountriesDataset, CountryGeometry, LngLat } from '@/components/atlas/countriesData';
import {
  drawJournalMapPlate,
  drawUnderFoilPageSheet,
  prepareCanvas,
  resetJournalPlateRendererCaches,
} from './journalPlateRenderer';

interface RecordedFillText {
  text: string;
  x: number;
  y: number;
  maxWidth: number | undefined;
  textAlign: string;
  fillStyle: string;
}

interface RecordedStroke {
  strokeStyle: string;
  lineWidth: number;
}

interface RecordedFill {
  fillStyle: string;
  args: unknown[];
}

interface MockCanvasBundle {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  fillTexts: RecordedFillText[];
  strokes: RecordedStroke[];
  fills: RecordedFill[];
  arcs: Array<{ x: number; y: number; r: number }>;
  moveTos: Array<{ x: number; y: number }>;
  lineTos: Array<{ x: number; y: number }>;
  dashCalls: number[][];
  createPatternCalls: unknown[][];
}

function createMockCanvas(width = 400, height = 280): MockCanvasBundle {
  const fillTexts: RecordedFillText[] = [];
  const strokes: RecordedStroke[] = [];
  const fills: RecordedFill[] = [];
  const arcs: Array<{ x: number; y: number; r: number }> = [];
  const moveTos: Array<{ x: number; y: number }> = [];
  const lineTos: Array<{ x: number; y: number }> = [];
  const dashCalls: number[][] = [];
  const createPatternCalls: unknown[][] = [];

  const mockCtx = {
    fillStyle: '' as string | CanvasGradient | CanvasPattern,
    strokeStyle: '' as string | CanvasGradient | CanvasPattern,
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    font: '',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    save: vi.fn(),
    restore: vi.fn(),
    setTransform: vi.fn(),
    clearRect: vi.fn(),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    rect: vi.fn(),
    clip: vi.fn(),
    setLineDash: vi.fn((pattern: number[]) => {
      dashCalls.push(pattern);
    }),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn((x: number, y: number) => {
      moveTos.push({ x, y });
    }),
    lineTo: vi.fn((x: number, y: number) => {
      lineTos.push({ x, y });
    }),
    arc: vi.fn((x: number, y: number, r: number) => {
      arcs.push({ x, y, r });
    }),
    fill: vi.fn((...args: unknown[]) => {
      fills.push({ fillStyle: String(mockCtx.fillStyle), args });
    }),
    stroke: vi.fn(() => {
      strokes.push({
        strokeStyle: String(mockCtx.strokeStyle),
        lineWidth: mockCtx.lineWidth,
      });
    }),
    fillText: vi.fn((text: string, x: number, y: number, maxWidth?: number) => {
      fillTexts.push({
        text,
        x,
        y,
        maxWidth,
        textAlign: mockCtx.textAlign,
        fillStyle: String(mockCtx.fillStyle),
      });
    }),
    strokeText: vi.fn(),
    measureText: vi.fn((text: string) => ({ width: text.length * 6.5 })),
    createLinearGradient: vi.fn(() => ({
      addColorStop: vi.fn(),
    })),
    createRadialGradient: vi.fn(() => ({
      addColorStop: vi.fn(),
    })),
    createPattern: vi.fn((...args: unknown[]) => {
      createPatternCalls.push(args);
      return { kind: 'mock-pattern' };
    }),
  } as unknown as CanvasRenderingContext2D;

  const canvas = {
    width,
    height,
    clientWidth: width,
    clientHeight: height,
    getContext: vi.fn(() => mockCtx),
  } as unknown as HTMLCanvasElement;

  return {
    canvas,
    ctx: mockCtx,
    fillTexts,
    strokes,
    fills,
    arcs,
    moveTos,
    lineTos,
    dashCalls,
    createPatternCalls,
  };
}

function makeCountry(
  code: string,
  west: number,
  south: number,
  east: number,
  north: number,
  ring?: LngLat[]
): CountryGeometry {
  const outer: LngLat[] = ring ?? [
    [west, south],
    [east, south],
    [east, north],
    [west, north],
    [west, south],
  ];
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
        rings: [outer],
      },
    ],
  };
}

function makeDataset(countries: CountryGeometry[]): CountriesDataset {
  return {
    version: 1,
    source: 'test',
    countries,
    byCode: new Map(countries.map((c) => [c.code, c])),
  };
}

function makeTrip(overrides: Partial<JournalTripDto> = {}): JournalTripDto {
  return {
    tripId: overrides.tripId ?? 'trip-1',
    title: overrides.title ?? 'Alpine Rail',
    startDate: '2026-05-01',
    endDate: '2026-05-05',
    countries: overrides.countries ?? [
      { code: 'AT', state: 'Scratched', isFirstVisit: true },
    ],
    stops: overrides.stops ?? [
      {
        title: 'Salzburg',
        countryCode: 'AT',
        latitude: 47.8095,
        longitude: 13.055,
      },
      {
        title: 'Vienna',
        countryCode: 'AT',
        latitude: 48.2082,
        longitude: 16.3738,
      },
    ],
    note: '',
    imageAttachmentIds: [],
    images: [],
    canUploadPhotos: true,
  };
}

describe('drawJournalMapPlate', () => {
  beforeEach(() => {
    resetJournalPlateRendererCaches();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('draws trip countries in alternating forest green, clips distant neighbors, and draws route + stops', () => {
    const at = makeCountry('AT', 9.5, 46.3, 17.2, 49.0);
    const si = makeCountry('SI', 13.4, 45.4, 16.6, 46.9);
    const deNeighbor = makeCountry('DE', 5.9, 47.2, 15.0, 55.0);
    const auDistant = makeCountry('AU', 113.0, -43.0, 154.0, -10.0);
    const dataset = makeDataset([at, si, deNeighbor, auDistant]);

    const trip = makeTrip({
      countries: [
        { code: 'AT', state: 'Scratched', isFirstVisit: true },
        { code: 'SI', state: 'Scratched', isFirstVisit: true },
      ],
      stops: [
        { title: 'Salzburg', countryCode: 'AT', latitude: 47.81, longitude: 13.05 },
        { title: 'Ljubljana', countryCode: 'SI', latitude: 46.05, longitude: 14.51 },
      ],
    });

    const bundle = createMockCanvas(420, 300);
    drawJournalMapPlate(bundle.canvas, { dataset, trip, isDark: false });

    // Alternating light forest green fills for AT and SI.
    const greenFills = bundle.fills.filter(
      (f) => f.fillStyle === '#1B5E4B' || f.fillStyle === '#4F9A84'
    );
    expect(greenFills.map((f) => f.fillStyle)).toEqual(['#1B5E4B', '#4F9A84']);

    // Neighbor hairline stroke drawn for DE, while distant AU is culled (only 1 neighbor stroke).
    const neighborStrokes = bundle.strokes.filter(
      (s) => s.strokeStyle === 'rgb(21 34 43 / 0.16)'
    );
    expect(neighborStrokes).toHaveLength(1);

    // Trip country borders drawn with light forest border color.
    const tripBorders = bundle.strokes.filter(
      (s) => s.strokeStyle === '#174F40'
    );
    expect(tripBorders).toHaveLength(2);

    // Route casing + primary ink stroke (cross-border AT->SI renders dashed).
    expect(
      bundle.strokes.some(
        (s) => s.strokeStyle === '#15222B' && s.lineWidth === 1.75
      )
    ).toBe(true);
    expect(bundle.dashCalls).toContainEqual([5, 5]);

    // Stop circle markers + labels.
    expect(bundle.arcs).toHaveLength(2);
    expect(bundle.fillTexts.map((t) => t.text)).toEqual([
      'Salzburg',
      'Ljubljana',
    ]);
  });

  it('uses dark theme palette when isDark is true', () => {
    const at = makeCountry('AT', 9.5, 46.3, 17.2, 49.0);
    const deNeighbor = makeCountry('DE', 5.9, 47.2, 15.0, 55.0);
    const dataset = makeDataset([at, deNeighbor]);
    const bundle = createMockCanvas(400, 280);

    drawJournalMapPlate(bundle.canvas, {
      dataset,
      trip: makeTrip(),
      isDark: true,
    });

    expect(bundle.fills.some((f) => f.fillStyle === '#3DAE8B')).toBe(true);
    expect(bundle.strokes.some((s) => s.strokeStyle === '#6FCBAA')).toBe(true);
    expect(
      bundle.strokes.some((s) => s.strokeStyle === 'rgb(230 236 239 / 0.18)')
    ).toBe(true);
    expect(bundle.fills.some((f) => f.fillStyle === '#E5A94C')).toBe(true);
  });

  it('flips right-edge stop labels to textAlign=right and skips overlapping nearby labels', () => {
    const at = makeCountry('AT', 10.0, 46.5, 17.0, 49.0);
    const dataset = makeDataset([at]);

    const trip = makeTrip({
      stops: [
        { title: 'West Gate', countryCode: 'AT', latitude: 47.7, longitude: 10.2 },
        // Within ~1px of West Gate -> must be skipped to prevent overlap.
        { title: 'West Gate Cafe', countryCode: 'AT', latitude: 47.701, longitude: 10.201 },
        // Near eastern edge of the fitted view -> must flip to right-aligned.
        {
          title: 'Easternmost Observatory Point',
          countryCode: 'AT',
          latitude: 48.2,
          longitude: 16.95,
        },
      ],
    });

    const bundle = createMockCanvas(360, 240);
    drawJournalMapPlate(bundle.canvas, { dataset, trip, isDark: false });

    // All 3 stop dots are drawn, but the overlapping second label is skipped.
    expect(bundle.arcs).toHaveLength(3);
    expect(bundle.fillTexts).toHaveLength(2);
    expect(bundle.fillTexts[0].text).toBe('West Gate');
    expect(bundle.fillTexts[0].textAlign).toBe('left');
    expect(bundle.fillTexts[1].textAlign).toBe('right');
  });

  it('handles antimeridian-crossing countries (FJ, RU) safely without NaN or tearing', () => {
    const fj: CountryGeometry = {
      code: 'FJ',
      bbox: [-180, -21, 180, -12],
      mainlandBbox: [177, -20, 182, -16],
      label: [178.4, -17.8],
      polygons: [
        {
          mainland: true,
          countsForProgress: true,
          bbox: [177, -18.5, 179.9, -16.5],
          rings: [
            [
              [177, -18.5],
              [179.9, -18.5],
              [179.9, -16.5],
              [177, -16.5],
              [177, -18.5],
            ],
          ],
        },
        {
          mainland: true,
          countsForProgress: true,
          bbox: [-180, -17.5, -178.5, -16.2],
          rings: [
            [
              [-180, -17.5],
              [-178.5, -17.5],
              [-178.5, -16.2],
              [-180, -16.2],
              [-180, -17.5],
            ],
          ],
        },
      ],
    };

    const dataset = makeDataset([fj]);
    const trip = makeTrip({
      countries: [{ code: 'FJ', state: 'Scratched', isFirstVisit: true }],
      stops: [
        { title: 'Nadi', countryCode: 'FJ', latitude: -17.77, longitude: 177.44 },
        { title: 'Taveuni', countryCode: 'FJ', latitude: -16.82, longitude: -179.97 },
      ],
    });

    const bundle = createMockCanvas(400, 280);
    expect(() =>
      drawJournalMapPlate(bundle.canvas, { dataset, trip, isDark: false })
    ).not.toThrow();

    // Both stops must project inside the canvas with finite coordinates and short span,
    // and in-country FJ->FJ segment renders solid (empty dash).
    expect(bundle.arcs).toHaveLength(2);
    expect(bundle.dashCalls).toContainEqual([]);
    for (const arc of bundle.arcs) {
      expect(Number.isFinite(arc.x)).toBe(true);
      expect(Number.isFinite(arc.y)).toBe(true);
      expect(arc.x).toBeGreaterThan(0);
      expect(arc.x).toBeLessThan(400);
      expect(arc.y).toBeGreaterThan(0);
      expect(arc.y).toBeLessThan(280);
    }
    // Every projected polygon vertex must also be finite and stay near the plate.
    for (const pt of [...bundle.moveTos, ...bundle.lineTos]) {
      expect(Number.isFinite(pt.x)).toBe(true);
      expect(Number.isFinite(pt.y)).toBe(true);
    }
  });

  it('handles empty stops/unknown countries gracefully without throwing', () => {
    const dataset = makeDataset([]);
    const trip = makeTrip({
      countries: [{ code: 'XX', state: 'Scratched', isFirstVisit: true }],
      stops: [],
    });
    const bundle = createMockCanvas(320, 200);

    expect(() =>
      drawJournalMapPlate(bundle.canvas, { dataset, trip, isDark: false })
    ).not.toThrow();
    expect(bundle.arcs).toHaveLength(0);
  });
});

describe('drawUnderFoilPageSheet', () => {
  beforeEach(() => {
    resetJournalPlateRendererCaches();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      () => createMockCanvas(256, 256).ctx
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('tiles plated-gold foil pattern and renders debossed tripTitle and subtitle', () => {
    const bundle = createMockCanvas(480, 640);

    expect(() =>
      drawUnderFoilPageSheet(bundle.canvas, {
        tripTitle: 'Autumn in Kyoto and Nara',
        subtitle: 'Still under foil',
        isDark: false,
      })
    ).not.toThrow();

    expect(bundle.createPatternCalls).toHaveLength(1);
    expect(bundle.createPatternCalls[0][1]).toBe('repeat');

    // Debossed text draws highlight, shadow, and recessed ink (3 passes per line).
    const titleCalls = bundle.fillTexts.filter((t) =>
      t.text.includes('Autumn')
    );
    expect(titleCalls.length).toBeGreaterThanOrEqual(3);

    const subtitleCalls = bundle.fillTexts.filter(
      (t) => t.text === 'STILL UNDER FOIL'
    );
    expect(subtitleCalls).toHaveLength(3);
    // Highlight (+1), shadow (-0.75), base (0) produce 3 distinct Y offsets
    // and pass maxTextWidth so long single words never overflow horizontally.
    expect(new Set(subtitleCalls.map((c) => c.y)).size).toBe(3);
    expect(subtitleCalls.every((c) => c.maxWidth === 480 - 64)).toBe(true);
    expect(subtitleCalls.some((c) => c.fillStyle === 'rgba(46, 26, 2, 0.94)')).toBe(true);
  });

  it('renders cleanly in dark theme and wraps long titles without throwing', () => {
    const bundle = createMockCanvas(360, 480);

    expect(() =>
      drawUnderFoilPageSheet(bundle.canvas, {
        tripTitle:
          'A Very Long Transcontinental Railway Journey Across Central Europe',
        subtitle: 'Noch unter Folie',
        isDark: true,
      })
    ).not.toThrow();

    expect(bundle.createPatternCalls).toHaveLength(1);
    const subtitleCalls = bundle.fillTexts.filter(
      (t) => t.text === 'NOCH UNTER FOLIE'
    );
    expect(subtitleCalls).toHaveLength(3);
    expect(subtitleCalls.every((c) => c.maxWidth === 360 - 64)).toBe(true);
    expect(subtitleCalls.some((c) => c.fillStyle === 'rgba(34, 18, 0, 0.95)')).toBe(true);
  });
});

describe('prepareCanvas', () => {
  const originalDpr = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio');

  afterEach(() => {
    if (originalDpr) {
      Object.defineProperty(window, 'devicePixelRatio', originalDpr);
    } else {
      Object.defineProperty(window, 'devicePixelRatio', {
        configurable: true,
        value: 1,
      });
    }
    vi.restoreAllMocks();
  });

  it('multiplies backing store by rawDpr * renderScale and keeps logical CSS dimensions', () => {
    Object.defineProperty(window, 'devicePixelRatio', {
      configurable: true,
      value: 1.5,
    });

    const bundle = createMockCanvas(400, 280);
    const prepared = prepareCanvas(bundle.canvas, 1.75);

    expect(prepared).not.toBeNull();
    expect(prepared?.width).toBe(400);
    expect(prepared?.height).toBe(280);
    // 1.5 * 1.75 = 2.625
    expect(bundle.canvas.width).toBe(Math.round(400 * 2.625));
    expect(bundle.canvas.height).toBe(Math.round(280 * 2.625));
    expect(bundle.ctx.setTransform).toHaveBeenLastCalledWith(
      2.625,
      0,
      0,
      2.625,
      0,
      0
    );
  });

  it('clamps backingScale at 4x and treats renderScale < 1 as 1', () => {
    Object.defineProperty(window, 'devicePixelRatio', {
      configurable: true,
      value: 2,
    });

    const clampedBundle = createMockCanvas(300, 200);
    const clamped = prepareCanvas(clampedBundle.canvas, 3);
    expect(clamped?.width).toBe(300);
    expect(clamped?.height).toBe(200);
    expect(clampedBundle.canvas.width).toBe(1200);
    expect(clampedBundle.canvas.height).toBe(800);
    expect(clampedBundle.ctx.setTransform).toHaveBeenLastCalledWith(4, 0, 0, 4, 0, 0);

    const floorBundle = createMockCanvas(300, 200);
    prepareCanvas(floorBundle.canvas, 0.5);
    expect(floorBundle.canvas.width).toBe(600);
    expect(floorBundle.canvas.height).toBe(400);
    expect(floorBundle.ctx.setTransform).toHaveBeenLastCalledWith(2, 0, 0, 2, 0, 0);
  });
});
