import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import '@/i18n';
import { ThemeProvider } from '@/theme/ThemeProvider';
import { ToastProvider } from '@/components/ui';
import { StopDetailDrawer, type StopDetailDrawerProps } from './StopDetailDrawer';
import type { CategoryDto, TripStopDto } from '@/lib/types';

function makeStop(overrides: Partial<TripStopDto> = {}): TripStopDto {
  return {
    id: 'stop-1',
    tripDayId: 'day-1',
    categoryId: 'cat-1',
    sortOrder: 0,
    title: 'Kunsthistorisches Museum',
    startTime: '09:00',
    endTime: '11:30',
    isTimeFixed: false,
    latitude: 48.2038,
    longitude: 16.3618,
    address: 'Maria-Theresien-Platz, Vienna',
    websiteUrl: 'https://www.khm.at',
    bookingRef: 'KHM-42',
    metadataJson: null,
    notes: 'Meet at main entrance',
    isPrivateNotes: false,
    rowVersion: 1,
    attachments: [],
    ...overrides,
  };
}

const BASE_CATEGORIES: CategoryDto[] = [
  {
    id: 'cat-1',
    tripId: null,
    translationKey: null,
    name: 'Museum',
    icon: 'landmark',
    colorHex: '#1B5E4B',
    sortOrder: 0,
  },
];

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return (
    <QueryClientProvider client={qc}>
      <ThemeProvider>
        <ToastProvider>{ui}</ToastProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

describe('StopDetailDrawer state preservation & null-clearing payload', () => {
  it('preserves unsaved edits and inline-created category across background stop/categories refetches', async () => {
    const newCat: CategoryDto = {
      id: 'cat-new',
      tripId: 'trip-1',
      translationKey: null,
      name: 'Coffee',
      icon: 'map-pin',
      colorHex: '#1B5E4B',
      sortOrder: 1,
    };

    const onSaveStop = vi.fn().mockResolvedValue(undefined);
    const onCreateCategory = vi.fn().mockResolvedValue(newCat);
    const onOpenChange = vi.fn();

    const baseProps: StopDetailDrawerProps = {
      open: true,
      onOpenChange,
      tripId: 'trip-1',
      stop: makeStop(),
      categories: BASE_CATEGORIES,
      onSaveStop,
      onCreateCategory,
    };

    const { rerender } = render(wrap(<StopDetailDrawer {...baseProps} />));

    const titleInput = document.getElementById('stop-title') as HTMLInputElement;
    expect(titleInput.value).toBe('Kunsthistorisches Museum');

    fireEvent.change(titleInput, { target: { value: 'Edited Museum Title' } });
    expect(titleInput.value).toBe('Edited Museum Title');

    fireEvent.click(screen.getByRole('button', { name: /new category|neue kategorie/i }));
    const catNameInput = screen.getByPlaceholderText(/category name|kategoriename/i);
    fireEvent.change(catNameInput, { target: { value: 'Coffee' } });
    fireEvent.click(screen.getByRole('button', { name: /^create$|^erstellen$/i }));

    await waitFor(() => {
      expect(onCreateCategory).toHaveBeenCalledTimes(1);
    });

    // Simulate background refetch producing new stop object reference and updated categories array
    rerender(
      wrap(
        <StopDetailDrawer
          {...baseProps}
          stop={makeStop({ rowVersion: 2 })}
          categories={[...BASE_CATEGORIES, newCat]}
        />
      )
    );

    // Unsaved title edit must survive the refetch
    expect((document.getElementById('stop-title') as HTMLInputElement).value).toBe(
      'Edited Museum Title'
    );

    // Saving should include BOTH the unsaved title and the newly created categoryId
    const saveBtn = screen.getByRole('button', { name: /^save$|^speichern$/i });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(onSaveStop).toHaveBeenCalledWith(
        'stop-1',
        expect.objectContaining({
          title: 'Edited Museum Title',
          categoryId: 'cat-new',
        })
      );
    });
  });

  it('sends explicit null for cleared optional fields on save', async () => {
    const onSaveStop = vi.fn().mockResolvedValue(undefined);
    const onOpenChange = vi.fn();

    render(
      wrap(
        <StopDetailDrawer
          open
          onOpenChange={onOpenChange}
          tripId="trip-1"
          stop={makeStop()}
          categories={BASE_CATEGORIES}
          onSaveStop={onSaveStop}
        />
      )
    );

    fireEvent.change(document.getElementById('stop-start') as HTMLInputElement, {
      target: { value: '' },
    });
    fireEvent.change(document.getElementById('stop-end') as HTMLInputElement, {
      target: { value: '' },
    });
    fireEvent.change(document.getElementById('stop-address') as HTMLInputElement, {
      target: { value: '' },
    });

    const saveBtn = screen.getByRole('button', { name: /^save$|^speichern$/i });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(onSaveStop).toHaveBeenCalledWith(
        'stop-1',
        expect.objectContaining({
          startTime: null,
          endTime: null,
          isTimeFixed: false,
          address: null,
        })
      );
    });
  });

  it('toggles Fixed time switch, disables it when start time is empty, and auto-resets it when start time is cleared', async () => {
    const onSaveStop = vi.fn().mockResolvedValue(undefined);
    render(
      wrap(
        <StopDetailDrawer
          open
          onOpenChange={vi.fn()}
          tripId="trip-1"
          stop={makeStop({ startTime: '09:00', isTimeFixed: false })}
          categories={BASE_CATEGORIES}
          onSaveStop={onSaveStop}
        />
      )
    );

    const fixedSwitch = document.getElementById('stop-time-fixed') as HTMLButtonElement;
    expect(fixedSwitch).toBeTruthy();
    expect(fixedSwitch).toHaveAttribute('aria-checked', 'false');
    expect(fixedSwitch).not.toBeDisabled();

    fireEvent.click(fixedSwitch);
    expect(fixedSwitch).toHaveAttribute('aria-checked', 'true');

    // Clearing start time resets fixed time to false and disables the switch
    fireEvent.change(document.getElementById('stop-start') as HTMLInputElement, {
      target: { value: '' },
    });
    expect(fixedSwitch).toHaveAttribute('aria-checked', 'false');
    expect(fixedSwitch).toBeDisabled();

    // Setting start time again re-enables the switch and lets user fix it
    fireEvent.change(document.getElementById('stop-start') as HTMLInputElement, {
      target: { value: '10:15' },
    });
    expect(fixedSwitch).not.toBeDisabled();
    fireEvent.click(fixedSwitch);
    expect(fixedSwitch).toHaveAttribute('aria-checked', 'true');

    fireEvent.click(screen.getByRole('button', { name: /^save$|^speichern$/i }));
    await waitFor(() => {
      expect(onSaveStop).toHaveBeenCalledWith(
        'stop-1',
        expect.objectContaining({
          startTime: '10:15',
          isTimeFixed: true,
        })
      );
    });
  });

  it('edits multi-window opening hours up to 3 windows, shows +1 for overnight, drops incomplete rows, and preserves existing metadata', async () => {
    const onSaveStop = vi.fn().mockResolvedValue(undefined);
    const stop = makeStop({
      metadataJson: JSON.stringify({ checkIn: '15:00', customTag: 'keep-me' }),
    });

    render(
      wrap(
        <StopDetailDrawer
          open
          onOpenChange={vi.fn()}
          tripId="trip-1"
          stop={stop}
          categories={BASE_CATEGORIES}
          onSaveStop={onSaveStop}
        />
      )
    );

    const toggle = screen.getByRole('button', { name: /opening hours|öffnungszeiten/i });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    const saveBtn = screen.getByRole('button', { name: /^save$|^speichern$/i });
    expect(saveBtn).toBeDisabled();

    // Expanding seeds 1 empty row without making the form dirty
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(document.getElementById('stop-open-from-0')).toBeTruthy();
    expect(saveBtn).toBeDisabled();

    // Row 0: lunch window 11:30–14:30
    fireEvent.change(document.getElementById('stop-open-from-0') as HTMLInputElement, {
      target: { value: '11:30' },
    });
    fireEvent.change(document.getElementById('stop-open-to-0') as HTMLInputElement, {
      target: { value: '14:30' },
    });
    expect(saveBtn).not.toBeDisabled();

    // Add row 1: overnight dinner/bar 18:00–02:00 -> shows +1 cue
    const addBtn = screen.getByRole('button', { name: /add hours|zeitraum hinzufügen/i });
    fireEvent.click(addBtn);
    fireEvent.change(document.getElementById('stop-open-from-1') as HTMLInputElement, {
      target: { value: '18:00' },
    });
    fireEvent.change(document.getElementById('stop-open-to-1') as HTMLInputElement, {
      target: { value: '02:00' },
    });
    expect(screen.getByText('+1')).toBeTruthy();

    // Add row 2 (max 3): leave incomplete (only from set) -> Add button disappears, incomplete row dropped on save
    fireEvent.click(addBtn);
    expect(screen.queryByRole('button', { name: /add hours|zeitraum hinzufügen/i })).toBeNull();
    fireEvent.change(document.getElementById('stop-open-from-2') as HTMLInputElement, {
      target: { value: '20:00' },
    });

    fireEvent.click(saveBtn);
    await waitFor(() => {
      expect(onSaveStop).toHaveBeenCalledTimes(1);
    });
    const savedPayload = onSaveStop.mock.calls[0][1];
    expect(JSON.parse(savedPayload.metadataJson)).toEqual({
      checkIn: '15:00',
      customTag: 'keep-me',
      openingHours: [
        { from: '11:30', to: '14:30' },
        { from: '18:00', to: '02:00' },
      ],
    });
  });

  it('auto-expands existing opening hours and displays formatted read-only opening hours', () => {
    const stopWithHours = makeStop({
      metadataJson: JSON.stringify({
        openingHours: [
          { from: '11:30', to: '14:30' },
          { from: '18:00', to: '02:00' },
        ],
      }),
    });

    const { rerender } = render(
      wrap(
        <StopDetailDrawer
          open
          onOpenChange={vi.fn()}
          tripId="trip-1"
          stop={stopWithHours}
          categories={BASE_CATEGORIES}
          onSaveStop={vi.fn()}
        />
      )
    );

    const toggle = screen.getByRole('button', { name: /^opening hours$|^öffnungszeiten$/i });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect((document.getElementById('stop-open-from-0') as HTMLInputElement).value).toBe('11:30');
    expect((document.getElementById('stop-open-to-1') as HTMLInputElement).value).toBe('02:00');

    // Read-only view (e.g. SharedTripViewer) shows formatted opening hours with +1 cue
    rerender(
      wrap(
        <StopDetailDrawer
          open
          readOnly
          onOpenChange={vi.fn()}
          tripId="trip-1"
          stop={stopWithHours}
          categories={BASE_CATEGORIES}
          onSaveStop={vi.fn()}
        />
      )
    );
    expect(screen.getByText('11:30–14:30')).toBeTruthy();
    expect(screen.getByText('18:00–02:00')).toBeTruthy();
    expect(screen.getByText('+1')).toBeTruthy();
  });
});
