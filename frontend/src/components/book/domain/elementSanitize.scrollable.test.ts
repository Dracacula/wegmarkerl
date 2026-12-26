import { describe, expect, it } from 'vitest';
import { sanitizeElementList } from './elementSanitize';

const box = { id: 'a', x: 10, y: 10, w: 40, h: 30, rotation: 0, zIndex: 1 };
const clean = (raw: Record<string, unknown>) => sanitizeElementList([{ ...box, ...raw }], 10)[0] as unknown as Record<string, unknown>;

describe.each([
  { type: 'stops', scope: 'all' },
  { type: 'checklist', items: [{ id: 'i', text: 'Tickets', checked: false }] },
  { type: 'quote', text: 'Text' },
  { type: 'note', text: 'Text', fontScale: 1 },
])('a $type element', (raw) => {
  it('stays scrollable', () => expect(clean({ ...raw, scrollable: true }).scrollable).toBe(true));

  it.each([undefined, false, 'yes', 1, null])('leaves %j out, so a stored journal stays as it is', (scrollable) => {
    expect(clean({ ...raw, scrollable })).not.toHaveProperty('scrollable');
  });
});

it('no other element takes the option', () => {
  expect(clean({ type: 'stats', scrollable: true })).not.toHaveProperty('scrollable');
});
