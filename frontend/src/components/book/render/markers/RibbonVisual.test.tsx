import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import type { ShownMarker } from '../../domain/markerLooks';
import { RibbonVisual } from './MarkerVisual';

const paint = (marker: Partial<ShownMarker>) => {
  const { container, unmount } = render(<RibbonVisual marker={{ id: 'r', kind: 'ribbon', anchor: {}, edge: 'top', offset: 50, ...marker } as ShownMarker} />);
  const style = container.querySelector('[data-ribbon-colour], span')!.querySelector('span')!.getAttribute('style');
  unmount();
  return style;
};

describe('the colour of a ribbon', () => {
  it('the today ribbon in brass, picked or not, is of the metal of the cover', () => {
    expect(paint({ today: true })).toContain('var(--book-ribbon)');
    expect(paint({ today: true, colour: 'brass' })).toContain('var(--book-ribbon)');
    expect(paint({ today: true, colour: 'navy' })).toContain('var(--book-tab-navy)');
  });
  it('a page ribbon in brass stays brass under any cover', () => {
    expect(paint({ colour: 'brass' })).toContain('var(--book-ribbon-brass)');
    expect(paint({})).toContain('var(--book-ribbon-brass)');
  });
});
