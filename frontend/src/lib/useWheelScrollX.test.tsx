import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LINE_HEIGHT_PX, useWheelScrollX } from './useWheelScrollX';

interface Metrics {
  scrollWidth: number;
  clientWidth: number;
  scrollHeight: number;
  clientHeight: number;
  scrollLeft: number;
}

function Strip({ metrics }: { metrics: Metrics }) {
  const ref = useWheelScrollX();
  return (
    <div
      data-testid="strip"
      ref={(node) => {
        if (node) {
          for (const [key, value] of Object.entries(metrics)) Object.defineProperty(node, key, { value, configurable: true, writable: true });
        }
        ref(node);
      }}
    />
  );
}

const WIDE: Metrics = { scrollWidth: 1000, clientWidth: 400, scrollHeight: 40, clientHeight: 40, scrollLeft: 0 };

function wheel(el: HTMLElement, init: WheelEventInit) {
  const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, ...init });
  el.dispatchEvent(event);
  return event;
}

function setup(metrics: Partial<Metrics> = {}) {
  const { getByTestId } = render(<Strip metrics={{ ...WIDE, ...metrics }} />);
  return getByTestId('strip');
}

describe('useWheelScrollX', () => {
  it('maps a vertical wheel to horizontal scroll and prevents the page scroll', () => {
    const el = setup({ scrollLeft: 100 });
    const event = wheel(el, { deltaY: 120 });
    expect(el.scrollLeft).toBe(220);
    expect(event.defaultPrevented).toBe(true);
  });

  it('scrolls back on a negative delta', () => {
    const el = setup({ scrollLeft: 100 });
    wheel(el, { deltaY: -40 });
    expect(el.scrollLeft).toBe(60);
  });

  it('lets the page scroll at the left end when scrolling up', () => {
    const el = setup({ scrollLeft: 0 });
    const event = wheel(el, { deltaY: -50 });
    expect(event.defaultPrevented).toBe(false);
    expect(el.scrollLeft).toBe(0);
  });

  it('lets the page scroll at the right end when scrolling down', () => {
    const el = setup({ scrollLeft: 600 });
    const event = wheel(el, { deltaY: 50 });
    expect(event.defaultPrevented).toBe(false);
    expect(el.scrollLeft).toBe(600);
  });

  it('leaves an element that also overflows vertically alone', () => {
    const el = setup({ scrollHeight: 300, scrollLeft: 100 });
    const event = wheel(el, { deltaY: 120 });
    expect(event.defaultPrevented).toBe(false);
    expect(el.scrollLeft).toBe(100);
  });

  it('leaves an element that does not overflow in x alone', () => {
    const el = setup({ scrollWidth: 400 });
    expect(wheel(el, { deltaY: 120 }).defaultPrevented).toBe(false);
  });

  it('ignores horizontal-dominant events', () => {
    const el = setup({ scrollLeft: 100 });
    const event = wheel(el, { deltaX: 80, deltaY: 30 });
    expect(event.defaultPrevented).toBe(false);
    expect(el.scrollLeft).toBe(100);
  });

  it('scales line deltas', () => {
    const el = setup({ scrollLeft: 0 });
    wheel(el, { deltaY: 3, deltaMode: WheelEvent.DOM_DELTA_LINE });
    expect(el.scrollLeft).toBe(3 * LINE_HEIGHT_PX);
  });

  it('scales page deltas to the visible width', () => {
    const el = setup({ scrollLeft: 0 });
    wheel(el, { deltaY: 1, deltaMode: WheelEvent.DOM_DELTA_PAGE });
    expect(el.scrollLeft).toBe(400);
  });
});
