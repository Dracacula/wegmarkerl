import { describe, expect, it } from 'vitest';
import { alignLng, fitPlate, greatCircle } from './plateProjection';

const SIZE = { width: 400, height: 280 };
const stop = (longitude: number, latitude: number) => ({ longitude, latitude });

describe('alignLng', () => {
  it('returns the copy of a longitude nearest to the reference', () => {
    expect(alignLng(-179, 179)).toBe(181);
    expect(alignLng(179, -179)).toBe(-181);
    expect(alignLng(725, 0)).toBe(5);
  });

  it('keeps the side of a point exactly half a turn away', () => {
    expect(alignLng(180, 0)).toBe(180);
    expect(alignLng(-180, 0)).toBe(-180);
  });
});

describe('fitPlate', () => {
  it('centres the content and keeps every stop inside the padding', () => {
    const stops = [stop(13, 47.8), stop(16.4, 48.2), stop(9.7, 47.2)];
    const { projector, stopLngs } = fitPlate([], stops, SIZE);
    const points = stops.map((s, i) => projector.project(stopLngs[i], s.latitude));
    for (const { x, y } of points) {
      expect(x).toBeGreaterThanOrEqual(400 * 0.14 - 1e-6);
      expect(x).toBeLessThanOrEqual(400 * 0.86 + 1e-6);
      expect(y).toBeGreaterThanOrEqual(280 * 0.14 - 1e-6);
      expect(y).toBeLessThanOrEqual(280 * 0.86 + 1e-6);
    }
    expect((points[1].x + points[2].x) / 2).toBeCloseTo(200);
  });

  it('keeps a trip over the antimeridian together', () => {
    const { projector, stopLngs } = fitPlate([], [stop(178, -17), stop(-178, -18)], SIZE);
    expect(Math.abs(stopLngs[1] - stopLngs[0])).toBeCloseTo(4);
    expect(projector.viewEast - projector.viewWest).toBeLessThan(10);
  });

  it('gives a single stop a minimum span instead of an endless zoom', () => {
    const { projector, stopLngs } = fitPlate([], [stop(13, 47)], SIZE);
    const at = projector.project(stopLngs[0], 47);
    expect(at.x).toBeCloseTo(200);
    expect(at.y).toBeCloseTo(140);
    expect(projector.viewEast - projector.viewWest).toBeGreaterThan(0.6);
  });

  it('stays finite at the poles', () => {
    const { projector } = fitPlate([[-180, -90, 180, 90]], [], SIZE);
    const { x, y } = projector.project(0, 90);
    expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true);
  });
});

describe('greatCircle', () => {
  it('runs from start to end, bends towards the pole and never jumps a turn', () => {
    const arc = greatCircle(stop(140, 35), stop(-122, 37), 140);
    expect(arc[0]).toEqual({ alignedLng: 140, lat: 35 });
    expect(arc.at(-1)!.alignedLng).toBeCloseTo(238);
    expect(arc.at(-1)!.lat).toBeCloseTo(37);
    expect(Math.max(...arc.map((p) => p.lat))).toBeGreaterThan(45);
    arc.slice(1).forEach((p, i) => expect(Math.abs(p.alignedLng - arc[i].alignedLng)).toBeLessThan(10));
  });

  it('is a plain line for two stops at the same place', () => {
    expect(greatCircle(stop(13, 47), stop(13, 47), 13)).toHaveLength(2);
  });
});
