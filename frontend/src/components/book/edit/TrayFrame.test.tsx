import { beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { setAppLocale } from '@/i18n';
import { TrayFrame, type TrayTab } from './TrayFrame';

beforeAll(() => setAppLocale('en'));

const GREEN = { accent: 'rgb(1, 2, 3)', soft: 'rgb(4, 5, 6)', ink: 'rgb(7, 8, 9)' };
const TABS: TrayTab[] = [
  { id: 'a', label: 'Alpha', tint: GREEN },
  { id: 'b', label: 'Beta', tint: GREEN },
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

  it('selects by click and moves with the arrow keys, wrapping at the ends, Home and End', () => {
    const onSelect = frame('a');
    fireEvent.click(screen.getByTestId('tray-tab-c'));
    expect(onSelect).toHaveBeenLastCalledWith('c');

    const list = screen.getByRole('tablist');
    fireEvent.keyDown(list, { key: 'ArrowRight' });
    expect(onSelect).toHaveBeenLastCalledWith('b');
    fireEvent.keyDown(list, { key: 'ArrowLeft' });
    expect(onSelect).toHaveBeenLastCalledWith('c');
    fireEvent.keyDown(list, { key: 'End' });
    expect(onSelect).toHaveBeenLastCalledWith('c');
    fireEvent.keyDown(list, { key: 'Home' });
    expect(onSelect).toHaveBeenLastCalledWith('a');
    expect(document.activeElement).toBe(screen.getByTestId('tray-tab-a'));
  });

  it('only the active tab takes the tint, and the rule above the tabs takes the same colour', () => {
    frame('a');
    expect(screen.getByTestId('tray-tab-a')).toHaveStyle({ color: GREEN.ink, background: GREEN.soft });
    expect(screen.getByTestId('tray-tab-b')).not.toHaveStyle({ color: GREEN.ink });
    expect(screen.getByTestId('tray-rule')).toHaveStyle({ background: GREEN.accent });
  });

  it('shows no rule while the active tab has no tint', () => {
    frame('c');
    expect(screen.queryByTestId('tray-rule')).toBeNull();
  });

  it('colours the side column edge instead of a rule on a landscape phone', () => {
    frame('a', vi.fn(), 'side');
    expect(screen.queryByTestId('tray-rule')).toBeNull();
    expect(screen.getByTestId('tray')).toHaveStyle({ borderLeft: `3px solid ${GREEN.accent}` });
  });

  it('the phone sheet pulls up and down by its handle', () => {
    frame('a', vi.fn(), 'sheet');
    const handle = screen.getByTestId('tray-handle');
    expect(screen.getByTestId('tray-panel')).toHaveAttribute('data-expanded', 'false');
    fireEvent.click(handle);
    expect(screen.getByTestId('tray-panel')).toHaveAttribute('data-expanded', 'true');
  });
});
