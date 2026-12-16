import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@/i18n';
import i18n from '@/i18n';
import { RouteConnector } from './RouteConnector';
import type { TravelLegDto } from '@/lib/types';

vi.mock('@/lib/useBreakpoint', () => ({
  useBreakpoint: () => 'desktop',
}));

const sampleLeg: TravelLegDto = {
  id: 'leg-1',
  tripDayId: 'day-1',
  fromStopId: 's1',
  toStopId: 's2',
  mode: 'Walk',
  isManualOverride: false,
  durationMinutes: 18,
  distanceMeters: 1400,
  routeGeoJson: null,
  carrier: null,
  lineOrFlightNumber: null,
  departureTime: null,
  arrivalTime: null,
  bookingRef: null,
  notes: null,
  routingStatus: 'Fallback',
};

describe('RouteConnector', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
  });

  it('sends forceRecalculate=true and isManualOverride=false when clicking Recalculate', async () => {
    const onUpdateLeg = vi.fn().mockResolvedValue(undefined);
    render(<RouteConnector leg={sampleLeg} onUpdateLeg={onUpdateLeg} />);

    fireEvent.click(screen.getByRole('button', { name: /18 min/i }));
    fireEvent.click(screen.getByRole('button', { name: /recalculate/i }));

    await waitFor(() => {
      expect(onUpdateLeg).toHaveBeenCalledWith(
        'leg-1',
        expect.objectContaining({
          mode: 'Walk',
          isManualOverride: false,
          forceRecalculate: true,
        })
      );
    });
  });

  it('auto-enables manual mode for unsupported modes and restores auto mode when switching back to a road mode', async () => {
    const onUpdateLeg = vi.fn().mockResolvedValue(undefined);
    render(<RouteConnector leg={sampleLeg} onUpdateLeg={onUpdateLeg} />);

    fireEvent.click(screen.getByRole('button', { name: /18 min/i }));

    // Switching Walk -> Flight turns on manual mode and clears old walking duration/distance.
    fireEvent.click(screen.getByRole('button', { name: /^flight$/i }));
    const manualSwitch = screen.getByRole('switch');
    expect(manualSwitch).toHaveAttribute('aria-checked', 'true');
    expect((screen.getByRole('spinbutton', { name: /duration/i }) as HTMLInputElement).value).toBe('');

    // Switching Flight -> Car resets manual mode back to false automatically.
    fireEvent.click(screen.getByRole('button', { name: /^car$/i }));
    expect(manualSwitch).toHaveAttribute('aria-checked', 'false');

    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
    await waitFor(() => {
      expect(onUpdateLeg).toHaveBeenCalledWith(
        'leg-1',
        expect.objectContaining({
          mode: 'Car',
          isManualOverride: false,
        })
      );
    });
  });

  it('keeps Transit and Train automatic when the active provider supports transit', async () => {
    const onUpdateLeg = vi.fn().mockResolvedValue(undefined);
    render(<RouteConnector leg={sampleLeg} supportsTransit onUpdateLeg={onUpdateLeg} />);

    fireEvent.click(screen.getByRole('button', { name: /18 min/i }));
    fireEvent.click(screen.getByRole('button', { name: /^train$/i }));

    expect(screen.getByRole('switch')).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));

    await waitFor(() => {
      expect(onUpdateLeg).toHaveBeenCalledWith(
        'leg-1',
        expect.objectContaining({
          mode: 'Train',
          isManualOverride: false,
        })
      );
    });
  });

  it('calls onFocusLeg when clicking the route pill', () => {
    const onFocusLeg = vi.fn();
    render(<RouteConnector leg={sampleLeg} onFocusLeg={onFocusLeg} />);

    fireEvent.click(screen.getByRole('button', { name: /18 min/i }));
    expect(onFocusLeg).toHaveBeenCalledWith('leg-1');
  });
});
