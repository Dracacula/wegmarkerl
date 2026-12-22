import { beforeAll, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { setAppLocale } from '@/i18n';
import { TRAY } from '../config/tray';
import { LAYOUTS } from '../domain/catalog';
import { LayoutPicker } from './LayoutPicker';
import { MarkersTab } from './MarkersTab';
import { TrayTile } from './TrayTile';

beforeAll(() => setAppLocale('en'));

const expectSharedTile = (tile: HTMLElement) => {
  expect(tile).toHaveAttribute('data-tray-tile');
  expect(tile.style.width).toBe(`${TRAY.tile.w}px`);
  expect(tile.style.height).toBe(`${TRAY.tile.h}px`);
  expect(tile.querySelector<HTMLElement>('[data-slot="thumb"]')!.style.height).toBe(`${TRAY.tile.thumbH}px`);
};

describe('toolbox tiles', () => {
  it('an item tile has the one size and thumbnail box', () => {
    render(<TrayTile testId="t" label="Map" icon={<svg />} touchAction="pan-x" onPick={vi.fn()} />);
    expectSharedTile(screen.getByTestId('t'));
  });

  it('layouts use the same tile, marked while chosen, with a page thumbnail that fits its box', () => {
    const [first, second] = LAYOUTS.filter((l) => !l.internal);
    render(<LayoutPicker currentLayoutId={first.id} suggested={[second.id]} touchAction="pan-x" onApply={vi.fn()} />);
    expectSharedTile(screen.getByTestId(`layout-${first.id}`));
    expect(screen.getByTestId(`layout-${first.id}`)).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId(`layout-${second.id}`)).toHaveAttribute('data-suggested', 'true');
    expect(TRAY.layout.thumb.h).toBeLessThanOrEqual(TRAY.tile.thumbH);
  });

  it('markers are plain tiles in the row, with no group caption to push them out of the toolbox', () => {
    render(<MarkersTab touch={false} wrap={false} full={false} canAdd={() => true} onAdd={vi.fn()} />);
    expectSharedTile(screen.getByTestId('marker-tile-sticky'));
    expect(screen.queryByRole('group')).toBeNull();
  });
});
