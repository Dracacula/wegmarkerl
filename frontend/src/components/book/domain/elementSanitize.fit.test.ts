import { describe, expect, it } from 'vitest';
import { sanitizeElementList } from './elementSanitize';

const box = { x: 10, y: 10, w: 30, h: 20, rotation: 0, zIndex: 1 };
const clean = (raw: object) => sanitizeElementList([{ id: 'e', ...box, ...raw }], 10)[0] as unknown as Record<string, unknown>;

describe('photo fits in the document', () => {
  it('a photo keeps its fit through loading', () => {
    expect(clean({ type: 'photo', attachmentId: 'a', frame: 'clean', fit: { x: 0.1, y: 0.9, zoom: 2 } }).fit).toEqual({ x: 0.1, y: 0.9, zoom: 2 });
  });
  it('a photo without a fit, or with a broken one, stays without', () => {
    expect(clean({ type: 'photo', attachmentId: 'a', frame: 'clean' })).not.toHaveProperty('fit');
    expect(clean({ type: 'photo', attachmentId: 'a', frame: 'clean', fit: 'zoom' })).not.toHaveProperty('fit');
  });
  it('a gallery keeps the fit of each photo', () => {
    expect(clean({ type: 'gallery', scope: 'all', layout: 'grid', fits: { a: { x: 0, y: 0, zoom: 2 }, b: 1 } }).fits).toEqual({ a: { x: 0, y: 0, zoom: 2 } });
    expect(clean({ type: 'gallery', scope: 'all', layout: 'grid' })).not.toHaveProperty('fits');
  });
});
