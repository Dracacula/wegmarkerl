import { describe, expect, it } from 'vitest';
import { guidesFor, snapBox } from './snapGuides';
import { doc, note, page } from './fixtures.testutil';

const p = page('p', [note('a', { x: 20, y: 30, w: 20, h: 10 }), note('b', { x: 60, y: 60, w: 20, h: 20 })]);

describe('guidesFor', () => {
  it("includes page margins, centre and other items' edges, not the mover's", () => {
    const g = guidesFor(p, 'b');
    const has = (axis: string, at: number, kind: string) => g.some((x) => x.axis === axis && x.at === at && x.kind === kind);
    expect(has('x', 6, 'margin')).toBe(true);
    expect(has('y', 94, 'margin')).toBe(true);
    expect(has('x', 50, 'center')).toBe(true);
    expect(has('x', 20, 'item-edge')).toBe(true);
    expect(has('x', 40, 'item-edge')).toBe(true);
    expect(has('y', 35, 'item-center')).toBe(true);
    expect(g.some((x) => x.at === 60 || x.at === 80 || x.at === 70)).toBe(false);
    expect(doc(p).pages).toHaveLength(1);
  });
});

describe('snapBox', () => {
  const guides = guidesFor(p, 'b');
  it('snaps within 1 % and reports hits', () => {
    const r = snapBox({ x: 20.8, y: 50, w: 10, h: 10 }, guides);
    expect(r.box.x).toBe(20);
    expect(r.hits.some((h) => h.axis === 'x' && h.at === 20)).toBe(true);
  });
  it('snaps the centre to the page centre', () => {
    const r = snapBox({ x: 44.6, y: 70, w: 10, h: 10 }, guides);
    expect(r.box.x).toBeCloseTo(45, 6);
    expect(r.hits.some((h) => h.kind === 'center')).toBe(true);
  });
  it('leaves boxes beyond the threshold alone', () => {
    const r = snapBox({ x: 22, y: 70, w: 10, h: 10 }, guides.filter((g) => g.axis === 'x'));
    expect(r.box).toEqual({ x: 22, y: 70, w: 10, h: 10 });
    expect(r.hits).toEqual([]);
  });
  it('snaps only the dragged edge when resizing', () => {
    const r = snapBox({ x: 10, y: 50, w: 29.5, h: 10 }, guides, 1, { x: 'hi' });
    expect(r.box.x).toBe(10);
    expect(r.box.w).toBe(30);
  });
});
