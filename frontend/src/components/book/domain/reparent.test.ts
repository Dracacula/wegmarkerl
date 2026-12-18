import { describe, expect, it } from 'vitest';
import type { JournalElement, NoteElement } from './chapterTypes';
import { MIN_VISIBLE_FRACTION } from '../config/stage';
import { applyDrag } from './geometry';
import { commitElement, commitPageElements, dropTarget, reparent, resolveDrop } from './reparent';
import { doc, note, page, photo } from './fixtures.testutil';

const slotPage = () => page('p1', [photo('ph', { slotId: 'p1' })], { layoutId: 'photo-note.v1' });
const els = (d: ReturnType<typeof doc>, id: string) => d.pages.find((p) => p.id === id)!.elements;

describe('slots', () => {
  it('moving an element out of its slot clears slotId', () => {
    const d = doc(slotPage());
    const moved = applyDrag(els(d, 'p1')[0], 5, 0);
    expect(els(commitElement(d, 'p1', moved), 'p1')[0].slotId).toBeUndefined();
  });
  it('keeps slotId while the box still equals the slot rect', () => {
    const d = doc(slotPage());
    const out = commitElement(d, 'p1', { ...els(d, 'p1')[0], zIndex: 5 });
    expect(els(out, 'p1')[0].slotId).toBe('p1');
  });
});

describe('commits mark the page user-arranged', () => {
  it('geometry, z-order and text edits', () => {
    const d = doc(page('p1', [note('a'), note('b', { zIndex: 2 })]));
    expect(commitElement(d, 'p1', applyDrag(els(d, 'p1')[0], 3, 3)).pages[0].arrangedBy).toBe('user');
    expect(commitPageElements(d, 'p1', els(d, 'p1')).pages[0].arrangedBy).toBe('user');
    const edited = { ...(els(d, 'p1')[0] as NoteElement), text: '  tabs\t\nand trailing  ' };
    expect(commitElement(d, 'p1', edited).pages[0].arrangedBy).toBe('user');
  });
  it('text round-trips byte for byte, legacyNote included', () => {
    const text = ' \u00a0 line one \r\n\r\n\tline two   ';
    const d = doc(page('p1', [note('a', { text, legacyNote: true } as Partial<JournalElement>)]));
    const out = commitElement(d, 'p1', applyDrag(els(d, 'p1')[0], 1, 1));
    const el = els(out, 'p1')[0] as NoteElement;
    expect(el.text).toBe(text);
    expect(el.legacyNote).toBe(true);
  });
});

describe('dropTarget', () => {
  const spread = { left: { x: 0, y: 0, w: 100, h: 100 }, right: { x: 100, y: 0, w: 100, h: 100 } };
  it('maps pointers to a side, null in a gap or outside', () => {
    expect(dropTarget({ x: 50, y: 50 }, spread)).toBe('left');
    expect(dropTarget({ x: 150, y: 50 }, spread)).toBe('right');
    expect(dropTarget({ x: 250, y: 50 }, spread)).toBeNull();
    expect(dropTarget({ x: 50, y: -3 }, spread)).toBeNull();
    expect(dropTarget({ x: 99, y: 50 }, { left: spread.left, right: { x: 104, y: 0, w: 100, h: 100 } })).toBe('left');
    expect(dropTarget({ x: 102, y: 50 }, { left: spread.left, right: { x: 104, y: 0, w: 100, h: 100 } })).toBeNull();
    expect(dropTarget({ x: 150, y: 50 }, { left: spread.left })).toBeNull();
  });
});

describe('reparent', () => {
  it('moves the element to the other page, marks both user, clears slotId', () => {
    const d = doc(slotPage(), page('p2', [note('x', { zIndex: 4 })]));
    const out = reparent(d, 'ph', 'p1', 'p2', { x: 20, y: 20, w: 40, h: 20 });
    expect(els(out, 'p1')).toHaveLength(0);
    const moved = els(out, 'p2').find((e) => e.id === 'ph')!;
    expect(moved).toMatchObject({ x: 20, y: 20, w: 40, h: 20, zIndex: 5 });
    expect(moved.slotId).toBeUndefined();
    expect(out.pages.map((p) => p.arrangedBy)).toEqual(['user', 'user']);
  });
  it('same page acts as a move', () => {
    const d = doc(slotPage());
    const out = reparent(d, 'ph', 'p1', 'p1', { x: 30, y: 30, w: 40, h: 20 });
    expect(els(out, 'p1')).toHaveLength(1);
    expect(els(out, 'p1')[0].slotId).toBeUndefined();
    expect(out.pages[0].arrangedBy).toBe('user');
  });
  it('refuses a full target page and keeps the element', () => {
    const full = page('p2', Array.from({ length: 40 }, (_, i) => note(`f${i}`)));
    const d = doc(page('p1', [note('a')]), full);
    const out = reparent(d, 'a', 'p1', 'p2', { x: 1, y: 1, w: 30, h: 20 });
    expect(els(out, 'p1')).toHaveLength(1);
  });
});

describe('resolveDrop', () => {
  const carry = { elementId: 'a', fromPageId: 'p1', originBox: { x: 10, y: 20, w: 40, h: 20 } };
  const base = () => doc(page('p1', [note('a')]), page('p2', []));

  it('drop on spine gap returns the element to its origin page', () => {
    const out = resolveDrop(base(), carry, null);
    expect(els(out, 'p1').map((e) => e.id)).toEqual(['a']);
    expect(els(out, 'p1')[0]).toMatchObject(carry.originBox);
  });
  it('drop outside the book after a cancelled hold-turn returns to origin, clamped', () => {
    const off = { ...carry, originBox: { x: 400, y: -300, w: 40, h: 20 } };
    const out = resolveDrop(base(), off, null);
    const el = els(out, 'p1')[0];
    expect(el.x).toBeLessThanOrEqual(100 - 40 * MIN_VISIBLE_FRACTION + 1e-6);
    expect(el.y).toBeGreaterThanOrEqual(-(20 * (1 - MIN_VISIBLE_FRACTION)) - 1e-6);
  });
  it('a real target lands on that page', () => {
    const out = resolveDrop(base(), carry, { pageId: 'p2', box: { x: 5, y: 5, w: 40, h: 20 } });
    expect(els(out, 'p2').map((e) => e.id)).toEqual(['a']);
  });
  it('element is never lost: count unchanged after any resolveDrop', () => {
    let seed = 20261217;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
    const d0 = doc(
      page('p1', [note('a'), note('b', { zIndex: 2 })]),
      page('p2', [photo('c')]),
      page('p3', Array.from({ length: 40 }, (_, i) => note(`f${i}`))),
    );
    const total = (d: typeof d0) => d.pages.reduce((n, p) => n + p.elements.length, 0);
    const ids = ['a', 'b', 'c'];
    const from: Record<string, string> = { a: 'p1', b: 'p1', c: 'p2' };
    for (let i = 0; i < 500; i++) {
      const id = ids[Math.floor(rnd() * 3)];
      const rnd2 = () => (rnd() - 0.5) * 600;
      const c = { elementId: id, fromPageId: from[id], originBox: { x: rnd2(), y: rnd2(), w: 5 + rnd() * 120, h: 5 + rnd() * 120 } };
      const pick = rnd();
      const target =
        pick < 0.4 ? null : { pageId: ['p1', 'p2', 'p3', 'nope'][Math.floor(rnd() * 4)], box: { x: rnd2(), y: rnd2(), w: 5 + rnd() * 120, h: 5 + rnd() * 120 } };
      const out = resolveDrop(d0, c, target);
      expect(total(out)).toBe(total(d0));
      expect(out.pages.some((p) => p.elements.some((e) => e.id === id))).toBe(true);
      if (target === null) {
        const el = els(out, from[id]).find((e) => e.id === id)!;
        expect(el.x).toBeLessThanOrEqual(100 - el.w * MIN_VISIBLE_FRACTION + 1e-3);
        expect(el.x).toBeGreaterThanOrEqual(el.w * MIN_VISIBLE_FRACTION - el.w - 1e-3);
      }
    }
  });
});
