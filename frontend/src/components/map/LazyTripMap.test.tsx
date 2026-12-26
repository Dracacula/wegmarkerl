import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAppLocale } from '@/i18n';
import { TripMap } from './LazyTripMap';
import type { TripMapProps } from './TripMap';

const file = vi.hoisted(() => ({ reachable: false }));
vi.mock('./TripMap', () => ({
  get TripMap() {
    return file.reachable ? () => <p>the map</p> : undefined;
  },
}));

const page = () => (
  <>
    <p>the plan</p>
    <TripMap {...({} as TripMapProps)} />
  </>
);

describe('the map, loaded on its own', () => {
  beforeEach(async () => {
    await setAppLocale('en');
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => vi.restoreAllMocks());

  it('leaves the page alone when it cannot be loaded, and loads on another try', async () => {
    const { unmount } = render(page());
    expect(await screen.findByRole('button', { name: 'Retry' })).toBeInTheDocument();
    expect(screen.getByText('the plan')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('button', { name: 'Retry' })).toBeInTheDocument();

    file.reachable = true;
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('the map')).toBeInTheDocument();

    unmount();
    render(page());
    expect(await screen.findByText('the map')).toBeInTheDocument();
  });
});
