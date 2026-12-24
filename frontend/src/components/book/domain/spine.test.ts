import { describe, expect, it } from 'vitest';
import type { BookLeaf } from './bookSequence';
import { pageSideOf, placeSticky } from './spine';

const A = '11111111-1111-4111-8111-111111111111';
const leaf = (key: string, kind: BookLeaf['kind'], extra: Partial<BookLeaf> = {}): BookLeaf => ({ key, kind, number: null, upcoming: false, ...extra });
const sequence = [leaf('cover', 'cover'), leaf('p1', 'day', { tripId: A }), leaf('p2', 'day', { tripId: A }), leaf('p3', 'day', { tripId: A }), leaf('pad', 'padding')];
const pageIdOf = (l: BookLeaf) => (l.kind === 'day' ? `id-${l.key}` : undefined);
const spread = (visible: string[]) => ({ sequence, visible, pageIdOf });
const box = (x: number) => ({ x, y: 10, w: 20 });

describe('pageSideOf', () => {
  it('the cover is a right page, then pages alternate left and right', () => {
    expect(['cover', 'p1', 'p2', 'p3'].map((k) => pageSideOf(k, sequence))).toEqual(['right', 'left', 'right', 'left']);
  });
});

describe('placeSticky', () => {
  it('moves the anchor once the centre passes the spine, in both directions', () => {
    expect(placeSticky(box(95), 'p1', spread(['p1', 'p2']))).toEqual({ anchor: { chapterTripId: A, pageId: 'id-p2' }, box: box(-5) });
    expect(placeSticky(box(-15), 'p2', spread(['p1', 'p2']))).toEqual({ anchor: { chapterTripId: A, pageId: 'id-p1' }, box: box(85) });
  });

  it('stays on its page while the centre is on it, overhanging half over the spine', () => {
    expect(placeSticky(box(90), 'p1', spread(['p1', 'p2']))).toEqual({ box: box(90) });
  });

  it('the outer edge keeps the smaller overhang', () => {
    expect(placeSticky(box(-50), 'p1', spread(['p1', 'p2'])).box.x).toBeCloseTo(-9);
  });

  it.each([
    ['the other page is not on screen', 'p1', ['p1']],
    ['the other side is a padding leaf', 'p3', ['p3', 'pad']],
  ])('is clamped on its own page when %s', (_name, key, visible) => {
    expect(placeSticky(box(130), key, spread(visible))).toEqual({ box: box(90) });
  });

  it('is clamped on the cover, which has no other side', () => {
    expect(placeSticky(box(-60), 'cover', spread(['cover']))).toEqual({ box: box(-10) });
  });
});
