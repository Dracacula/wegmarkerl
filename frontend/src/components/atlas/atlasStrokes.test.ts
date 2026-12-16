import { describe, expect, it } from 'vitest';
import {
  REVEAL_PROGRESS_THRESHOLD,
  applySegmentToMaskTracker,
  buildMainlandMask,
  computeMainlandProgress,
  createMaskProgressTracker,
  decodeStrokes,
  encodeStrokesWithinCap,
  evaluateMaskProgress,
  type AtlasStroke,
} from './atlasStrokes';
import type { CountryGeometry } from './countriesData';

function rectRing(
  west: number,
  south: number,
  east: number,
  north: number
): [number, number][] {
  return [
    [west, south],
    [east, south],
    [east, north],
    [west, north],
    [west, south],
  ];
}

describe('stroke codec (encodeStrokesWithinCap / decodeStrokes)', () => {
  it('round-trips valid strokes with 3-decimal rounding and consecutive deduplication', () => {
    const strokes: AtlasStroke[] = [
      {
        r: 1.23456,
        p: [
          [16.37381, 48.20817],
          [16.37384, 48.20819], // rounds to identical [16.374, 48.208], deduplicated
          [16.5, 48.3],
        ],
      },
      {
        r: 0.75,
        p: [[14.285, 48.306]],
      },
    ];

    const encoded = encodeStrokesWithinCap(strokes);
    const decoded = decodeStrokes(encoded);

    expect(decoded).toEqual([
      {
        r: 1.235,
        p: [
          [16.374, 48.208],
          [16.5, 48.3],
        ],
      },
      {
        r: 0.75,
        p: [[14.285, 48.306]],
      },
    ]);
  });

  it('ignores malformed, null, empty, or non-finite input cleanly', () => {
    expect(decodeStrokes(null)).toEqual([]);
    expect(decodeStrokes(undefined)).toEqual([]);
    expect(decodeStrokes('')).toEqual([]);
    expect(decodeStrokes('{bad json')).toEqual([]);
    expect(decodeStrokes('{"not":"array"}')).toEqual([]);
    expect(
      decodeStrokes(
        JSON.stringify([
          'bad',
          [-1, 10, 20], // non-positive radius
          [0, 10, 20],
          [1, 'x', 20], // bad coord
          [1, 10, 95], // out-of-range lat
          [1.5, 16.3, 48.2], // valid
        ])
      )
    ).toEqual([{ r: 1.5, p: [[16.3, 48.2]] }]);
  });

  it('keeps 10,000 raw polyline points strictly within 32,768 UTF-8 bytes and decodable', () => {
    const encoder = new TextEncoder();
    const hugePolyline: [number, number][] = [];
    for (let i = 0; i < 10_000; i++) {
      const lon = -10 + (i / 10_000) * 20;
      const lat = 45 + Math.sin(i * 0.05) * 2.5;
      hugePolyline.push([lon, lat]);
    }

    const encoded = encodeStrokesWithinCap([{ r: 0.8, p: hugePolyline }], 32768);
    expect(encoder.encode(encoded).length).toBeLessThanOrEqual(32768);

    const decoded = decodeStrokes(encoded);
    expect(decoded.length).toBe(1);
    expect(decoded[0].p.length).toBeGreaterThan(2);
    // Endpoints remain preserved by RDP
    expect(decoded[0].p[0][0]).toBeCloseTo(-10, 2);
    expect(decoded[0].p[decoded[0].p.length - 1][0]).toBeCloseTo(10, 2);
  });

  it('caps thousands of tiny single-dot strokes strictly within maxBytes', () => {
    const encoder = new TextEncoder();
    const manyDots: AtlasStroke[] = [];
    for (let i = 0; i < 4000; i++) {
      manyDots.push({
        r: 0.5,
        p: [[(i % 100) * 0.1, Math.floor(i / 100) * 0.1]],
      });
    }

    const encoded = encodeStrokesWithinCap(manyDots, 32768);
    expect(encoder.encode(encoded).length).toBeLessThanOrEqual(32768);
    const decoded = decodeStrokes(encoded);
    expect(decoded.length).toBeGreaterThan(500);
  });

  it('clamps huge radii, normalizes unwrapped longitudes, rejects invalid lat, and guards non-finite maxBytes', () => {
    const encoded = encodeStrokesWithinCap([
      { r: 1e306, p: [[376.37, 48.2], [16.5, 95], [16.5, -95], [Number.NaN, 48]] },
      { r: 1, p: [[1e306, 48]] },
    ]);
    expect(encoded).not.toContain('null');
    const decoded = decodeStrokes(encoded);
    expect(decoded).toHaveLength(2);
    expect(decoded[0].r).toBe(180);
    expect(decoded[0].p).toEqual([[16.37, 48.2]]);
    expect(decoded[1].p[0][0]).toBeGreaterThanOrEqual(-180);
    expect(decoded[1].p[0][0]).toBeLessThanOrEqual(180);

    expect(encodeStrokesWithinCap([{ r: 1, p: [[16, 48]] }], Number.NaN)).toBe('[]');
    expect(encodeStrokesWithinCap([{ r: 1, p: [[16, 48]] }], 1)).toBe('[]');
  });

  it('decimates a single huge zig-zag polyline without wiping 1,500 prior short strokes', () => {
    const encoder = new TextEncoder();
    const strokes: AtlasStroke[] = [];
    for (let i = 0; i < 1500; i++) {
      strokes.push({
        r: 0.5,
        p: [[-110 + (i % 50) * 0.2, 35 + Math.floor(i / 50) * 0.2]],
      });
    }
    const zigzag: [number, number][] = [];
    for (let i = 0; i < 2500; i++) {
      zigzag.push([-110.123 + i * 0.003, 35.123 + (i % 2 === 0 ? 2.111 : -2.111)]);
    }
    strokes.push({ r: 0.5, p: zigzag });

    const encoded = encodeStrokesWithinCap(strokes, 32768);
    expect(encoder.encode(encoded).length).toBeLessThanOrEqual(32768);
    const decoded = decodeStrokes(encoded);
    // All 1,500 prior valid strokes plus the decimated zig-zag survive.
    expect(decoded.length).toBeGreaterThanOrEqual(1400);
  });
});

describe('computeMainlandProgress (mainland-only 95% threshold & holes)', () => {
  const usLikeCountry: CountryGeometry = {
    code: 'US',
    bbox: [-160, 19, -67, 49],
    mainlandBbox: [-120, 30, -80, 46],
    label: [-100, 38],
    polygons: [
      {
        mainland: true,
        countsForProgress: true,
        bbox: [-120, 30, -80, 46],
        rings: [rectRing(-120, 30, -80, 46)],
      },
      {
        // Far Hawaii island: excluded from progress!
        mainland: false,
        countsForProgress: false,
        bbox: [-160, 19, -154, 22],
        rings: [rectRing(-160, 19, -154, 22)],
      },
    ],
  };

  it('reaches >= 95% when mainland is rubbed while Hawaii is untouched, and stays 0% when only Hawaii is rubbed', () => {
    const hawaiiOnlyStroke: AtlasStroke[] = [
      {
        r: 5,
        p: [
          [-160, 20.5],
          [-154, 20.5],
        ],
      },
    ];
    expect(computeMainlandProgress(usLikeCountry, hawaiiOnlyStroke)).toBe(0);

    // Sweeping horizontal bands across the contiguous mainland [-120..-80, 30..46]
    const mainlandSweep: AtlasStroke[] = [
      { r: 4.5, p: [[-120, 33], [-80, 33]] },
      { r: 4.5, p: [[-120, 38], [-80, 38]] },
      { r: 4.5, p: [[-120, 43], [-80, 43]] },
    ];
    const progress = computeMainlandProgress(usLikeCountry, mainlandSweep);
    expect(progress).toBeGreaterThanOrEqual(REVEAL_PROGRESS_THRESHOLD);
  });

  it('excludes enclave holes from the mainland denominator', () => {
    const countryWithHole: CountryGeometry = {
      code: 'ZA',
      bbox: [20, -30, 30, -20],
      mainlandBbox: [20, -30, 30, -20],
      label: [25, -25],
      polygons: [
        {
          mainland: true,
          countsForProgress: true,
          bbox: [20, -30, 30, -20],
          rings: [
            rectRing(20, -30, 30, -20),
            // Huge central hole covering 36% of the square [22..28, -28..-22]
            rectRing(22, -28, 28, -22),
          ],
        },
      ],
    };

    const mask = buildMainlandMask(countryWithHole, 100);
    // Outer = 100%, hole = 60% * 60% = 36%, so mainland pixels should be ~64% of 10,000
    expect(mask.totalPixels).toBeGreaterThan(6000);
    expect(mask.totalPixels).toBeLessThan(6800);

    // Rubbing ONLY inside the hole must yield 0 progress
    const insideHoleOnly: AtlasStroke[] = [{ r: 1.5, p: [[25, -25]] }];
    expect(evaluateMaskProgress(mask, insideHoleOnly)).toBe(0);

    // Rubbing ONLY the 4 outer border strips (leaving hole untouched) reaches 100%
    const borderStrokes: AtlasStroke[] = [
      { r: 1.5, p: [[20, -29], [30, -29]] },
      { r: 1.5, p: [[20, -21], [30, -21]] },
      { r: 1.5, p: [[21, -30], [21, -20]] },
      { r: 1.5, p: [[29, -30], [29, -20]] },
    ];
    expect(evaluateMaskProgress(mask, borderStrokes)).toBeGreaterThanOrEqual(0.95);
  });

  it('handles antimeridian-crossing mainland bboxes (east > 180) cleanly', () => {
    const fijiLike: CountryGeometry = {
      code: 'FJ',
      bbox: [177, -20, 182, -16],
      mainlandBbox: [177, -20, 182, -16],
      label: [179.5, -18],
      polygons: [
        {
          mainland: true,
          countsForProgress: true,
          bbox: [177, -20, 180, -16],
          rings: [rectRing(177, -20, 180, -16)],
        },
        {
          mainland: true,
          countsForProgress: true,
          bbox: [-180, -20, -178, -16],
          rings: [rectRing(-180, -20, -178, -16)],
        },
      ],
    };

    const progress = computeMainlandProgress(fijiLike, [
      { r: 3.5, p: [[177, -18], [180, -18]] },
      { r: 3.5, p: [[-180, -18], [-178, -18]] },
    ]);
    expect(progress).toBeGreaterThanOrEqual(0.95);
  });

  it('aligns wrapped longitudes for non-antimeridian countries and rejects non-finite or huge coords in O(1)', () => {
    const tongaLike: CountryGeometry = {
      code: 'TO',
      bbox: [-175.4, -21.5, -173.9, -18.5],
      mainlandBbox: [-175.4, -21.5, -173.9, -18.5],
      label: [-175.0, -21.0],
      polygons: [
        {
          mainland: true,
          countsForProgress: true,
          bbox: [-175.4, -21.5, -173.9, -18.5],
          rings: [rectRing(-175.4, -21.5, -173.9, -18.5)],
        },
      ],
    };

    const mask = buildMainlandMask(tongaLike, 64);
    const wrappedProgress = evaluateMaskProgress(mask, [
      { r: 5, p: [[185, -20.0]] }, // 185 === -175
    ]);
    const canonicalProgress = evaluateMaskProgress(mask, [
      { r: 5, p: [[-175, -20.0]] },
    ]);
    expect(wrappedProgress).toBeCloseTo(canonicalProgress, 5);
    expect(wrappedProgress).toBeGreaterThan(0.95);

    // Non-finite and 1e100 coords must terminate immediately without hanging.
    expect(
      evaluateMaskProgress(mask, [
        { r: 1, p: [[Number.POSITIVE_INFINITY, -20], [1e100, -20], [Number.NaN, -20]] },
      ])
    ).toBe(0);
  });

  it('incremental MaskProgressTracker matches batch evaluateMaskProgress exactly', () => {
    const mask = buildMainlandMask(usLikeCountry, 96);
    const strokes: AtlasStroke[] = [
      { r: 3.5, p: [[-118, 34], [-108, 36], [-95, 38], [-82, 35]] },
      { r: 3.0, p: [[-115, 42], [-90, 43]] },
    ];

    const tracker = createMaskProgressTracker(mask);
    let incremental = 0;
    for (const stroke of strokes) {
      for (let i = 0; i < stroke.p.length; i++) {
        incremental = applySegmentToMaskTracker(
          tracker,
          i === 0 ? null : stroke.p[i - 1],
          stroke.p[i],
          stroke.r
        );
      }
    }

    const batch = evaluateMaskProgress(mask, strokes);
    expect(incremental).toBeCloseTo(batch, 6);
    expect(incremental).toBeGreaterThan(0.3);
  });
});
