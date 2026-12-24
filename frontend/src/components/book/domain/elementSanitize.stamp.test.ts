import { describe, expect, it } from 'vitest';
import { sanitizeElementList } from './elementSanitize';

const raw = (stampStyle: unknown) => [{ id: 's', type: 'stamp', countryCode: 'JP', stampStyle, x: 10, y: 10, w: 30, h: 16, rotation: 0, zIndex: 1 }];

describe('stamp style sanitizing', () => {
  it.each(['visa', 'round', 'rectangle', 'oval', 'diamond', 'wax-seal'])('accepts %s', (style) => {
    expect(sanitizeElementList(raw(style), 10)[0]).toMatchObject({ stampStyle: style });
  });

  it('drops an unknown style and keeps the stamp', () => {
    const [el] = sanitizeElementList(raw('triangle'), 10);
    expect(el).toMatchObject({ type: 'stamp', countryCode: 'JP' });
    expect(el).not.toHaveProperty('stampStyle');
  });
});
