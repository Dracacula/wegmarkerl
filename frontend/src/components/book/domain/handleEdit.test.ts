import { describe, expect, it } from 'vitest';
import { PAGE_H, PAGE_W } from '../config/stage';
import type { JournalElement, NoteElement } from './chapterTypes';
import { pinchElement, resizeByHandle, rotateByPointer, settlePinch } from './handleEdit';

const base = { id: 'e', x: 20, y: 20, w: 30, h: 20, rotation: 0, zIndex: 1 };
const quote = { ...base, type: 'quote', text: 'hi' } as JournalElement;
const photo = { ...base, type: 'photo', attachmentId: 'a' } as JournalElement;
const note = { ...base, type: 'note', text: 't', fontScale: 1 } as NoteElement;
const px = (pctOfW: number) => (pctOfW / 100) * PAGE_W;
const py = (pctOfH: number) => (pctOfH / 100) * PAGE_H;

describe('resizeByHandle', () => {
  it('converts screen pixels at the page scale into page percent', () => {
    const { el } = resizeByHandle(quote, 'se', px(10) * 0.5, 0, 0.5, []);
    expect(el.w).toBeCloseTo(40, 1);
  });

  it('turns the pointer delta back through the item rotation', () => {
    const turned = { ...quote, rotation: 90 } as JournalElement;
    const { el } = resizeByHandle(turned, 'se', 0, px(10), 1, []);
    expect(el.w).toBeCloseTo(40 + 0, 0);
    expect(el.h).toBeCloseTo(20, 0);
  });

  it('snaps the dragged edge to a guide and reports the hit', () => {
    const guides = [{ axis: 'x', at: 60, kind: 'center' }] as const;
    const { el, hits } = resizeByHandle(quote, 'se', px(9.5), 0, 1, guides);
    expect(el.x + el.w).toBeCloseTo(60, 3);
    expect(hits).toHaveLength(1);
  });

  it('does not snap proportional corners or rotated items', () => {
    const guides = [{ axis: 'x', at: 60, kind: 'center' }] as const;
    expect(resizeByHandle(photo, 'se', px(9.5), 0, 1, guides).hits).toHaveLength(0);
    const turned = { ...quote, rotation: 15 } as JournalElement;
    expect(resizeByHandle(turned, 'se', px(9.5), 0, 1, guides).hits).toHaveLength(0);
  });

  it('resizes a note by its edge handle without touching the font scale', () => {
    const { el } = resizeByHandle(note, 'e', px(10), py(5), 1, []);
    expect(el.w).toBeCloseTo(40, 1);
    expect((el as NoteElement).fontScale).toBe(1);
  });
});

describe('rotateByPointer', () => {
  it('adds the pointer sweep to the start rotation and snaps near 90°', () => {
    const el = rotateByPointer(quote, 0, (88 * Math.PI) / 180, false);
    expect(el.rotation).toBe(90);
  });

  it('keeps the raw angle when snapping is off', () => {
    expect(rotateByPointer(quote, 0, (88 * Math.PI) / 180, true).rotation).toBeCloseTo(88, 1);
  });
});

describe('pinchElement', () => {
  const a0 = { x: 100, y: 100 };
  const b0 = { x: 200, y: 100 };

  it('scales around the centre and twists by the finger angle', () => {
    const el = pinchElement(quote, [a0, b0], [{ x: 50, y: 100 }, { x: 250, y: 100 }], 1);
    expect(el.w).toBeGreaterThan(quote.w);
    expect(el.x + el.w / 2).toBeCloseTo(quote.x + quote.w / 2, 1);
    expect(el.rotation).toBe(0);
  });

  it('scales a note font with it, within limits', () => {
    const el = pinchElement(note, [a0, b0], [{ x: 50, y: 100 }, { x: 250, y: 100 }], 1) as NoteElement;
    expect(el.fontScale).toBeGreaterThan(1);
  });

  it('settlePinch snaps the final rotation', () => {
    expect(settlePinch({ ...quote, rotation: 88 } as JournalElement).rotation).toBe(90);
  });
});
