import { beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { setAppLocale } from '@/i18n';
import { MARKERS_TAB_TILES } from './MarkersTab';
import { MarkersTab } from './MarkersTab';

beforeAll(() => setAppLocale('en'));

describe('MarkersTab', () => {
  it('offers ribbon, chapter tab and sticky note, in that order, each a drag source', () => {
    render(<MarkersTab touch={false} wrap={false} full={false} canAdd={() => true} onAdd={vi.fn()} />);
    const tiles = screen.getAllByRole('button');
    expect(tiles.map((tile) => tile.getAttribute('data-marker-tile'))).toEqual(['ribbon', 'tab', 'sticky']);
    expect(tiles.map((tile) => tile.textContent)).toEqual(['Ribbon', 'Chapter tab', 'Sticky note']);
    expect(MARKERS_TAB_TILES).toEqual(['ribbon', 'tab', 'sticky']);
  });

  it('a tap or Enter adds that kind', () => {
    const onAdd = vi.fn();
    render(<MarkersTab touch={false} wrap={false} full={false} canAdd={() => true} onAdd={onAdd} />);
    fireEvent.click(screen.getByTestId('marker-tile-sticky'));
    expect(onAdd).toHaveBeenCalledWith('sticky');
  });

  it('at the cap every tile is off, says why, and cannot be dragged or tapped', () => {
    const onAdd = vi.fn();
    render(<MarkersTab touch={false} wrap={false} full canAdd={() => true} onAdd={onAdd} />);
    const tile = screen.getByTestId('marker-tile-ribbon');
    expect(tile).toHaveAttribute('aria-disabled', 'true');
    expect(tile).toHaveAttribute('title', expect.stringContaining('60'));
    expect(tile).not.toHaveAttribute('data-marker-tile');
    fireEvent.click(tile);
    expect(onAdd).not.toHaveBeenCalled();
  });

  it('turns off only the kinds the open page cannot take', () => {
    const onAdd = vi.fn();
    render(<MarkersTab touch={false} wrap={false} full={false} canAdd={(kind) => kind === 'tab'} onAdd={onAdd} />);
    expect(screen.getByTestId('marker-tile-ribbon')).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByTestId('marker-tile-sticky')).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(screen.getByTestId('marker-tile-tab'));
    expect(onAdd).toHaveBeenCalledExactlyOnceWith('tab');
  });
});
