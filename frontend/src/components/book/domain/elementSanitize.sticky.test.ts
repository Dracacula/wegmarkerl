import { describe, expect, it } from 'vitest';
import { MARKER_CATALOG } from './catalog';
import { sanitizeElementList } from './elementSanitize';

const raw = (extra: Record<string, unknown> = {}) => [
  { id: 'n1', type: 'note', x: 10, y: 10, w: 30, h: 20, rotation: 0, zIndex: 1, text: 'hi', variant: 'sticky', ...extra },
];

describe('note stickyDesign', () => {
  it.each(MARKER_CATALOG.stickyDesigns)('keeps %s', (stickyDesign) => {
    expect(sanitizeElementList(raw({ stickyDesign }), 10)[0]).toMatchObject({ stickyDesign });
  });

  it('stays absent when unset', () => {
    expect(sanitizeElementList(raw(), 10)[0]).not.toHaveProperty('stickyDesign');
  });

  it.each(['glitter', 4, null])('drops %j and keeps the note', (stickyDesign) => {
    const [note] = sanitizeElementList(raw({ stickyDesign }), 10);
    expect(note).toMatchObject({ id: 'n1', text: 'hi' });
    expect(note).not.toHaveProperty('stickyDesign');
  });
});
