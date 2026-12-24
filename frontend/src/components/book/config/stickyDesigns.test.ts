import { describe, expect, it } from 'vitest';
import { MARKER_CATALOG } from '../domain/catalog';
import { STICKY_DESIGNS } from './stickyDesigns';

describe('sticky design registry', () => {
  it('holds exactly the designs the catalog allows, in its order', () => {
    expect(STICKY_DESIGNS.map((d) => d.id)).toEqual(MARKER_CATALOG.stickyDesigns);
  });
});
