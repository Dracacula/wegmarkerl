import { render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { describe, expect, it } from 'vitest';
import { useOwnTouch } from './useOwnTouch';

function Book({ vertical = false }: { vertical?: boolean }) {
  const root = useRef<HTMLElement>(null);
  useOwnTouch(root, vertical);
  return (
    <section ref={root}>
      <button>page</button>
      <input aria-label="slider" type="range" />
      <div data-testid="tiles" style={{ overflowX: 'auto' }}>
        <button>tile</button>
      </div>
      <div data-testid="panel" style={{ overflowY: 'auto' }}>
        <button>row</button>
      </div>
    </section>
  );
}

const touch = (type: string, target: Element, points: [number, number][]) => {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(event, { touches: points.map(([clientX, clientY]) => ({ clientX, clientY })) });
  target.dispatchEvent(event);
  return event.defaultPrevented;
};
/** True when the book keeps the movement for itself, so the browser starts no scroll of its own. */
const claims = (target: Element, dx: number, dy: number) => {
  touch('touchstart', target, [[100, 100]]);
  return touch('touchmove', target, [[100 + dx, 100 + dy]]);
};
const scrolls = (testId: string, sizes: Record<string, number>) => Object.entries(sizes).forEach(([key, value]) => Object.defineProperty(screen.getByTestId(testId), key, { value }));

describe('useOwnTouch', () => {
  it('claims a sideways swipe from its first move to its last, also when it bends', () => {
    render(<Book />);
    const page = screen.getByText('page');
    expect(claims(page, -12, 3)).toBe(true);
    expect(touch('touchmove', page, [[86, 160]])).toBe(true);
  });

  it('leaves an upward swipe to the browser for as long as it lasts', () => {
    render(<Book />);
    const page = screen.getByText('page');
    expect(claims(page, 2, -12)).toBe(false);
    expect(touch('touchmove', page, [[40, 85]])).toBe(false);
  });

  it('claims both directions where the book lets nothing scroll', () => {
    render(<Book vertical />);
    expect(claims(screen.getByText('page'), 2, -12)).toBe(true);
  });

  it('leaves what scrolls that way, sliders and two fingers alone', () => {
    render(<Book vertical />);
    scrolls('tiles', { scrollWidth: 400, clientWidth: 200 });
    scrolls('panel', { scrollHeight: 400, clientHeight: 200 });
    expect(claims(screen.getByText('tile'), -12, 0)).toBe(false);
    expect(claims(screen.getByText('row'), 0, -12)).toBe(false);
    expect(claims(screen.getByLabelText('slider'), 12, 0)).toBe(false);
    touch('touchstart', screen.getByText('page'), [[100, 100], [140, 100]]);
    expect(touch('touchmove', screen.getByText('page'), [[80, 100], [160, 100]])).toBe(false);
  });

  it('claims a sideways swipe on something that only scrolls up and down', () => {
    render(<Book />);
    scrolls('panel', { scrollHeight: 400, clientHeight: 200 });
    expect(claims(screen.getByText('row'), -12, 0)).toBe(true);
  });
});
