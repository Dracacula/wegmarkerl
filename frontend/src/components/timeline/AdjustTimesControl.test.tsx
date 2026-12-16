import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@/i18n';
import i18n from '@/i18n';
import { AdjustTimesControl, AnchorAdjustPreviewDialog } from './AdjustTimesControl';
import { DayCarryOverStrip } from './DayCarryOverStrip';
import type { TripDayDto, TripStopDto } from '@/lib/types';

vi.mock('@/lib/useBreakpoint', () => ({
  useBreakpoint: () => 'desktop',
}));

function makeStop(overrides: Partial<TripStopDto>): TripStopDto {
  return {
    id: 's1',
    tripDayId: 'd1',
    categoryId: null,
    sortOrder: 0,
    title: 'Stop',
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

function makeConflictDay(): TripDayDto {
  const s1 = makeStop({
    id: 's1',
    sortOrder: 0,
    title: 'Hohensalzburg Fortress',
    startTime: '11:30',
    endTime: '12:45',
    isTimeFixed: true,
    rowVersion: 2,
  });
  const s2 = makeStop({
    id: 's2',
    sortOrder: 1,
    title: 'Café Tomaselli',
    startTime: '12:50',
    endTime: '14:00',
    isTimeFixed: false,
    rowVersion: 3,
  });
  const s3 = makeStop({
    id: 's3',
    sortOrder: 2,
    title: 'Concert Hall',
    startTime: '14:15',
    endTime: '16:00',
    isTimeFixed: true,
    rowVersion: 4,
  });

  return {
    id: 'd1',
    kind: 'Day',
    date: '2026-12-20',
    title: 'Salzburg Old Town',
    sortOrder: 0,
    notes: null,
    stops: [s1, s2, s3],
    legs: [
      {
        id: 'l1',
        tripDayId: 'd1',
        fromStopId: 's1',
        toStopId: 's2',
        mode: 'Walk',
        isManualOverride: false,
        durationMinutes: 18,
        distanceMeters: 1300,
        routeGeoJson: null,
        carrier: null,
        lineOrFlightNumber: null,
        departureTime: null,
        arrivalTime: null,
        bookingRef: null,
        notes: null,
        routingStatus: 'Calculated',
      },
      {
        id: 'l2',
        tripDayId: 'd1',
        fromStopId: 's2',
        toStopId: 's3',
        mode: 'Walk',
        isManualOverride: false,
        durationMinutes: 15,
        distanceMeters: 1000,
        routeGeoJson: null,
        carrier: null,
        lineOrFlightNumber: null,
        departureTime: null,
        arrivalTime: null,
        bookingRef: null,
        notes: null,
        routingStatus: 'Calculated',
      },
    ],
  };
}

describe('AdjustTimesControl', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
  });

  it('opens preview showing proposed diff, fixed anchors, and warnings, then applies on click', async () => {
    const day = makeConflictDay();
    const onApply = vi.fn().mockResolvedValue(undefined);

    render(
      <AdjustTimesControl
        day={day}
        conflictCount={1}
        hasPendingRoutes={false}
        canAdjustTimes
        onApply={onApply}
      />
    );

    expect(screen.getByText('1 time conflict')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Adjust times' }));

    // Proposed shift for Café Tomaselli: 12:50–14:00 -> 13:03–14:13
    expect(screen.getByText('Café Tomaselli')).toBeTruthy();
    expect(screen.getByText('12:50–14:00')).toBeTruthy();
    expect(screen.getByText('13:03–14:13')).toBeTruthy();

    // Fixed anchors shown as unchanged
    expect(screen.getByText('Fixed times (unchanged)')).toBeTruthy();
    expect(screen.getByText('Hohensalzburg Fortress')).toBeTruthy();
    expect(screen.getByText('Concert Hall')).toBeTruthy();

    // Collision warning because 14:13 + 15 min walk = 14:28 > Concert Hall 14:15 (13 min short)
    expect(screen.getByRole('alert')).toHaveTextContent(
      /Café Tomaselli won't fit before Concert Hall \(14:15, 13 min short\)/
    );

    fireEvent.click(screen.getByRole('button', { name: 'Apply changes' }));
    await waitFor(() => {
      expect(onApply).toHaveBeenCalledWith(
        expect.objectContaining({
          changes: [
            expect.objectContaining({
              stopId: 's2',
              newStartTime: '13:03',
              newEndTime: '14:13',
            }),
          ],
        })
      );
    });
  });

  it('disables Adjust times while routes are Pending or when offline, and hides it for Viewers', () => {
    const day = makeConflictDay();

    const { rerender } = render(
      <AdjustTimesControl
        day={day}
        conflictCount={1}
        hasPendingRoutes
        canAdjustTimes
        onApply={vi.fn()}
      />
    );
    expect(screen.getByText('Checking travel times…')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Adjust times' })).toBeDisabled();

    // Offline Editor/Owner: conflicts visible, Adjust times disabled with offline hint
    rerender(
      <AdjustTimesControl
        day={day}
        conflictCount={2}
        hasPendingRoutes={false}
        canAdjustTimes
        adjustDisabledOffline
        onApply={vi.fn()}
      />
    );
    expect(screen.getByText('2 time conflicts')).toBeTruthy();
    const offlineBtn = screen.getByRole('button', { name: 'Adjust times' });
    expect(offlineBtn).toBeDisabled();
    expect(offlineBtn).toHaveAttribute('title', 'Go online to adjust times');

    // Viewer: conflicts visible, Adjust times hidden
    rerender(
      <AdjustTimesControl
        day={day}
        conflictCount={2}
        hasPendingRoutes={false}
        canAdjustTimes={false}
        onApply={vi.fn()}
      />
    );
    expect(screen.getByText('2 time conflicts')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Adjust times' })).toBeNull();
  });

  it('displays outside-opening-hours warnings in AdjustTimesControl and AnchorAdjustPreviewDialog', () => {
    const day = makeConflictDay();
    // Café Tomaselli shifts from 12:50–14:00 to 13:03–14:13 -> closes at 14:00!
    day.stops[1] = {
      ...day.stops[1],
      metadataJson: JSON.stringify({ openingHours: [{ from: '09:00', to: '14:00' }] }),
    };

    render(
      <AdjustTimesControl
        day={day}
        conflictCount={1}
        hasPendingRoutes={false}
        canAdjustTimes
        onApply={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Adjust times' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/Café Tomaselli closes at 14:00/);

    render(
      <AnchorAdjustPreviewDialog
        open
        onOpenChange={vi.fn()}
        anchorEdit={{ stopId: 's1', startTime: '11:30', endTime: '12:45', isTimeFixed: true }}
        anchorStop={day.stops[0]}
        proposal={{
          changes: [
            {
              stopId: 's2',
              title: 'Café Tomaselli',
              rowVersion: 3,
              oldStartTime: '12:50',
              oldEndTime: '14:00',
              newStartTime: '15:00',
              newEndTime: '16:10',
              crossesMidnight: false,
            },
          ],
          fixedAnchors: [],
          warnings: [
            {
              kind: 'outside-opening-hours',
              stopId: 's2',
              stopTitle: 'Café Tomaselli',
              warning: { kind: 'midday-break', nextOpenTime: '17:30' },
            },
          ],
        }}
        onApply={vi.fn()}
      />
    );

    expect(
      screen.getByText('Café Tomaselli is closed then — reopens at 17:30')
    ).toBeTruthy();
  });
});

describe('DayCarryOverStrip', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
  });

  it('jumps to source day/stop on click and respects showScheduleStatus visibility', () => {
    const onJumpToSource = vi.fn();
    const carryOver = {
      sourceDayId: 'd1',
      sourceDayTitle: 'Day 1',
      sourceStopId: 's-night',
      sourceStopTitle: 'Night Train',
      kind: 'leg' as const,
      legMode: 'Train' as const,
      untilMinutes: 7 * 60 + 15,
      untilTime: '07:15',
    };

    const { rerender } = render(
      <DayCarryOverStrip
        carryOver={carryOver}
        status={{ kind: 'short', shortfallMinutes: 15 }}
        showScheduleStatus
        onJumpToSource={onJumpToSource}
      />
    );

    const btn = screen.getByRole('button', { name: 'Jump to Day 1, Night Train' });
    expect(btn).toHaveTextContent('From Day 1 · Train arriving 07:15');
    expect(screen.getByText('15 min short')).toBeTruthy();

    fireEvent.click(btn);
    expect(onJumpToSource).toHaveBeenCalledWith('d1', 's-night');

    // SharedTripViewer mode: carry-over strip stays visible, conflict text hidden
    rerender(
      <DayCarryOverStrip
        carryOver={carryOver}
        status={{ kind: 'short', shortfallMinutes: 15 }}
        showScheduleStatus={false}
        onJumpToSource={onJumpToSource}
      />
    );
    expect(screen.getByRole('button', { name: 'Jump to Day 1, Night Train' })).toBeTruthy();
    expect(screen.queryByText('15 min short')).toBeNull();
  });
});
