import { describe, expect, it } from 'vitest';
import type { JournalElement } from '../domain/chapterTypes';
import { dropResult } from './dragEnd';
import { isSecondFinger, pagePress } from './dragSession';

const ref = { tripId: 't', pageId: 'p', elementId: 'e' };

function design(inner: string, mode = 'design'): Element {
  const host = document.createElement('div');
  host.innerHTML = `<div data-book-page data-mode="${mode}" data-trip-id="t" data-page-id="p">${inner}</div>`;
  return host.querySelector('[data-target]')!;
}

describe('pagePress', () => {
  it('tells a selected element from another one', () => {
    const target = design('<div data-element-id="e"><b data-target></b></div>');
    expect(pagePress(target, ref)).toMatchObject({ target: 'selected-item', ref });
    expect(pagePress(target, null)).toMatchObject({ target: 'item', ref });
  });

  it('takes a handle only with a selection', () => {
    const target = design('<span data-handle="se" data-target></span>');
    expect(pagePress(target, ref)).toMatchObject({ target: 'handle', handle: 'se', ref });
    expect(pagePress(target, null)).toMatchObject({ target: 'paper', ref: undefined });
  });

  it('leaves controls and pages that are only read alone', () => {
    expect(pagePress(design('<button data-target></button>'), null)).toBeNull();
    expect(pagePress(design('<i data-target></i>', 'view'), null)).toBeNull();
  });
});

it('only a second finger on a touched, selected element pinches', () => {
  const press = { phase: 'pending', pointer: 'touch', target: 'selected-item', pointerId: 1 } as const;
  const finger = { pointerType: 'touch', pointerId: 2 };
  expect(isSecondFinger(press, finger)).toBe(true);
  expect(isSecondFinger(press, { ...finger, pointerId: 1 })).toBe(false);
  expect(isSecondFinger(press, { ...finger, pointerType: 'mouse' })).toBe(false);
  expect(isSecondFinger({ ...press, target: 'item' }, finger)).toBe(false);
  expect(isSecondFinger({ ...press, phase: 'drag' }, finger)).toBe(false);
});

it('a drop off every page keeps the element where it was', () => {
  const origin = { x: 1, y: 2, w: 3, h: 4 } as JournalElement;
  expect(dropResult(ref, origin, null)).toEqual({ tripId: 't', elementId: 'e', fromPageId: 'p', toPageId: null, toTripId: null, box: { x: 1, y: 2, w: 3, h: 4 }, originBox: { x: 1, y: 2, w: 3, h: 4 } });
});
