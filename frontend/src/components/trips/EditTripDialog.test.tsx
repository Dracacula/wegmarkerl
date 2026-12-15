import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import i18n from '@/i18n';
import { ToastProvider } from '@/components/ui';
import { api } from '@/lib/api';
import type { AuthMeDto, TripDetailDto } from '@/lib/types';
import { EditTripDialog, type EditableTrip } from './EditTripDialog';

const mockSetAtlasWaiting = vi.fn();

vi.mock('@/app/AuthContext', () => ({
  useOptionalAuth: () => ({
    user: {
      id: 'user-1',
      email: 'alex@example.com',
      displayName: 'Alex',
      role: 'User',
      locale: 'en',
      csrfToken: 'tok',
      atlasWaiting: 0,
    },
    status: null,
    loading: false,
    isOfflineSession: false,
    refresh: vi.fn(),
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    updateLocale: vi.fn(),
    setAtlasWaiting: mockSetAtlasWaiting,
  }),
}));

const BASE_TRIP: EditableTrip = {
  id: 'trip-1',
  title: 'Vienna Long Weekend',
  description: 'Coffee houses and museums',
  startDate: '2026-06-10',
  endDate: '2026-06-14',
};

function makeUpdatedTrip(overrides: Partial<TripDetailDto> = {}): TripDetailDto {
  return {
    id: BASE_TRIP.id,
    title: BASE_TRIP.title,
    description: BASE_TRIP.description,
    startDate: BASE_TRIP.startDate,
    endDate: BASE_TRIP.endDate,
    coverAttachmentId: null,
    generalNotes: null,
    role: 'Owner',
    rowVersion: 2,
    categories: [],
    days: [],
    attachments: [],
    members: [],
    ...overrides,
  };
}

function renderDialog(
  options: {
    trip?: EditableTrip;
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
    onSaved?: (updated: TripDetailDto) => void;
    queryClient?: QueryClient;
  } = {}
) {
  const queryClient =
    options.queryClient ??
    new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });
  const onOpenChange = options.onOpenChange ?? vi.fn();
  const onSaved = options.onSaved ?? vi.fn();

  const result = render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <EditTripDialog
          open={options.open ?? true}
          onOpenChange={onOpenChange}
          trip={options.trip ?? BASE_TRIP}
          onSaved={onSaved}
        />
      </ToastProvider>
    </QueryClientProvider>
  );

  return { ...result, queryClient, onOpenChange, onSaved };
}

describe('EditTripDialog', () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    mockSetAtlasWaiting.mockReset();
    await i18n.changeLanguage('en');
  });

  it('pre-fills title, description, start date, and end date', () => {
    renderDialog();

    expect(screen.getByLabelText('Trip title')).toHaveValue('Vienna Long Weekend');
    expect(screen.getByLabelText(/Description/)).toHaveValue('Coffee houses and museums');
    expect(screen.getByLabelText(/Start date/)).toHaveValue('2026-06-10');
    expect(screen.getByLabelText(/End date/)).toHaveValue('2026-06-14');
    expect(screen.queryByRole('checkbox', { name: /Shift plan day dates/i })).toBeNull();
  });

  it('validates empty title on submit without disabling the Save button', () => {
    const updateSpy = vi.spyOn(api.trips, 'update');
    renderDialog();

    const titleInput = screen.getByLabelText('Trip title');
    fireEvent.change(titleInput, { target: { value: '   ' } });

    const saveButton = screen.getByRole('button', { name: 'Save' });
    expect(saveButton).not.toBeDisabled();

    fireEvent.click(saveButton);

    expect(screen.getByRole('alert')).toHaveTextContent('Enter a trip title.');
    expect(titleInput).toHaveAttribute('aria-invalid', 'true');
    expect(updateSpy).not.toHaveBeenCalled();
  });

  it('validates endDate >= startDate on submit with an inline error', () => {
    const updateSpy = vi.spyOn(api.trips, 'update');
    renderDialog();

    const endInput = screen.getByLabelText(/End date/);
    fireEvent.change(endInput, { target: { value: '2026-06-05' } });

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(screen.getByRole('alert')).toHaveTextContent(
      'End date must be on or after the start date.'
    );
    expect(endInput).toHaveAttribute('aria-invalid', 'true');
    expect(updateSpy).not.toHaveBeenCalled();
  });

  it('shows shiftDays checkbox (default checked) when startDate changes and submits shiftDays', async () => {
    const updated = makeUpdatedTrip({
      startDate: '2026-06-12',
      endDate: '2026-06-16',
    });
    const updateSpy = vi.spyOn(api.trips, 'update').mockResolvedValue(updated);
    const meSpy = vi.spyOn(api.auth, 'me').mockResolvedValue({
      id: 'user-1',
      email: 'alex@example.com',
      displayName: 'Alex',
      role: 'User',
      locale: 'en',
      csrfToken: 'tok',
      atlasWaiting: 2,
    } satisfies AuthMeDto);

    const { queryClient, onOpenChange, onSaved } = renderDialog();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

    fireEvent.change(screen.getByLabelText(/Start date/), {
      target: { value: '2026-06-12' },
    });
    fireEvent.change(screen.getByLabelText(/End date/), {
      target: { value: '2026-06-16' },
    });

    const shiftCheckbox = screen.getByRole('checkbox', {
      name: /Shift plan day dates/i,
    });
    expect(shiftCheckbox).toBeChecked();

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith('trip-1', {
        title: 'Vienna Long Weekend',
        description: 'Coffee houses and museums',
        startDate: '2026-06-12',
        endDate: '2026-06-16',
        shiftDays: true,
      });
    });

    await waitFor(() => {
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    expect(onSaved).toHaveBeenCalledWith(updated);
    expect(queryClient.getQueryData(['trip', 'trip-1'])).toEqual(updated);
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['trips'] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['atlas'], exact: true });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['atlas', 'journal'] });

    await waitFor(() => {
      expect(meSpy).toHaveBeenCalledTimes(1);
      expect(mockSetAtlasWaiting).toHaveBeenCalledWith(2);
    });
  });

  it('sends shiftDays: false when the user unchecks shiftDays', async () => {
    const updated = makeUpdatedTrip({ startDate: '2026-06-12' });
    const updateSpy = vi.spyOn(api.trips, 'update').mockResolvedValue(updated);
    vi.spyOn(api.auth, 'me').mockResolvedValue({
      id: 'user-1',
      email: 'alex@example.com',
      displayName: 'Alex',
      role: 'User',
      locale: 'en',
      csrfToken: 'tok',
      atlasWaiting: 0,
    });

    renderDialog();

    fireEvent.change(screen.getByLabelText(/Start date/), {
      target: { value: '2026-06-12' },
    });
    const shiftCheckbox = screen.getByRole('checkbox', {
      name: /Shift plan day dates/i,
    });
    fireEvent.click(shiftCheckbox);
    expect(shiftCheckbox).not.toBeChecked();

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith('trip-1', {
        title: 'Vienna Long Weekend',
        description: 'Coffee houses and museums',
        startDate: '2026-06-12',
        endDate: '2026-06-14',
        shiftDays: false,
      });
    });
  });

  it('does not show shiftDays when trip had no initial startDate', () => {
    renderDialog({
      trip: { ...BASE_TRIP, startDate: null, endDate: null },
    });

    fireEvent.change(screen.getByLabelText(/Start date/), {
      target: { value: '2026-07-01' },
    });

    expect(screen.queryByRole('checkbox', { name: /Shift plan day dates/i })).toBeNull();
  });

  it('allows clearing start date, end date, and description to null', async () => {
    const updated = makeUpdatedTrip({
      description: null,
      startDate: null,
      endDate: null,
    });
    const updateSpy = vi.spyOn(api.trips, 'update').mockResolvedValue(updated);
    vi.spyOn(api.auth, 'me').mockResolvedValue({
      id: 'user-1',
      email: 'alex@example.com',
      displayName: 'Alex',
      role: 'User',
      locale: 'en',
      csrfToken: 'tok',
      atlasWaiting: 0,
    });

    renderDialog();

    fireEvent.change(screen.getByLabelText(/Description/), {
      target: { value: '   ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Clear start date' }));
    fireEvent.click(screen.getByRole('button', { name: 'Clear end date' }));

    expect(screen.getByLabelText(/Start date/)).toHaveValue('');
    expect(screen.getByLabelText(/End date/)).toHaveValue('');
    expect(screen.queryByRole('checkbox', { name: /Shift plan day dates/i })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith('trip-1', {
        title: 'Vienna Long Weekend',
        description: null,
        startDate: null,
        endDate: null,
        shiftDays: false,
      });
    });
  });

  it('shows inline error on API failure without closing or losing user edits', async () => {
    vi.spyOn(api.trips, 'update').mockRejectedValue(new Error('Network unavailable'));
    const { onOpenChange } = renderDialog();

    const titleInput = screen.getByLabelText('Trip title');
    fireEvent.change(titleInput, { target: { value: 'Salzburg Autumn' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Network unavailable');
    });

    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    expect(titleInput).toHaveValue('Salzburg Autumn');
  });

  it('preserves in-progress edits when trip prop updates while open, and resets on reopen or trip switch', () => {
    const { rerender, queryClient, onOpenChange, onSaved } = renderDialog();

    const titleInput = screen.getByLabelText('Trip title');
    const descInput = screen.getByLabelText(/Description/);
    fireEvent.change(titleInput, { target: { value: 'Draft Title' } });
    fireEvent.change(descInput, { target: { value: 'Draft Notes' } });

    // Background refetch updates the trip prop with the same id while open.
    const refetchedTrip: EditableTrip = {
      ...BASE_TRIP,
      title: 'Server Updated Title',
      description: 'Server Updated Description',
    };
    rerender(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <EditTripDialog
            open={true}
            onOpenChange={onOpenChange}
            trip={refetchedTrip}
            onSaved={onSaved}
          />
        </ToastProvider>
      </QueryClientProvider>
    );

    expect(screen.getByLabelText('Trip title')).toHaveValue('Draft Title');
    expect(screen.getByLabelText(/Description/)).toHaveValue('Draft Notes');

    // Switching to a different trip.id while open resets fields to the new trip.
    const otherTrip: EditableTrip = {
      id: 'trip-2',
      title: 'Graz City Break',
      description: 'Clock tower and pumpkin seed oil',
      startDate: '2026-08-01',
      endDate: '2026-08-03',
    };
    rerender(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <EditTripDialog
            open={true}
            onOpenChange={onOpenChange}
            trip={otherTrip}
            onSaved={onSaved}
          />
        </ToastProvider>
      </QueryClientProvider>
    );

    expect(screen.getByLabelText('Trip title')).toHaveValue('Graz City Break');
    expect(screen.getByLabelText(/Description/)).toHaveValue('Clock tower and pumpkin seed oil');

    // Edit again, then close and reopen to verify form resets on false -> true transition.
    fireEvent.change(screen.getByLabelText('Trip title'), {
      target: { value: 'Unsaved Edit' },
    });

    rerender(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <EditTripDialog
            open={false}
            onOpenChange={onOpenChange}
            trip={otherTrip}
            onSaved={onSaved}
          />
        </ToastProvider>
      </QueryClientProvider>
    );

    rerender(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <EditTripDialog
            open={true}
            onOpenChange={onOpenChange}
            trip={otherTrip}
            onSaved={onSaved}
          />
        </ToastProvider>
      </QueryClientProvider>
    );

    expect(screen.getByLabelText('Trip title')).toHaveValue('Graz City Break');
  });
});
