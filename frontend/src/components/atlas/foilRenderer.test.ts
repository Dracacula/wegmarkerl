import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AtlasStroke } from './atlasStrokes';
import type { CountriesDataset, CountryGeometry, LngLat } from './countriesData';
import {
  createFoilPatternCanvas,
  densifyRingForGlobe,
  renderAtlasCanvas,
  ringDensifySteps,
  resetFoilRendererCaches,
  type FoilRenderParams,
  type GlobeProjector,
} from './foilRenderer';

interface RecordedOp {
  op: string;
  args: unknown[];
  globalAlpha: number;
  globalCompositeOperation: string;
}

interface MockContextBundle {
  ctx: CanvasRenderingContext2D;
  ops: RecordedOp[];
}

function createMockContext(): MockContextBundle {
  const ops: RecordedOp[] = [];
  let currentAlpha = 1;
  let currentComposite = 'source-over';
  const stack: { alpha: number; composite: string }[] = [];

  const record =
    (op: string) =>
    (...args: unknown[]) => {
      ops.push({
        op,
        args,
        globalAlpha: currentAlpha,
        globalCompositeOperation: currentComposite,
      });
    };

  const mock = {
    get globalAlpha() {
      return currentAlpha;
    },
    set globalAlpha(val: number) {
      currentAlpha = val;
    },
    get globalCompositeOperation() {
      return currentComposite;
    },
    set globalCompositeOperation(val: string) {
      currentComposite = val;
    },
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    font: '',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    save: vi.fn(() => {
      stack.push({ alpha: currentAlpha, composite: currentComposite });
      ops.push({
        op: 'save',
        args: [],
        globalAlpha: currentAlpha,
        globalCompositeOperation: currentComposite,
      });
    }),
    restore: vi.fn(() => {
      const prev = stack.pop();
      if (prev) {
        currentAlpha = prev.alpha;
        currentComposite = prev.composite;
      }
      ops.push({
        op: 'restore',
        args: [],
        globalAlpha: currentAlpha,
        globalCompositeOperation: currentComposite,
      });
    }),
    setTransform: vi.fn(record('setTransform')),
    clearRect: vi.fn(record('clearRect')),
    fillRect: vi.fn(record('fillRect')),
    beginPath: vi.fn(record('beginPath')),
    closePath: vi.fn(record('closePath')),
    moveTo: vi.fn(record('moveTo')),
    lineTo: vi.fn(record('lineTo')),
    arc: vi.fn(record('arc')),
    clip: vi.fn(record('clip')),
    setLineDash: vi.fn(record('setLineDash')),
    fill: vi.fn(record('fill')),
    stroke: vi.fn(record('stroke')),
    drawImage: vi.fn(record('drawImage')),
    fillText: vi.fn(record('fillText')),
    createLinearGradient: vi.fn(() => ({
      addColorStop: vi.fn(),
    })),
    createPattern: vi.fn(() => ({
      setTransform: vi.fn(),
    })),
  } as unknown as CanvasRenderingContext2D;

  return { ctx: mock, ops };
}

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

function makeDataset(countries: CountryGeometry[]): CountriesDataset {
  const byCode = new Map<string, CountryGeometry>();
  for (const c of countries) byCode.set(c.code, c);
  return { version: 1, source: 'test', countries, byCode };
}

describe('foilRenderer', () => {
  const contextsByCanvas = new Map<HTMLCanvasElement, MockContextBundle>();
  const createdCanvases: HTMLCanvasElement[] = [];

  const austria = makeCountry('AT', 10, 46, 17, 49);
  const italy = makeCountry('IT', 10, 38, 16, 45);
  // Antipode of Europe (~170E, -42S)
  const newZealand = makeCountry('NZ', 168, -46, 178, -36);

  const europeProjector: GlobeProjector = {
    getCenter: () => ({ lng: 13, lat: 46 }),
    getZoom: () => 5,
    // Simple linear projection centered at (13, 46) onto 800x600 viewport
    project: ([lng, lat]: LngLat) => ({
      x: 400 + (lng - 13) * 20,
      y: 300 - (lat - 46) * 20,
    }),
  };

  beforeEach(() => {
    resetFoilRendererCaches();
    contextsByCanvas.clear();
    createdCanvases.length = 0;

    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      function (this: HTMLCanvasElement) {
        let bundle = contextsByCanvas.get(this);
        if (!bundle) {
          bundle = createMockContext();
          contextsByCanvas.set(this, bundle);
          createdCanvases.push(this);
        }
        return bundle.ctx;
      }
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    resetFoilRendererCaches();
  });

  function baseParams(overrides: Partial<FoilRenderParams> = {}): FoilRenderParams {
    return {
      projector: europeProjector,
      dataset: makeDataset([austria, italy, newZealand]),
      scratchedCodes: [],
      underFoilCodes: [],
      revealingAlphaByCode: new Map(),
      strokesByCode: new Map(),
      routes: [],
      isDark: false,
      focusedUnderFoilCode: null,
      countryLabelByCode: new Map([
        ['AT', 'Austria'],
        ['IT', 'Italy'],
        ['NZ', 'New Zealand'],
      ]),
      rubHintText: 'rub here',
      progressByCode: new Map(),
      scratchableCodes: new Set(),
      ...overrides,
    };
  }

  it('creates a 256x256 plated-gold pattern canvas for both light and dark modes', () => {
    const lightTile = createFoilPatternCanvas(false);
    const darkTile = createFoilPatternCanvas(true);

    expect(lightTile.width).toBe(256);
    expect(lightTile.height).toBe(256);
    expect(darkTile.width).toBe(256);
    expect(darkTile.height).toBe(256);

    const lightBundle = contextsByCanvas.get(lightTile)!;
    expect(lightBundle.ops.some((o) => o.op === 'fillRect')).toBe(true);
    expect(lightBundle.ops.some((o) => o.op === 'stroke')).toBe(true);
  });

  it('skips back-hemisphere countries completely during foil rendering', () => {
    const mainCanvas = document.createElement('canvas');
    mainCanvas.width = 800;
    mainCanvas.height = 600;

    renderAtlasCanvas(
      mainCanvas,
      baseParams({
        underFoilCodes: ['NZ'],
      })
    );

    const mainBundle = contextsByCanvas.get(mainCanvas)!;
    expect(mainBundle.ops.some((o) => o.op === 'drawImage')).toBe(false);
    expect(mainBundle.ops.some((o) => o.op === 'stroke')).toBe(false);
  });

  it('draws routes only for scratched endpoints (solid in-country, dashed cross-border/over-ocean without polygon clipping)', () => {
    const mainCanvas = document.createElement('canvas');
    mainCanvas.width = 800;
    mainCanvas.height = 600;

    // 1) Route present, but ONLY an underFoil country exists (no scratched countries):
    //    route must NOT be drawn at all.
    renderAtlasCanvas(
      mainCanvas,
      baseParams({
        scratchedCodes: [],
        underFoilCodes: ['IT'],
        routes: [
          {
            tripId: 't1',
            stops: [
              { latitude: 41.9, longitude: 12.5, countryCode: 'IT' },
              { latitude: 45.4, longitude: 12.3, countryCode: 'IT' },
            ],
          },
        ],
      })
    );

    const mainBundleOnlyFoil = contextsByCanvas.get(mainCanvas)!;
    expect(mainBundleOnlyFoil.ops.some((o) => o.op === 'clip')).toBe(false);
    expect(mainBundleOnlyFoil.ops.some((o) => o.op === 'arc')).toBe(false);

    // 2) In-country route inside scratched AT renders solid (empty dash) with no polygon clip,
    //    followed by gold foil for under-foil IT.
    mainBundleOnlyFoil.ops.length = 0;
    renderAtlasCanvas(
      mainCanvas,
      baseParams({
        scratchedCodes: ['AT'],
        underFoilCodes: ['IT'],
        routes: [
          {
            tripId: 't2',
            stops: [
              { latitude: 48.2, longitude: 16.3, countryCode: 'AT' },
              { latitude: 47.2, longitude: 11.4, countryCode: 'AT' },
            ],
          },
        ],
      })
    );

    expect(mainBundleOnlyFoil.ops.some((o) => o.op === 'clip')).toBe(false);
    const dashCallsSolid = mainBundleOnlyFoil.ops.filter((o) => o.op === 'setLineDash');
    expect(dashCallsSolid.length).toBeGreaterThan(0);
    expect(dashCallsSolid[0].args[0]).toEqual([]);
    expect(mainBundleOnlyFoil.ops.filter((o) => o.op === 'arc')).toHaveLength(2);

    // 3) Cross-border / over-ocean route between scratched AT and scratched IT renders dashed
    //    unclipped across intermediate land/sea.
    mainBundleOnlyFoil.ops.length = 0;
    renderAtlasCanvas(
      mainCanvas,
      baseParams({
        scratchedCodes: ['AT', 'IT'],
        underFoilCodes: [],
        routes: [
          {
            tripId: 't3',
            stops: [
              { latitude: 48.2, longitude: 16.3, countryCode: 'AT' },
              { latitude: 41.9, longitude: 12.5, countryCode: 'IT' },
            ],
          },
        ],
      })
    );

    expect(mainBundleOnlyFoil.ops.some((o) => o.op === 'clip')).toBe(false);
    const dashCallsCross = mainBundleOnlyFoil.ops.filter((o) => o.op === 'setLineDash');
    expect(dashCallsCross.length).toBeGreaterThan(0);
    expect((dashCallsCross[0].args[0] as number[]).length).toBe(2);
    expect(mainBundleOnlyFoil.ops.filter((o) => o.op === 'arc')).toHaveLength(2);
  });

  it('invokes destination-out on the scratch buffer when strokes exist', () => {
    const mainCanvas = document.createElement('canvas');
    mainCanvas.width = 800;
    mainCanvas.height = 600;

    const strokes: AtlasStroke[] = [
      {
        r: 0.8,
        p: [
          [12, 47.5],
          [15, 47.5],
        ],
      },
    ];

    renderAtlasCanvas(
      mainCanvas,
      baseParams({
        underFoilCodes: ['AT'],
        strokesByCode: new Map([['AT', strokes]]),
      })
    );

    // Find the scratch canvas (the non-main, non-256x256 pattern canvas, or any canvas that ran destination-out)
    const scratchBundle = createdCanvases
      .filter((c) => c !== mainCanvas)
      .map((c) => contextsByCanvas.get(c)!)
      .find((b) =>
        b.ops.some((o) => o.globalCompositeOperation === 'destination-out')
      );

    expect(scratchBundle).toBeDefined();
    expect(
      scratchBundle!.ops.some(
        (o) => o.op === 'stroke' && o.globalCompositeOperation === 'destination-out'
      )
    ).toBe(true);

    // Main canvas composited the scratch buffer with drawImage
    const mainBundle = contextsByCanvas.get(mainCanvas)!;
    expect(mainBundle.ops.some((o) => o.op === 'drawImage')).toBe(true);
  });

  it('respects reveal fade alpha, skips scratch buffer for 0-stroke countries, and renders etched hint text only when scratchable, wide enough, and < 15% progress', () => {
    const mainCanvas = document.createElement('canvas');
    mainCanvas.width = 800;
    mainCanvas.height = 600;

    // Revealing AT at alpha 0.35 (0 strokes -> fills directly on main canvas, no drawImage blit; below 0.5 -> no etched hint)
    renderAtlasCanvas(
      mainCanvas,
      baseParams({
        revealingAlphaByCode: new Map([['AT', 0.35]]),
        scratchableCodes: new Set(['AT']),
        progressByCode: new Map([['AT', 0.05]]),
      })
    );

    const mainBundle = contextsByCanvas.get(mainCanvas)!;
    expect(mainBundle.ops.some((o) => o.op === 'drawImage')).toBe(false);
    const fillOp = mainBundle.ops.find(
      (o) => o.op === 'fill' && o.args[0] === 'evenodd'
    );
    expect(fillOp).toBeDefined();
    expect(fillOp!.globalAlpha).toBeCloseTo(0.35, 3);
    expect(mainBundle.ops.some((o) => o.op === 'fillText')).toBe(false);

    // Now AT is under foil (alpha 1), scratchable, 140px wide (>= 96px), and progress is 0.05 -> etched text drawn
    mainBundle.ops.length = 0;
    renderAtlasCanvas(
      mainCanvas,
      baseParams({
        underFoilCodes: ['AT'],
        scratchableCodes: new Set(['AT']),
        progressByCode: new Map([['AT', 0.05]]),
      })
    );

    const fillTexts = mainBundle.ops
      .filter((o) => o.op === 'fillText')
      .map((o) => o.args[0]);
    expect(fillTexts).toContain('Austria');
    expect(fillTexts).toContain('rub here');

    // Progress >= 0.15 suppresses etched hint text
    mainBundle.ops.length = 0;
    renderAtlasCanvas(
      mainCanvas,
      baseParams({
        underFoilCodes: ['AT'],
        scratchableCodes: new Set(['AT']),
        progressByCode: new Map([['AT', 0.2]]),
      })
    );
    expect(mainBundle.ops.some((o) => o.op === 'fillText')).toBe(false);

    // Narrow country (< 96 px horizontal width at label) suppresses etched hint text
    const narrowNorway = makeCountry('NO', 12, 45, 14, 52); // 2 deg * 20 px = 40 px wide (< 96 px)
    mainBundle.ops.length = 0;
    renderAtlasCanvas(
      mainCanvas,
      baseParams({
        dataset: makeDataset([narrowNorway]),
        underFoilCodes: ['NO'],
        scratchableCodes: new Set(['NO']),
        progressByCode: new Map([['NO', 0]]),
        countryLabelByCode: new Map([['NO', 'Norway']]),
      })
    );
    expect(mainBundle.ops.some((o) => o.op === 'fillText')).toBe(false);
  });

  it('culls back-side countries behind the perspective horizon at z=3.5 and z=4', () => {
    const mainCanvas = document.createElement('canvas');
    mainCanvas.width = 1280;
    mainCanvas.height = 720;

    // Brazil and Japan have positive dot (~0.10-0.12) with (14, 47) so old -0.02 let them fold back,
    // but at z=3.5 the perspective horizon cos is ~0.556 so both must be culled.
    const brazil = makeCountry('BR', -55, -18, -45, -10);
    const japan = makeCountry('JP', 135, 33, 142, 39);

    const midZoomProjector: GlobeProjector = {
      getCenter: () => ({ lng: 14, lat: 47 }),
      getZoom: () => 3.5,
      // Simulate MapLibre globe foldback projecting occluded points inside the viewport!
      project: () => ({ x: 640, y: 360 }),
    };

    renderAtlasCanvas(
      mainCanvas,
      baseParams({
        projector: midZoomProjector,
        dataset: makeDataset([brazil, japan]),
        underFoilCodes: ['BR', 'JP'],
      })
    );

    const mainBundle = contextsByCanvas.get(mainCanvas)!;
    expect(mainBundle.ops.some((o) => o.op === 'fill')).toBe(false);
    expect(mainBundle.ops.some((o) => o.op === 'stroke')).toBe(false);
  });

  it('never leaks unscratched stops or legs even when a trip crosses a scratched country', () => {
    const mainCanvas = document.createElement('canvas');
    mainCanvas.width = 800;
    mainCanvas.height = 600;

    const france = makeCountry('FR', 2, 44, 7, 49);
    const switzerland = makeCountry('CH', 7, 45.8, 10.5, 47.8);
    const italyNear = makeCountry('IT', 7, 43, 12, 45.7);

    // Scenario A: CH is Scratched, FR & IT are UnderFoil.
    // A route Paris(FR) -> Milan(IT) passes geometrically through CH,
    // but neither stop is in a Scratched country -> ZERO route strokes or dots drawn!
    renderAtlasCanvas(
      mainCanvas,
      baseParams({
        dataset: makeDataset([france, switzerland, italyNear]),
        scratchedCodes: ['CH'],
        underFoilCodes: ['FR', 'IT'],
        routes: [
          {
            tripId: 'fr-it',
            stops: [
              { latitude: 48.8, longitude: 2.35, countryCode: 'FR' },
              { latitude: 45.46, longitude: 9.19, countryCode: 'IT' },
            ],
          },
        ],
      })
    );

    const mainBundle = contextsByCanvas.get(mainCanvas)!;
    expect(mainBundle.ops.some((o) => o.op === 'clip')).toBe(false);
    expect(mainBundle.ops.some((o) => o.op === 'arc')).toBe(false);

    // Scenario B: Route has a stop in CH (Scratched) and a border stop in IT (UnderFoil) right next to CH.
    // Only the CH stop dot may be drawn; the unscratched IT border stop dot and CH->IT leg must be skipped.
    mainBundle.ops.length = 0;
    renderAtlasCanvas(
      mainCanvas,
      baseParams({
        dataset: makeDataset([switzerland, italyNear]),
        scratchedCodes: ['CH'],
        underFoilCodes: ['IT'],
        routes: [
          {
            tripId: 'ch-it',
            stops: [
              { latitude: 47.37, longitude: 8.54, countryCode: 'CH' },
              { latitude: 45.75, longitude: 9.0, countryCode: 'IT' },
            ],
          },
        ],
      })
    );

    const arcs = mainBundle.ops.filter((o) => o.op === 'arc');
    expect(arcs).toHaveLength(1);
    const zurichPt = europeProjector.project([8.54, 47.37]);
    expect(arcs[0].args[0]).toBeCloseTo(zurichPt.x, 3);
    expect(arcs[0].args[1]).toBeCloseTo(zurichPt.y, 3);
  });

  it('guards foil pattern transform for occluded labels, extreme aspect ratios, high latitudes, and caches patterns per context', () => {
    class FakeDOMMatrix {
      values: number[];
      constructor(init?: number[]) {
        this.values = init ?? [1, 0, 0, 1, 0, 0];
      }
    }
    vi.stubGlobal('DOMMatrix', FakeDOMMatrix);

    const mainCanvas = document.createElement('canvas');
    mainCanvas.width = 800;
    mainCanvas.height = 600;

    // 1) Multi-polygon country whose label is on the occluded mainland (2, 47),
    //    while we view its overseas territory near (-53, 4) at z=5.
    const franceWithGuiana: CountryGeometry = {
      code: 'FR',
      bbox: [-55, 2, 10, 51],
      mainlandBbox: [-5, 41, 10, 51],
      label: [2.4, 47.2],
      polygons: [
        {
          mainland: true,
          countsForProgress: true,
          bbox: [-5, 41, 10, 51],
          rings: [
            [
              [-5, 41],
              [10, 41],
              [10, 51],
              [-5, 51],
              [-5, 41],
            ],
          ],
        },
        {
          mainland: false,
          countsForProgress: false,
          bbox: [-54, 2, -51.5, 5.5],
          rings: [
            [
              [-54, 2],
              [-51.5, 2],
              [-51.5, 5.5],
              [-54, 5.5],
              [-54, 2],
            ],
          ],
        },
      ],
    };

    const guianaProjector: GlobeProjector = {
      getCenter: () => ({ lng: -53, lat: 4 }),
      getZoom: () => 5,
      project: ([lng, lat]: LngLat) => ({
        x: 400 + (lng - -53) * 30,
        y: 300 - (lat - 4) * 30,
      }),
    };

    renderAtlasCanvas(
      mainCanvas,
      baseParams({
        projector: guianaProjector,
        dataset: makeDataset([franceWithGuiana]),
        underFoilCodes: ['FR'],
      })
    );

    const mainBundle = contextsByCanvas.get(mainCanvas)!;
    const createPatternMock = mainBundle.ctx.createPattern as ReturnType<typeof vi.fn>;
    expect(createPatternMock).toHaveBeenCalledTimes(1);
    const patternObj = createPatternMock.mock.results[0].value as {
      setTransform: ReturnType<typeof vi.fn>;
    };
    expect(patternObj.setTransform).toHaveBeenCalledTimes(1);
    const [a, b, c, d] = (patternObj.setTransform.mock.calls[0][0] as FakeDOMMatrix).values;
    expect(a * d - b * c).toBeLessThan(0);

    // 2) Rendering a second country on the same context reuses the cached CanvasPattern.
    renderAtlasCanvas(
      mainCanvas,
      baseParams({
        projector: europeProjector,
        dataset: makeDataset([austria, italy]),
        underFoilCodes: ['AT', 'IT'],
      })
    );
    expect(createPatternMock).toHaveBeenCalledTimes(1);

    // 3) High-latitude country (lblLat >= 85) flips north step safely without collapsing pNorth onto pOrigin.
    const arcticCountry = makeCountry('AR', 10, 82, 20, 88);
    const arcticProjector: GlobeProjector = {
      getCenter: () => ({ lng: 15, lat: 85 }),
      getZoom: () => 5,
      project: ([lng, lat]: LngLat) => ({
        x: 400 + (lng - 15) * 30 * Math.cos(85 * (Math.PI / 180)),
        y: 300 - (lat - 85) * 30,
      }),
    };
    patternObj.setTransform.mockClear();
    renderAtlasCanvas(
      mainCanvas,
      baseParams({
        projector: arcticProjector,
        dataset: makeDataset([arcticCountry]),
        underFoilCodes: ['AR'],
      })
    );
    expect(patternObj.setTransform).toHaveBeenCalledTimes(1);
    const [aa, ab, ac, ad] = (patternObj.setTransform.mock.calls[0][0] as FakeDOMMatrix).values;
    expect(aa * ad - ab * ac).toBeLessThan(0);

    // 4) Degenerate mirrored projection (det > 0) resets pattern cleanly to identity DOMMatrix.
    const mirroredProjector: GlobeProjector = {
      getCenter: () => ({ lng: 13, lat: 46 }),
      getZoom: () => 5,
      project: ([lng, lat]: LngLat) => ({
        x: 400 + (lng - 13) * 20,
        y: 300 + (lat - 46) * 20, // flipped Y -> det > 0
      }),
    };
    patternObj.setTransform.mockClear();
    renderAtlasCanvas(
      mainCanvas,
      baseParams({
        projector: mirroredProjector,
        dataset: makeDataset([austria]),
        underFoilCodes: ['AT'],
      })
    );
    expect(patternObj.setTransform).toHaveBeenCalledTimes(1);
    expect((patternObj.setTransform.mock.calls[0][0] as FakeDOMMatrix).values).toEqual([
      1, 0, 0, 1, 0, 0,
    ]);

    vi.unstubAllGlobals();
  });

  it('handles antipodal route stops without producing NaN coordinates', () => {
    const mainCanvas = document.createElement('canvas');
    mainCanvas.width = 800;
    mainCanvas.height = 600;

    renderAtlasCanvas(
      mainCanvas,
      baseParams({
        scratchedCodes: ['AT', 'NZ'],
        routes: [
          {
            tripId: 'antipode',
            stops: [
              { latitude: 47, longitude: 14, countryCode: 'AT' },
              { latitude: -47, longitude: -166, countryCode: 'NZ' },
            ],
          },
        ],
      })
    );

    const mainBundle = contextsByCanvas.get(mainCanvas)!;
    for (const op of mainBundle.ops) {
      if (op.op === 'moveTo' || op.op === 'lineTo' || op.op === 'arc') {
        expect(Number.isFinite(op.args[0] as number)).toBe(true);
        expect(Number.isFinite(op.args[1] as number)).toBe(true);
      }
    }
  });

  describe('globe border alignment', () => {
    it('subdivides long edges along the Mercator line that MapLibre renders', () => {
      const ring: LngLat[] = [
        [-20, 49],
        [20, 49],
        [20, 0],
        [20, 60],
        [-20, 49],
      ];
      const dense = densifyRingForGlobe(ring, { maxStepDeg: 5, minStepDeg: 0 });

      // Original vertices survive in order.
      let cursor = 0;
      for (const vertex of ring) {
        cursor = dense.indexOf(vertex, cursor);
        expect(cursor).toBeGreaterThanOrEqual(0);
      }

      // No remaining edge exceeds the step.
      for (let i = 1; i < dense.length; i++) {
        const span = Math.max(
          Math.abs(dense[i][0] - dense[i - 1][0]),
          Math.abs(dense[i][1] - dense[i - 1][1])
        );
        expect(span).toBeLessThanOrEqual(5 + 1e-9);
      }

      // A border along a parallel stays exactly on that parallel (not a great circle).
      const parallel = dense.slice(0, dense.indexOf(ring[1]) + 1);
      expect(parallel.length).toBe(9);
      for (const pt of parallel) expect(pt[1]).toBe(49);

      // A meridian edge from 0 to 60 N is sampled evenly in Mercator y: its midpoint
      // sits at 35.26 N, not at the linear 30 N.
      const meridian = dense.slice(dense.indexOf(ring[2]), dense.indexOf(ring[3]) + 1);
      const mid = meridian[(meridian.length - 1) / 2];
      expect(mid[0]).toBe(20);
      expect(mid[1]).toBeCloseTo(35.264, 2);
    });

    it('drops sub-pixel vertices but keeps ring closure, tiny islands, and antimeridian edges intact', () => {
      const detailed: LngLat[] = [
        [0, 0],
        [0.001, 0],
        [0.002, 0.001],
        [1, 0],
        [1.0005, 0.0005],
        [1, 1],
        [0, 1],
        [0, 0],
      ];
      const thinned = densifyRingForGlobe(detailed, {
        maxStepDeg: Number.POSITIVE_INFINITY,
        minStepDeg: 0.05,
      });
      expect(thinned).toEqual([
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
        [0, 0],
      ]);

      const island: LngLat[] = [
        [5, 5],
        [5.001, 5],
        [5.001, 5.001],
        [5, 5],
      ];
      expect(
        densifyRingForGlobe(island, { maxStepDeg: 5, minStepDeg: 0.05 })
      ).toBe(island);

      const wrap: LngLat[] = [
        [-179, 10],
        [179, 10],
        [179, 11],
        [-179, 10],
      ];
      const wrapped = densifyRingForGlobe(wrap, { maxStepDeg: 5, minStepDeg: 0 });
      expect(wrapped[0]).toBe(wrap[0]);
      expect(wrapped[1]).toBe(wrap[1]);

      const untouched: LngLat[] = [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 0],
      ];
      expect(densifyRingForGlobe(untouched, { maxStepDeg: 5, minStepDeg: 0 })).toBe(
        untouched
      );
      expect(densifyRingForGlobe([], { maxStepDeg: 5, minStepDeg: 0 })).toEqual([]);
    });

    it('tightens thresholds with zoom and latitude and disables subdivision off the globe', () => {
      const world = ringDensifySteps(2, 0);
      const close = ringDensifySteps(7, 0);
      const north = ringDensifySteps(2, 60);

      expect(close.maxStepDeg).toBeLessThan(world.maxStepDeg);
      expect(close.minStepDeg).toBeLessThan(world.minStepDeg);
      expect(north.maxStepDeg).toBeLessThan(world.maxStepDeg);
      // Worst-case chord sag stays sub-pixel: R * (1 - cos(step / 2)) <= 0.25 px.
      for (const [zoom, steps] of [
        [2, world],
        [7, close],
      ] as const) {
        const radius = (512 * 2 ** zoom) / (2 * Math.PI);
        const half = (steps.maxStepDeg * Math.PI) / 360;
        expect(radius * (1 - Math.cos(half))).toBeLessThanOrEqual(0.2501);
      }

      const flat = ringDensifySteps(7, 0, false);
      expect(flat.maxStepDeg).toBe(Number.POSITIVE_INFINITY);
      expect(Number.isFinite(ringDensifySteps(Number.NaN, Number.NaN).maxStepDeg)).toBe(
        true
      );
    });

    it('traces the foil along the curved projection instead of a straight chord', () => {
      const wide = makeCountry('WD', -20, 40, 20, 50);
      // Parallels bow downward away from the center meridian, like on a globe.
      const curvedProjector: GlobeProjector = {
        getCenter: () => ({ lng: 0, lat: 45 }),
        getZoom: () => 2,
        project: ([lng, lat]: LngLat) => ({
          x: 400 + lng * 5,
          y: 300 - (lat - 45) * 5 + lng * lng * 0.02,
        }),
      };
      const mainCanvas = document.createElement('canvas');
      mainCanvas.width = 800;
      mainCanvas.height = 600;

      renderAtlasCanvas(
        mainCanvas,
        baseParams({
          projector: curvedProjector,
          dataset: makeDataset([wide]),
          underFoilCodes: ['WD'],
        })
      );

      const ops = contextsByCanvas.get(mainCanvas)!.ops;
      const points = ops
        .filter((o) => o.op === 'moveTo' || o.op === 'lineTo')
        .map((o) => ({ x: o.args[0] as number, y: o.args[1] as number }));

      // A straight chord between the south corners (y = 333) would pass (400, 333);
      // the true border dips to y = 325 at the center meridian.
      expect(points.some((p) => Math.abs(p.x - 400) < 1 && Math.abs(p.y - 325) < 0.5)).toBe(
        true
      );
      expect(points.some((p) => Math.abs(p.x - 400) < 1 && Math.abs(p.y - 275) < 0.5)).toBe(
        true
      );
      expect(points.some((p) => Math.abs(p.x - 400) < 1 && Math.abs(p.y - 333) < 2)).toBe(
        false
      );
    });

    describe('canvas backing store', () => {
      const originalDpr = window.devicePixelRatio;

      function sizedCanvas(cssWidth: number, cssHeight: number): HTMLCanvasElement {
        const canvas = document.createElement('canvas');
        Object.defineProperty(canvas, 'clientWidth', { value: cssWidth, configurable: true });
        Object.defineProperty(canvas, 'clientHeight', {
          value: cssHeight,
          configurable: true,
        });
        return canvas;
      }

      function lastTransform(canvas: HTMLCanvasElement): unknown[] {
        const transforms = contextsByCanvas
          .get(canvas)!
          .ops.filter((o) => o.op === 'setTransform');
        return transforms[transforms.length - 1].args;
      }

      beforeEach(() => {
        Object.defineProperty(window, 'devicePixelRatio', {
          value: 1.5,
          configurable: true,
        });
      });

      afterEach(() => {
        Object.defineProperty(window, 'devicePixelRatio', {
          value: originalDpr,
          configurable: true,
        });
      });

      it('adopts the MapLibre canvas size and scales CSS px per axis', () => {
        const canvas = sizedCanvas(801, 601);
        renderAtlasCanvas(
          canvas,
          baseParams({
            projector: {
              ...europeProjector,
              // MapLibre clamped its pixel ratio below the device ratio.
              getCanvas: () => ({ width: 1001, height: 751 }),
            },
          })
        );

        expect(canvas.width).toBe(1001);
        expect(canvas.height).toBe(751);
        expect(lastTransform(canvas)).toEqual([1001 / 801, 0, 0, 751 / 601, 0, 0]);
      });

      it('floors like MapLibre when the map canvas is unavailable or empty', () => {
        const projectors: GlobeProjector[] = [
          europeProjector,
          { ...europeProjector, getCanvas: () => null },
          { ...europeProjector, getCanvas: () => ({ width: 0, height: 0 }) },
        ];
        for (const projector of projectors) {
          const canvas = sizedCanvas(801, 601);
          renderAtlasCanvas(canvas, baseParams({ projector }));

          // 801 * 1.5 = 1201.5 and 601 * 1.5 = 901.5: MapLibre floors, never rounds up.
          expect(canvas.width).toBe(1201);
          expect(canvas.height).toBe(901);
          expect(lastTransform(canvas)).toEqual([1201 / 801, 0, 0, 901 / 601, 0, 0]);
        }
      });
    });
  });
});
