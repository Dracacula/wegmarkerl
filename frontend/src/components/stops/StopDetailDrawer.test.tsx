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
});
