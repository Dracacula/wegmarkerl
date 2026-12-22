import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MARKER_FADE_MS } from '../config/markers';
import { BOOK_FRAME } from '../config/shell';
import type { PeekMarker } from '../domain/markerPeek';
import { ClosedBookMarkers } from './ClosedBookMarkers';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const peeks: PeekMarker[] = [{ mirrored: true, sides: ['right'], marker: { id: 's', kind: 'sticky', anchor: {}, x: 90, y: 10, w: 20, text: '', design: 'folded' } }];
const layer = () => screen.getByTestId('closed-book-markers');

describe('ClosedBookMarkers', () => {
  it('is inert, hidden from assistive tech and cut at the spine', () => {
    render(<ClosedBookMarkers peeks={peeks} shown offset={0} />);
    expect(layer()).toHaveAttribute('aria-hidden', 'true');
    expect(layer().className).toContain('pointer-events-none');
    expect(layer().querySelector('button, [tabindex], [data-marker-id]')).toBeNull();
    expect(layer().style.left).toBe(`${BOOK_FRAME.margin}px`);
    expect(layer().style.clipPath).toContain('inset');
    expect(layer().querySelector<HTMLElement>('[data-peek-id="s"] > div')!.style.transform).toContain('scaleX(-1)');
  });

  it('fades with the marker timing and leaves nothing visible while the book is open', () => {
    const { rerender } = render(<ClosedBookMarkers peeks={peeks} shown={false} offset={492} />);
    expect(layer().style.opacity).toBe('0');
    expect(layer().style.visibility).toBe('hidden');
    expect(layer().style.left).toBe(`${BOOK_FRAME.margin + 492}px`);
    rerender(<ClosedBookMarkers peeks={peeks} shown offset={0} />);
    expect(layer().style.opacity).toBe('1');
    expect(layer().style.transitionDuration).toBe(`${MARKER_FADE_MS}ms`);
  });
});
