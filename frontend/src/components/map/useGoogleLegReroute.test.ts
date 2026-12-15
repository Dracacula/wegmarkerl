import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useGoogleLegReroute } from './useGoogleLegReroute';
import type { TravelLegDto } from '@/lib/types';

const googleLeg = {
  id: 'l1',
  isManualOverride: false,
  routeGeoJson: JSON.stringify({
    type: 'Feature',
    properties: { provider: 'google' },
    geometry: { type: 'LineString', coordinates: [] },
  }),
} as unknown as TravelLegDto;

const day = (id: string) => ({ id, legs: [googleLeg] });

type Props = Parameters<typeof useGoogleLegReroute>[0];

describe('useGoogleLegReroute', () => {
  it('re-routes a day once per visit, even when its data is refetched or the attempt failed', () => {
    const reroute = vi.fn();
    const props: Props = { day: day('d1'), configLoaded: true, isGoogleMap: false, readOnly: false, reroute };
    const { rerender } = renderHook((p: Props) => useGoogleLegReroute(p), { initialProps: props });

    // Refetches hand over a new object for the same day (e.g. after a failed attempt's toast)
    rerender({ ...props, day: day('d1') });
    rerender({ ...props, day: day('d1') });
    expect(reroute).toHaveBeenCalledTimes(1);
    expect(reroute).toHaveBeenCalledWith('d1');

    rerender({ ...props, day: day('d2') });
    expect(reroute).toHaveBeenCalledTimes(2);
    expect(reroute).toHaveBeenLastCalledWith('d2');
  });

  it('waits for the config, so a Google map is never mistaken for another style while loading', () => {
    const reroute = vi.fn();
    const props: Props = { day: day('d1'), configLoaded: false, isGoogleMap: false, readOnly: false, reroute };
    const { rerender } = renderHook((p: Props) => useGoogleLegReroute(p), { initialProps: props });
    expect(reroute).not.toHaveBeenCalled();

    rerender({ ...props, configLoaded: true, isGoogleMap: true });
    expect(reroute).not.toHaveBeenCalled();
  });

  it('never re-routes for read-only members', () => {
    const reroute = vi.fn();
    renderHook(() =>
      useGoogleLegReroute({ day: day('d1'), configLoaded: true, isGoogleMap: false, readOnly: true, reroute })
    );
    expect(reroute).not.toHaveBeenCalled();
  });
});
