import { beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { setAppLocale } from '@/i18n';
import { TRAY } from '../config/tray';
import { TrayFrame, type TrayTab } from './TrayFrame';

beforeAll(() => setAppLocale('en'));

const TABS: TrayTab[] = [
  { id: 'a', label: 'Alpha' },
  { id: 'b', label: 'Beta' },
  { id: 'c', label: 'Gamma' },
];

function frame(active: string, onSelect = vi.fn(), variant: 'desk' | 'sheet' | 'side' = 'desk') {
  render(
    <TrayFrame variant={variant} label="Toolbox" tabs={TABS} active={active} onSelect={onSelect}>
      {() => <p data-testid="content">{active}</p>}
    </TrayFrame>
  );
  return onSelect;
}

describe('TrayFrame', () => {
  it('draws one tab per entry of its data, the active one selected, and the panel it labels', () => {
    frame('b');
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Alpha', 'Beta', 'Gamma']);
    expect(screen.getByTestId('tray-tab-b')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('tray-tab-a')).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', 'tray-tab-b');
    expect(screen.getByTestId('content')).toHaveTextContent('b');
  });

  it.each([
    { where: 'cut at the start', from: 300, tab: { left: -100, right: -10 }, to: 200 - TRAY.edgeFadePx },
    { where: 'cut at the end', from: 0, tab: { left: 350, right: 450 }, to: 50 + TRAY.edgeFadePx },
    { where: 'in view', from: 120, tab: { left: 100, right: 200 }, to: 120 },
  ])('a newly active tab that is $where ends up clear of the row edges', ({ from, tab, to }) => {
    const view = (active: string) => (
      <TrayFrame variant="sheet" label="Toolbox" tabs={TABS} active={active} onSelect={vi.fn()}>
        {() => null}
      </TrayFrame>
    );
    const { rerender } = render(view('a'));
    const row = screen.getByRole('tablist');
    row.scrollLeft = from;
    row.getBoundingClientRect = () => ({ left: 0, right: 400 }) as DOMRect;
    screen.getByTestId('tray-tab-b').getBoundingClientRect = () => tab as DOMRect;
    rerender(view('b'));
    expect(row.scrollLeft).toBe(to);
  });

  it('selects by click and moves with the arrow keys, wrapping at the ends, Home and End', () => {
    const onSelect = frame('a');
    fireEvent.click(screen.getByTestId('tray-tab-c'));
    expect(onSelect).toHaveBeenLastCalledWith('c');

    const a = screen.getByTestId('tray-tab-a');
    fireEvent.keyDown(a, { key: 'ArrowRight' });
    expect(onSelect).toHaveBeenLastCalledWith('b');
    fireEvent.keyDown(a, { key: 'ArrowLeft' });
    expect(onSelect).toHaveBeenLastCalledWith('c');
    fireEvent.keyDown(a, { key: 'End' });
    expect(onSelect).toHaveBeenLastCalledWith('c');
    fireEvent.keyDown(screen.getByTestId('tray-tab-c'), { key: 'Home' });
    expect(onSelect).toHaveBeenLastCalledWith('a');
    expect(document.activeElement).toBe(screen.getByTestId('tray-tab-a'));
  });

  it('every tab is the app segmented control on the paper edge: one selected style, no tint, no dot, icon kept', () => {
    render(
      <TrayFrame variant="desk" label="Toolbox" tabs={[{ ...TABS[0], icon: <svg data-testid="icon-a" /> }, { ...TABS[1], icon: <svg data-testid="icon-b" /> }]} active="a" onSelect={vi.fn()}>
        {() => null}
      </TrayFrame>
    );
    expect(screen.getByTestId('tray-tab-a').parentElement?.className).toContain('--book-paper-edge');
    expect(screen.getByTestId('tray-tab-a').className).toContain('--book-pop');
    expect(screen.getByTestId('tray-tab-b').className).not.toContain('--book-pop');
    expect(screen.getByTestId('tray-tab-a').querySelector('i')).toBeNull();
    expect(screen.getByTestId('icon-a')).toBeInTheDocument();
    expect(screen.getByTestId('icon-b')).toBeInTheDocument();
  });

  it('has a 1px hairline edge and the tray shadow token instead of a coloured rule', () => {
    frame('a');
    const tray = screen.getByTestId('tray');
    expect(screen.queryByTestId('tray-rule')).toBeNull();
    expect(tray.querySelector(':scope > [aria-hidden="true"].absolute')).toBeNull();
    expect(tray.style.borderTopWidth).toBe('1px');
    expect(tray.style.borderTopStyle).toBe('solid');
    expect(tray.style.boxShadow).toBe('var(--book-shadow-tray)');
  });

  it('the desk tray is as tall as its content up to 210px, then the panel scrolls inside', () => {
    frame('a');
    const panel = screen.getByTestId('tray-panel');
    expect(screen.getByTestId('tray')).toHaveStyle({ maxHeight: '210px' });
    expect(panel.style.minHeight).toBe('');
    expect(panel.className).toContain('overflow-y-auto');
    expect(panel.className).toContain('overscroll-contain');
    expect(panel.className).toContain('flex-wrap');
  });

  it('the phone sheet is capped at 40% of the viewport height with the hairline on its rounded corners', () => {
    frame('a', vi.fn(), 'sheet');
    const tray = screen.getByTestId('tray');
    expect(tray.style.maxHeight).toBe('40dvh');
    expect(tray.style.borderTopWidth).toBe('1px');
    expect(tray.style.borderBottomWidth).toBe('0px');
    expect(screen.getByTestId('tray-panel').style.minHeight).toBe('');
  });

  it('the side column has a 1px hairline edge', () => {
    frame('a', vi.fn(), 'side');
    const tray = screen.getByTestId('tray');
    expect(tray.style.borderLeftWidth).toBe('1px');
    expect(tray.style.boxShadow).toBe('var(--book-shadow-tray-side)');
  });

  it('a sheet that always wraps lays its groups on rows and has no handle', () => {
    render(
      <TrayFrame variant="sheet" label="Toolbox" tabs={TABS} active="a" onSelect={vi.fn()} alwaysWrap>
        {({ wrap }) => <p data-testid="content">{String(wrap)}</p>}
      </TrayFrame>
    );
    expect(screen.queryByTestId('tray-handle')).toBeNull();
    expect(screen.getByTestId('content')).toHaveTextContent('true');
    expect(screen.getByTestId('tray-panel').className).toContain('flex-wrap');
  });

  it('the phone sheet pulls up and down by its handle', () => {
    frame('a', vi.fn(), 'sheet');
    const handle = screen.getByTestId('tray-handle');
    expect(screen.getByTestId('tray-panel')).toHaveAttribute('data-expanded', 'false');
    fireEvent.click(handle);
    expect(screen.getByTestId('tray-panel')).toHaveAttribute('data-expanded', 'true');
  });
});
