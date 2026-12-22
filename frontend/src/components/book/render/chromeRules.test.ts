import { describe, expect, it, vi } from 'vitest';
import type { JournalTripDto } from '@/lib/types';
import { chromeButtonStyle } from './chromeButtonStyle';
import { pageDayNumber } from './pageDayNumber';
import { radioArrowTarget } from './radioArrowTarget';

describe('radioArrowTarget', () => {
  const press = (key: string, from: number) => {
    const preventDefault = vi.fn();
    return { next: radioArrowTarget({ key, preventDefault }, ['a', 'b', 'c'], from), prevented: preventDefault.mock.calls.length };
  };

  it('steps with the arrow keys and wraps around', () => {
    expect(press('ArrowRight', 2)).toEqual({ next: 'a', prevented: 1 });
    expect(press('ArrowDown', 0)).toEqual({ next: 'b', prevented: 1 });
    expect(press('ArrowLeft', 0)).toEqual({ next: 'c', prevented: 1 });
    expect(press('ArrowUp', 2)).toEqual({ next: 'b', prevented: 1 });
  });

  it('leaves other keys alone', () => {
    expect(press('Tab', 0)).toEqual({ next: null, prevented: 0 });
  });
});

describe('pageDayNumber', () => {
  const trip = { days: [{ dayId: 'd2', dayNumber: 2 }] } as unknown as JournalTripDto;

  it('prefers the number on the page, then the one of its day', () => {
    expect(pageDayNumber(trip, { dayNumber: 5, dayId: 'd2' })).toBe(5);
    expect(pageDayNumber(trip, { dayId: 'd2' })).toBe(2);
    expect(pageDayNumber(trip, { dayId: 'gone' })).toBeNull();
    expect(pageDayNumber(trip, undefined)).toBeNull();
  });
});

describe('chromeButtonStyle', () => {
  it('rings an open button in brass and tints it only when asked', () => {
    expect(chromeButtonStyle()).toEqual({ background: 'var(--book-pop)', color: 'var(--book-ink)', boxShadow: '0 0 0 1px var(--book-rule-strong)' });
    expect(chromeButtonStyle({ open: true })).toMatchObject({ background: 'var(--book-pop)', boxShadow: '0 0 0 1.5px var(--book-brass)' });
    expect(chromeButtonStyle({ open: true, tintOpen: true }).background).toBe('var(--book-brass-soft)');
  });
});
