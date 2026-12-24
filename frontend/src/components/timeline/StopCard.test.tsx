import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@/i18n';
import i18n from '@/i18n';
import { ThemeProvider } from '@/theme/ThemeProvider';
import { StopCard } from './StopCard';
import type { TripDayDto, TripStopDto } from '@/lib/types';

function makeStop(overrides: Partial<TripStopDto> = {}): TripStopDto {
  return {
    id: 's1',
    tripDayId: 'd1',
    categoryId: null,
    sortOrder: 0,
    title: 'Mirabell Gardens',
    startTime: '09:00',
    endTime: '10:00',
    isTimeFixed: false,
    latitude: null,
    longitude: null,
    address: null,
    websiteUrl: null,
    bookingRef: null,
    metadataJson: null,
    notes: null,
    isPrivateNotes: false,
    rowVersion: 1,
    attachments: [],
    ...overrides,
  };
}

function makeDay(stops: TripStopDto[]): TripDayDto {
  return {
    id: 'd1',
    kind: 'Day',
    date: '2026-12-20',
    title: 'Day 1',
    sortOrder: 0,
    notes: null,
    stops,
    legs:
      stops.length >= 2
        ? [
            {
              id: 'l1',
              tripDayId: 'd1',
              fromStopId: stops[0].id,
              toStopId: stops[1].id,
              mode: 'Walk',
              isManualOverride: false,
              durationMinutes: 20,
              distanceMeters: 1500,
              routeGeoJson: null,
              carrier: null,
              lineOrFlightNumber: null,
              departureTime: null,
              arrivalTime: null,
              bookingRef: null,
              notes: null,
              routingStatus: 'Calculated',
            },
          ]
        : [],
  };
}

function wrap(ui: React.ReactElement) {
  return <ThemeProvider>{ui}</ThemeProvider>;
}

describe('StopCard schedule features', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
  });

  it('does not redraw with its page, only when something about it changed', () => {
    const drawn = vi.fn();
    const stop = Object.defineProperty(makeStop(), 'title', { get: () => (drawn(), 'Mirabell Gardens') });
    const days = [makeDay([stop])];
    const onSelect = vi.fn();
    function Page() {
      const [selected, setSelected] = useState(false);
      const [, setOther] = useState(0);
      return (
        <>
          <button onClick={() => setOther((n) => n + 1)}>other</button>
          <button onClick={() => setSelected(true)}>pick</button>
          <StopCard stop={stop} index={0} days={days} selected={selected} onSelect={onSelect} />
        </>
      );
    }
    render(wrap(<Page />));
    drawn.mockClear();

    fireEvent.click(screen.getByText('other'));
    expect(drawn).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('pick'));
    expect(drawn).toHaveBeenCalled();
  });

  it('says which stop was tapped', () => {
    const stop = makeStop({ id: 's7' });
    const onSelect = vi.fn();
    render(wrap(<StopCard stop={stop} index={0} days={[makeDay([stop])]} onSelect={onSelect} />));
    fireEvent.click(screen.getByText('Mirabell Gardens'));
    expect(onSelect).toHaveBeenCalledWith('s7');
  });

  it('renders an inset fixed-time plate with sr-only label and no lock icon in the time column', () => {
    const fixedStop = makeStop({
      startTime: '11:30',
      endTime: '12:45',
      isTimeFixed: true,
      isPrivateNotes: false,
    });
    const day = makeDay([fixedStop]);

    render(
      wrap(
        <StopCard
          stop={fixedStop}
          index={0}
          day={day}
          days={[day]}
          readOnly
          onSelect={vi.fn()}
        />
      )
    );

    const srLabel = screen.getByText('Fixed time');
    expect(srLabel.className).toContain('sr-only');
    const plate = srLabel.parentElement!;
    // No lock icon inside the time plate (Lock is reserved for private notes)
    expect(plate.querySelector('svg')).toBeNull();
  });

  it('shows +1 superscript when endTime is earlier than startTime (overnight stop)', () => {
    const overnightStop = makeStop({
      startTime: '22:00',
      endTime: '01:15',
    });
    const day = makeDay([overnightStop]);

    render(
      wrap(
        <StopCard
          stop={overnightStop}
          index={0}
          day={day}
          days={[day]}
          readOnly
          onSelect={vi.fn()}
        />
      )
    );

    expect(screen.getByText('22:00')).toBeTruthy();
    expect(screen.getByText('01:15')).toBeTruthy();
    expect(screen.getByText('+1')).toBeTruthy();
  });

  it('disables Fixed time toggle when start time is empty, auto-resets it when cleared, and saves isTimeFixed', async () => {
    const stop = makeStop({ startTime: '09:00', endTime: '10:00', isTimeFixed: true });
    const day = makeDay([stop]);
    const onUpdateTime = vi.fn().mockResolvedValue(undefined);

    render(
      wrap(
        <StopCard
          stop={stop}
          index={0}
          day={day}
          days={[day]}
          onSelect={vi.fn()}
          onUpdateTime={onUpdateTime}
        />
      )
    );

    fireEvent.click(screen.getByRole('button', { name: 'Edit time' }));

    const fixedSwitch = document.getElementById('fixed-s1') as HTMLButtonElement;
    expect(fixedSwitch).toHaveAttribute('aria-checked', 'true');
    expect(fixedSwitch).not.toBeDisabled();

    // Clearing start time resets fixed toggle and disables it
    const startInput = document.getElementById('st-s1') as HTMLInputElement;
    fireEvent.change(startInput, { target: { value: '' } });
    expect(fixedSwitch).toHaveAttribute('aria-checked', 'false');
    expect(fixedSwitch).toBeDisabled();

    // Re-entering start time and toggling fixed back on
    fireEvent.change(startInput, { target: { value: '09:30' } });
    expect(fixedSwitch).not.toBeDisabled();
    fireEvent.click(fixedSwitch);
    expect(fixedSwitch).toHaveAttribute('aria-checked', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(onUpdateTime).toHaveBeenCalledWith('s1', '09:30', '10:00', true);
    });
  });

  it('shows "Save and adjust following" only when the edited time introduces a downstream shift', async () => {
    const s1 = makeStop({ id: 's1', sortOrder: 0, startTime: '09:00', endTime: '10:00' });
    const s2 = makeStop({
      id: 's2',
      sortOrder: 1,
      title: 'Café Tomaselli',
      startTime: '10:30',
      endTime: '11:30',
    });
    const day = makeDay([s1, s2]);
    const onUpdateTime = vi.fn().mockResolvedValue(undefined);
    const onSaveAndAdjustFollowing = vi.fn().mockResolvedValue(undefined);

    render(
      wrap(
        <StopCard
          stop={s1}
          index={0}
          day={day}
          days={[day]}
          onSelect={vi.fn()}
          onUpdateTime={onUpdateTime}
          onSaveAndAdjustFollowing={onSaveAndAdjustFollowing}
        />
      )
    );

    fireEvent.click(screen.getByRole('button', { name: 'Edit time' }));

    // Initially 10:00 + 20 min walk = 10:20 <= 10:30 (no conflict), so button is hidden
    expect(screen.queryByRole('button', { name: 'Save and adjust following' })).toBeNull();

    // Extend s1 end time to 10:30 -> 10:30 + 20 min = 10:50 > 10:30, button appears!
    fireEvent.change(document.getElementById('et-s1') as HTMLInputElement, {
      target: { value: '10:30' },
    });

    const adjustBtn = screen.getByRole('button', { name: 'Save and adjust following' });
    expect(adjustBtn).toBeTruthy();

    fireEvent.click(adjustBtn);
    await waitFor(() => {
      expect(onSaveAndAdjustFollowing).toHaveBeenCalledWith(
        expect.objectContaining({
          stopId: 's1',
          startTime: '09:00',
          endTime: '10:30',
          isTimeFixed: false,
        }),
        expect.objectContaining({
          changes: [
            expect.objectContaining({
              stopId: 's2',
              newStartTime: '10:50',
              newEndTime: '11:50',
            }),
          ],
        })
      );
    });
  });

  it('shows inline opening-hours warning cue only when showScheduleStatus is true', () => {
    const stop = makeStop({ title: 'Café Tomaselli' });
    const day = makeDay([stop]);

    const { rerender } = render(
      wrap(
        <StopCard
          stop={stop}
          index={0}
          day={day}
          days={[day]}
          openingWarning={{ kind: 'before-open', nextOpenTime: '11:00' }}
          showScheduleStatus
          onSelect={vi.fn()}
        />
      )
    );
    expect(screen.getByText('Opens 11:00')).toBeTruthy();

    rerender(
      wrap(
        <StopCard
          stop={stop}
          index={0}
          day={day}
          days={[day]}
          openingWarning={{ kind: 'midday-break', nextOpenTime: '17:30' }}
          showScheduleStatus
          onSelect={vi.fn()}
        />
      )
    );
    expect(screen.getByText('Closed · opens 17:30')).toBeTruthy();

    rerender(
      wrap(
        <StopCard
          stop={stop}
          index={0}
          day={day}
          days={[day]}
          openingWarning={{ kind: 'runs-past-close', closeTime: '18:00' }}
          showScheduleStatus={false}
          onSelect={vi.fn()}
        />
      )
    );
    expect(screen.queryByText('Closes 18:00')).toBeNull();
  });

  it('includes outside-opening-hours warning in Save and adjust following proposal', async () => {
    const s1 = makeStop({ id: 's1', sortOrder: 0, startTime: '16:00', endTime: '16:30' });
    const s2 = makeStop({
      id: 's2',
      sortOrder: 1,
      title: 'Café Tomaselli',
      startTime: '17:00',
      endTime: '17:45',
      metadataJson: JSON.stringify({ openingHours: [{ from: '09:00', to: '18:00' }] }),
    });
    const day = makeDay([s1, s2]);
    const onSaveAndAdjustFollowing = vi.fn().mockResolvedValue(undefined);

    render(
      wrap(
        <StopCard
          stop={s1}
          index={0}
          day={day}
          days={[day]}
          onSelect={vi.fn()}
          onUpdateTime={vi.fn()}
          onSaveAndAdjustFollowing={onSaveAndAdjustFollowing}
        />
      )
    );

    fireEvent.click(screen.getByRole('button', { name: 'Edit time' }));
    // Push s1 end to 17:15 -> s2 shifts to 17:35–18:20 (past 18:00 closing time)
    fireEvent.change(document.getElementById('et-s1') as HTMLInputElement, {
      target: { value: '17:15' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Save and adjust following' }));
    await waitFor(() => {
      expect(onSaveAndAdjustFollowing).toHaveBeenCalledWith(
        expect.objectContaining({ stopId: 's1', endTime: '17:15' }),
        expect.objectContaining({
          warnings: [
            {
              kind: 'outside-opening-hours',
              stopId: 's2',
              stopTitle: 'Café Tomaselli',
              warning: { kind: 'runs-past-close', closeTime: '18:00' },
            },
          ],
        })
      );
    });
  });
});
