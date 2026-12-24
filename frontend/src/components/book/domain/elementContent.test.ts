import { describe, expect, it } from 'vitest';
import type { JournalElement } from './chapterDocument';
import { hasReadableContent } from './elementContent';

const ticket = (extra: Record<string, unknown> = {}) =>
  ({ id: 't', type: 'ticket', x: 0, y: 0, w: 50, h: 20, rotation: 0, zIndex: 1, mode: 'flight', ...extra }) as JournalElement;

describe('hasReadableContent', () => {
  it('a ticket with no text is empty, whatever its transport mode', () => {
    expect(hasReadableContent(ticket())).toBe(false);
  });

  it('whitespace-only fields do not count', () => {
    expect(hasReadableContent(ticket({ originCode: '  ', carrier: '\t', bookingRef: '' }))).toBe(false);
  });

  it('a date or time alone is still an empty ticket (the demo boarding pass)', () => {
    expect(hasReadableContent(ticket({ dateLabel: '2026-12-20', timeLabel: '08:30' }))).toBe(false);
  });

  it.each(['originCode', 'originLabel', 'destinationCode', 'destinationLabel', 'carrier', 'lineNumber', 'bookingRef'])(
    'a ticket with only %s filled has content',
    (field) => {
      expect(hasReadableContent(ticket({ [field]: 'x' }))).toBe(true);
    },
  );

  it('other element types are never judged empty here', () => {
    expect(hasReadableContent({ ...ticket(), type: 'note', text: '' } as JournalElement)).toBe(true);
  });
});
