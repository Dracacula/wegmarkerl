import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  angularRadiusForScreenPx,
  countryStampAngle,
  estimateFittedZoom,
  fitBoundsForMainland,
  formatVisitDateRange,
  getCountryName,
  globeHorizonCos,
  isBBoxPotentiallyVisible,
  isPointInCountry,
  isPointOnFrontHemisphere,
  normalizeLng180,
  usableScratchZoom,
} from './atlasMath';
import {
  clearCountriesDataCache,
  loadCountriesData,
  type CountryGeometry,
} from './countriesData';

describe('countriesData loader', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    clearCountriesDataCache();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
    clearCountriesDataCache();
  });

  it('caches /data/countries.json fetch across calls and builds byCode map', async () => {
    const payload = {
      version: 1,
      source: 'Natural Earth',
      countries: [
        {
          code: 'AT',
          bbox: [9.5, 46.3, 17.2, 49.0],
          mainlandBbox: [9.5, 46.3, 17.2, 49.0],
          label: [14.1, 47.6],
          polygons: [],
        },
      ],
    };
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify(payload), { status: 200 })
    );

    const [first, second] = await Promise.all([
      loadCountriesData(),
      loadCountriesData(),
    ]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/data/countries.json');
    expect(first).toBe(second);
    expect(first.byCode.get('AT')?.code).toBe('AT');
  });

  it('retries cleanly after a failed fetch instead of caching the rejected promise', async () => {
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    await expect(loadCountriesData()).rejects.toThrow('offline');

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ version: 1, source: 'NE', countries: [] }),
        { status: 200 }
      )
    );
    const dataset = await loadCountriesData();
    expect(dataset.version).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe('isPointOnFrontHemisphere & isBBoxPotentiallyVisible', () => {
  it('accepts Vienna when globe is centered on Central Europe and rejects its antipode', () => {
    // Vienna: ~16.37E, 48.21N. Antipode: ~-163.63W, -48.21S
    expect(isPointOnFrontHemisphere(16.37, 48.21, 12, 47)).toBe(true);
    expect(isPointOnFrontHemisphere(-163.63, -48.21, 12, 47)).toBe(false);
    expect(isPointOnFrontHemisphere(174.77, -41.29, 12, 47)).toBe(false); // Wellington
  });

  it('rejects non-finite coordinates', () => {
    expect(isPointOnFrontHemisphere(Number.NaN, 48, 12, 47)).toBe(false);
  });

  it('keeps huge countries visible when globe center is inside the bbox', () => {
    const russiaBbox: [number, number, number, number] = [27.352, 41.199, 190.222, 81.854];
    expect(isBBoxPotentiallyVisible(russiaBbox, 100, 62)).toBe(true);
    // Antimeridian side of Russia (Chukotka at -175E = 185E)
    expect(isBBoxPotentiallyVisible(russiaBbox, -175, 66)).toBe(true);
  });

  it('culls a small country on the back hemisphere', () => {
    const austriaBbox: [number, number, number, number] = [9.5, 46.3, 17.2, 49.0];
    expect(isBBoxPotentiallyVisible(austriaBbox, -165, -45)).toBe(false);
  });

  it('culls occluded back-side countries at mid-zoom (z=3.5 and z=4) using perspective horizon', () => {
    const horizonAt35 = globeHorizonCos(3.5, 47, 720);
    const horizonAt40 = globeHorizonCos(4.0, 0, 720);
    expect(horizonAt35).toBeGreaterThan(0.5);
    expect(horizonAt40).toBeGreaterThan(0.5);

    // At center (14, 47) z=3.5: Europe is visible; BR, JP, MX are behind the perspective horizon.
    expect(isPointOnFrontHemisphere(14.1, 47.6, 14, 47, horizonAt35)).toBe(true);
    expect(isPointOnFrontHemisphere(-49.1, -12.4, 14, 47, horizonAt35)).toBe(false); // BR
    expect(isPointOnFrontHemisphere(138.5, 36.2, 14, 47, horizonAt35)).toBe(false); // JP
    expect(isPointOnFrontHemisphere(-101.8, 23.7, 14, 47, horizonAt35)).toBe(false); // MX

    const jpBbox: [number, number, number, number] = [123.68, 24.27, 145.83, 45.51];
    expect(isBBoxPotentiallyVisible(jpBbox, 14, 47, horizonAt35)).toBe(false);

    // At center (0, 0) z=4: point 70 deg east is behind the ~57 deg horizon cap.
    expect(isPointOnFrontHemisphere(70, 0, 0, 0, horizonAt40)).toBe(false);
    expect(isPointOnFrontHemisphere(20, 0, 0, 0, horizonAt40)).toBe(true);
  });
});

describe('fitBoundsForMainland, estimateFittedZoom & usableScratchZoom', () => {
  it('preserves east > 180 for antimeridian-crossing mainland bboxes (RU, FJ)', () => {
    const fjMainland: [number, number, number, number] = [177.183, -20.671, 181.749, -16.126];
    expect(fitBoundsForMainland(fjMainland)).toEqual([
      [177.183, -20.671],
      [181.749, -16.126],
    ]);

    const fjZoom = estimateFittedZoom(fjMainland, 1280, 800, 80);
    expect(fjZoom).toBeGreaterThan(5.5);
    expect(fjZoom).toBeLessThan(8.5);

    const ruMainland: [number, number, number, number] = [27.352, 41.199, 190.222, 81.854];
    const ruZoom = estimateFittedZoom(ruMainland, 1280, 800, 80);
    expect(ruZoom).toBeGreaterThanOrEqual(1.2);
    expect(ruZoom).toBeLessThan(3.5);
  });

  it('clamps fitted zoom to [1.2, 10] and computes usableScratchZoom = max(1.5, fitted - 1.2)', () => {
    const microstate: [number, number, number, number] = [1.4, 42.4, 1.76, 42.65];
    expect(estimateFittedZoom(microstate, 1280, 800)).toBe(10);
    expect(usableScratchZoom(6.0)).toBeCloseTo(4.8, 5);
    expect(usableScratchZoom(2.0)).toBe(1.5);
  });
});

describe('countryStampAngle', () => {
  it('returns deterministic non-zero angles within [-4.5, 4.5] varied across countries', () => {
    const codes = ['AT', 'DE', 'IT', 'FR', 'JP', 'US', 'BR', 'NZ'];
    const angles = codes.map((c) => countryStampAngle(c));

    for (let i = 0; i < codes.length; i++) {
      expect(angles[i]).toBe(countryStampAngle(codes[i]));
      expect(angles[i]).toBeGreaterThanOrEqual(-4.5);
      expect(angles[i]).toBeLessThanOrEqual(4.5);
      expect(angles[i]).not.toBe(0);
    }

    const uniqueAngles = new Set(angles);
    expect(uniqueAngles.size).toBeGreaterThan(4);
  });
});

describe('getCountryName & formatVisitDateRange', () => {
  it('localizes country names via Intl.DisplayNames and falls back safely', () => {
    expect(getCountryName('AT', 'en')).toBe('Austria');
    expect(getCountryName('AT', 'de')).toBe('Österreich');
    expect(getCountryName('INVALID_CODE', 'en')).toBe('INVALID_CODE');
    expect(getCountryName('', 'en')).toBe('');
  });

  it('formats EN and DE date ranges cleanly without em-dashes', () => {
    const enRange = formatVisitDateRange('2026-05-01', '2026-05-04', 'en');
    expect(enRange).toBe('1 - 4 May 2026');
    expect(enRange).not.toContain('\u2014');

    const deRange = formatVisitDateRange('2026-05-01', '2026-05-04', 'de');
    expect(deRange).toBe('1. - 4. Mai 2026');
    expect(deRange).not.toContain('\u2014');

    expect(formatVisitDateRange('2026-05-01', '2026-05-01', 'en')).toBe('1 May 2026');
    expect(formatVisitDateRange('2026-05-01', null, 'de')).toBe('1. Mai 2026');
    expect(formatVisitDateRange(null, '2026-05-04', 'en')).toBe('4 May 2026');
    expect(formatVisitDateRange(null, null, 'en')).toBe('');

    const yearSpanEn = formatVisitDateRange('2025-12-28', '2026-01-03', 'en');
    expect(yearSpanEn).toContain('2025');
    expect(yearSpanEn).toContain('2026');
    expect(yearSpanEn).not.toContain('\u2014');
  });
});

describe('angularRadiusForScreenPx', () => {
  it('converts screen pixel radius into clamped geographic degrees', () => {
    // Fake projector where 1 degree = 50 pixels
    const projector = {
      project: ([lng, lat]: [number, number]) => ({ x: lng * 50, y: -lat * 50 }),
    };
    expect(angularRadiusForScreenPx(projector, 16, 48, 25)).toBeCloseTo(0.5, 4);
    expect(angularRadiusForScreenPx(projector, 16, 85, 25)).toBeCloseTo(0.5, 4);

    // Extreme zoom clamp checks
    const extremeZoomIn = {
      project: ([lng, lat]: [number, number]) => ({ x: lng * 100000, y: -lat * 100000 }),
    };
    expect(angularRadiusForScreenPx(extremeZoomIn, 0, 0, 20)).toBe(0.01);

    const extremeZoomOut = {
      project: ([lng, lat]: [number, number]) => ({ x: lng * 0.5, y: -lat * 0.5 }),
    };
    expect(angularRadiusForScreenPx(extremeZoomOut, 0, 0, 20)).toBe(15);
  });
});

describe('isPointInCountry', () => {
  const donutCountry: CountryGeometry = {
    code: 'ZA',
    bbox: [16, -35, 33, -22],
    mainlandBbox: [16, -35, 33, -22],
    label: [24, -29],
    polygons: [
      {
        mainland: true,
        countsForProgress: true,
        bbox: [16, -35, 33, -22],
        rings: [
          // Outer square
          [
            [16, -35],
            [33, -35],
            [33, -22],
            [16, -22],
            [16, -35],
          ],
          // Enclave hole (Lesotho-like)
          [
            [27, -31],
            [30, -31],
            [30, -28],
            [27, -28],
            [27, -31],
          ],
        ],
      },
    ],
  };

  it('returns true inside mainland, false inside an enclave hole, and false outside', () => {
    expect(isPointInCountry(donutCountry, 20, -30)).toBe(true);
    expect(isPointInCountry(donutCountry, 28.5, -29.5)).toBe(false);
    expect(isPointInCountry(donutCountry, 10, -30)).toBe(false);
  });

  it('normalizes +180 identically to -180 for antimeridian-split countries (RU, FJ)', () => {
    expect(normalizeLng180(180)).toBe(-180);
    expect(normalizeLng180(-180)).toBe(-180);
    expect(normalizeLng180(540)).toBe(-180);

    const antimeridianCountry: CountryGeometry = {
      code: 'FJ',
      bbox: [177, -20, 182, -16],
      mainlandBbox: [177, -20, 182, -16],
      label: [179.5, -18],
      polygons: [
        {
          mainland: true,
          countsForProgress: true,
          bbox: [177, -20, 180, -16],
          rings: [
            [
              [177, -20],
              [180, -20],
              [180, -16],
              [177, -16],
              [177, -20],
            ],
          ],
        },
        {
          mainland: true,
          countsForProgress: true,
          bbox: [-180, -20, -178, -16],
          rings: [
            [
              [-180, -20],
              [-178, -20],
              [-178, -16],
              [-180, -16],
              [-180, -20],
            ],
          ],
        },
      ],
    };

    expect(isPointInCountry(antimeridianCountry, 179.9, -16.8)).toBe(true);
    expect(isPointInCountry(antimeridianCountry, -180, -16.8)).toBe(true);
    expect(isPointInCountry(antimeridianCountry, 180, -16.8)).toBe(true);
    expect(isPointInCountry(antimeridianCountry, -179.9, -16.8)).toBe(true);
  });
});
