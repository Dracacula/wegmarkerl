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

  it('shows Departure and Arrival inputs for Train/Transit/Flight/Custom and preserves them on save', async () => {
    const onUpdateLeg = vi.fn().mockResolvedValue(undefined);
    const trainLeg: TravelLegDto = {
      ...sampleLeg,
      mode: 'Train',
      isManualOverride: true,
      durationMinutes: 525,
      departureTime: '22:30:00',
      arrivalTime: '07:15:00',
      carrier: 'ÖBB',
      lineOrFlightNumber: 'NJ 466',
    };

    render(<RouteConnector leg={trainLeg} onUpdateLeg={onUpdateLeg} />);

    // Pill displays overnight +1 marker for non-flight overnight leg
    const pill = screen.getByRole('button', { name: /NJ 466/i });
    expect(pill).toHaveTextContent('22:30');
    expect(pill).toHaveTextContent('07:15');
    expect(pill).toHaveTextContent('+1');

    fireEvent.click(pill);

    const depInput = document.getElementById('leg-dep-leg-1') as HTMLInputElement;
    const arrInput = document.getElementById('leg-arr-leg-1') as HTMLInputElement;
    expect(depInput.value).toBe('22:30');
    expect(arrInput.value).toBe('07:15');

    // Editing carrier without touching departure/arrival preserves stored times
    const carrierInput = document.getElementById('leg-car-leg-1') as HTMLInputElement;
    fireEvent.change(carrierInput, { target: { value: 'Nightjet' } });
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));

    await waitFor(() => {
      expect(onUpdateLeg).toHaveBeenCalledWith(
        'leg-1',
        expect.objectContaining({
          carrier: 'Nightjet',
          departureTime: '22:30',
          arrivalTime: '07:15',
        })
      );
    });
  });

  it('omits +1 overnight marker for Flight legs even when arrivalTime < departureTime', () => {
    const flightLeg: TravelLegDto = {
      ...sampleLeg,
      mode: 'Flight',
      isManualOverride: true,
      durationMinutes: 540,
      departureTime: '14:00',
      arrivalTime: '11:30',
    };

    render(<RouteConnector leg={flightLeg} />);
    const pill = screen.getByRole('button', { name: /14:00/i });
    expect(pill).toHaveTextContent('14:00');
    expect(pill).toHaveTextContent('11:30');
    expect(pill.textContent).not.toContain('+1');
  });

  it('renders inline free-gap and conflict cues when showScheduleStatus is true and hides them when false', () => {
    const { rerender } = render(
      <RouteConnector
        leg={sampleLeg}
        showScheduleStatus
        scheduleStatus={{ kind: 'free-gap', freeMinutes: 5 }}
      />
    );
    expect(screen.getByText('5 min free')).toBeTruthy();

    rerender(
      <RouteConnector
        leg={sampleLeg}
        showScheduleStatus
        scheduleStatus={{ kind: 'short', shortfallMinutes: 13 }}
      />
    );
    expect(screen.getByText('13 min short')).toBeTruthy();

    rerender(
      <RouteConnector
        leg={sampleLeg}
        showScheduleStatus
        scheduleStatus={{ kind: 'missed-departure', shortfallMinutes: 10 }}
      />
    );
    expect(screen.getByText('10 min past departure')).toBeTruthy();

    rerender(
      <RouteConnector
        leg={sampleLeg}
        showScheduleStatus
        scheduleStatus={{ kind: 'out-of-order' }}
      />
    );
    expect(screen.getByText('Out of order')).toBeTruthy();

    // Hidden on SharedTripViewer (showScheduleStatus={false})
    rerender(
      <RouteConnector
        leg={sampleLeg}
        showScheduleStatus={false}
        scheduleStatus={{ kind: 'short', shortfallMinutes: 13 }}
      />
    );
    expect(screen.queryByText('13 min short')).toBeNull();
  });

  it('says at which place a new stop goes', () => {
    const onInsertStopBetween = vi.fn();
    render(<RouteConnector leg={sampleLeg} insertIndex={4} onInsertStopBetween={onInsertStopBetween} />);
    fireEvent.click(screen.getByRole('button', { name: i18n.t('timeline.insertStopHere') }));
    expect(onInsertStopBetween).toHaveBeenCalledWith(4);
  });
});
