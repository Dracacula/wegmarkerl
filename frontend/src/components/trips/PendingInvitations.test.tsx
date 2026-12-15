import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import '@/i18n';
import { ToastProvider } from '@/components/ui';
import type { MyTripInvitationDto } from '@/lib/types';
import { PendingInvitations } from './PendingInvitations';

const listMineMock = vi.fn<() => Promise<MyTripInvitationDto[]>>();
const acceptMock = vi.fn();
const declineMock = vi.fn();

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return {
    ...actual,
    api: {
      ...actual.api,
      invitations: {
        listMine: () => listMineMock(),
        accept: (...args: unknown[]) => acceptMock(...args),
        decline: (...args: unknown[]) => declineMock(...args),
      },
    },
  };
});

vi.mock('@/lib/atlasCache', () => ({ invalidateAtlas: vi.fn(() => Promise.resolve()) }));

const invitation: MyTripInvitationDto = {
  id: 'inv-1',
  tripId: 'trip-1',
  tripTitle: 'Dolomites',
  invitedByDisplayName: 'Olga',
  role: 'Editor',
  createdAt: '2026-12-15T10:00:00Z',
};

function renderInvitations(enabled = true) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = vi.spyOn(qc, 'invalidateQueries');
  render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <PendingInvitations enabled={enabled} />
      </ToastProvider>
    </QueryClientProvider>
  );
  return { invalidate };
}

describe('PendingInvitations', () => {
  beforeEach(() => {
    listMineMock.mockReset().mockResolvedValue([invitation]);
    acceptMock.mockReset().mockResolvedValue({ tripId: 'trip-1' });
    declineMock.mockReset().mockResolvedValue(undefined);
  });

  it('renders nothing when there are no invitations', async () => {
    listMineMock.mockResolvedValue([]);
    const { container } = render(
      <QueryClientProvider client={new QueryClient()}>
        <ToastProvider>
          <PendingInvitations />
        </ToastProvider>
      </QueryClientProvider>
    );
    await waitFor(() => expect(listMineMock).toHaveBeenCalled());
    expect(container.querySelector('section')).toBeNull();
  });

  it('does not fetch while disabled (offline)', () => {
    renderInvitations(false);
    expect(listMineMock).not.toHaveBeenCalled();
  });

  it('shows trip, inviter and role, and accepting refreshes the trip list', async () => {
    const { invalidate } = renderInvitations();

    expect(await screen.findByText('Dolomites')).toBeInTheDocument();
    expect(screen.getByText('Invited by Olga')).toBeInTheDocument();
    expect(screen.getByText('Editor')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Accept' }));

    await waitFor(() => expect(acceptMock).toHaveBeenCalledWith('inv-1'));
    await waitFor(() =>
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ['trips'] })
    );
    expect(declineMock).not.toHaveBeenCalled();
  });

  it('declines without joining the trip', async () => {
    const { invalidate } = renderInvitations();

    fireEvent.click(await screen.findByRole('button', { name: 'Decline' }));

    await waitFor(() => expect(declineMock).toHaveBeenCalledWith('inv-1'));
    expect(acceptMock).not.toHaveBeenCalled();
    expect(invalidate).not.toHaveBeenCalledWith({ queryKey: ['trips'] });
  });
});
