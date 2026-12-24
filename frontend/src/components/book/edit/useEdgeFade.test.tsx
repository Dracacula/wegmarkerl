import { describe, expect, it } from 'vitest';
import { act, render } from '@testing-library/react';
import { edgeCuts, edgeFadeMask, useEdgeFade } from './useEdgeFade';

const row = (scrollLeft: number, scrollWidth: number, clientWidth: number) => ({ scrollLeft, scrollWidth, clientWidth });

describe('edgeCuts', () => {
  it('cuts neither edge when everything fits', () => {
    expect(edgeCuts(row(0, 300, 300))).toEqual({ start: false, end: false });
    expect(edgeCuts(row(0, 200, 300))).toEqual({ start: false, end: false });
  });

  it('cuts only the trailing edge at the start of an overflowing row', () => {
    expect(edgeCuts(row(0, 600, 300))).toEqual({ start: false, end: true });
  });

  it('cuts both edges in the middle', () => {
    expect(edgeCuts(row(120, 600, 300))).toEqual({ start: true, end: true });
  });

  it('cuts only the leading edge at the end, also with fractional scroll positions', () => {
    expect(edgeCuts(row(300, 600, 300))).toEqual({ start: true, end: false });
    expect(edgeCuts(row(299.6, 600, 300))).toEqual({ start: true, end: false });
  });
});

describe('edgeCuts, vertical', () => {
  it('cuts the bottom edge of a column that overflows and fades downwards', () => {
    expect(edgeCuts({ scrollTop: 0, scrollHeight: 400, clientHeight: 200 }, 'y')).toEqual({ start: false, end: true });
    expect(edgeCuts({ scrollTop: 200, scrollHeight: 400, clientHeight: 200 }, 'y')).toEqual({ start: true, end: false });
    expect(edgeFadeMask({ start: false, end: true }, 28, 'y')).toContain('to bottom');
  });
});

describe('edgeFadeMask', () => {
  it('has no mask without a cut edge', () => {
    expect(edgeFadeMask({ start: false, end: false }, 28)).toBeUndefined();
  });

  it('fades only the cut edges by the given width', () => {
    expect(edgeFadeMask({ start: false, end: true }, 28)).toBe('linear-gradient(to right, #000 0, #000 calc(100% - 28px), transparent 100%)');
    expect(edgeFadeMask({ start: true, end: false }, 28)).toBe('linear-gradient(to right, transparent 0, #000 28px, #000 100%)');
    expect(edgeFadeMask({ start: true, end: true }, 28)).toContain('transparent 0, #000 28px');
  });
});

function Probe() {
  const { ref, style } = useEdgeFade();
  return <div ref={ref} data-testid="row" style={style} />;
}

describe('useEdgeFade', () => {
  it('follows the scroll position of the row', () => {
    const { getByTestId } = render(<Probe />);
    const node = getByTestId('row');
    Object.defineProperty(node, 'scrollWidth', { value: 600, configurable: true });
    Object.defineProperty(node, 'clientWidth', { value: 300, configurable: true });
    act(() => {
      node.dispatchEvent(new Event('scroll'));
    });
    expect(node.style.maskImage).toContain('calc(100% - 28px)');
    node.scrollLeft = 300;
    act(() => {
      node.dispatchEvent(new Event('scroll'));
    });
    expect(node.style.maskImage).not.toContain('calc(100% - 28px)');
    expect(node.style.maskImage).toContain('transparent 0');
  });
});
