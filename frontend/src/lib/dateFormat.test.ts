import { describe, expect, it, vi } from 'vitest';
import { dateFormatter } from './dateFormat';

const day = new Date('2026-03-05T12:00:00Z');

describe('dateFormatter', () => {
  it('makes one formatter per language and kind of date', () => {
    const made = vi.spyOn(Intl, 'DateTimeFormat');
    for (let i = 0; i < 20; i++) {
      dateFormatter('de-DE', { month: 'long' });
      dateFormatter('en-GB', { month: 'long' });
      dateFormatter('de-DE', { month: 'short', day: 'numeric' });
    }
    expect(made).toHaveBeenCalledTimes(3);
    made.mockRestore();
  });

  it('makes a new one after a flight into another time zone', () => {
    const offset = vi.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(-60);
    const before = dateFormatter('de-DE', { weekday: 'long' });
    offset.mockReturnValue(-540);
    expect(dateFormatter('de-DE', { weekday: 'long' })).not.toBe(before);
    offset.mockRestore();
  });

  it('keeps languages and options apart', () => {
    const utc = { timeZone: 'UTC' } as const;
    expect(dateFormatter('de-DE', { month: 'long', ...utc }).format(day)).toBe('März');
    expect(dateFormatter('en-GB', { month: 'long', ...utc }).format(day)).toBe('March');
    expect(dateFormatter('en-GB', { day: 'numeric', ...utc }).format(day)).toBe('5');
  });
});
