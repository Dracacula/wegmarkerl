import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import '@/i18n';
import { CollaboratorsModal } from './CollaboratorsModal';
import { ToastProvider } from '@/components/ui';
import type { InviteDto, MemberDto, TripEmailInvitationDto } from '@/lib/types';

const addMemberMock = vi.fn();
const removeMemberMock = vi.fn();
const listInvitesMock = vi.fn<() => Promise<InviteDto[]>>();
const createInviteMock = vi.fn();
const revokeInviteMock = vi.fn();
const listEmailInvitationsMock = vi.fn<() => Promise<TripEmailInvitationDto[]>>();
const revokeEmailInvitationMock = vi.fn();

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return {
    ...actual,
    api: {
      ...actual.api,
      members: {
        ...actual.api.members,
        add: (...args: unknown[]) => addMemberMock(...args),
        remove: (...args: unknown[]) => removeMemberMock(...args),
        listInvites: (...args: unknown[]) => listInvitesMock(...(args as [])),
        createInvite: (...args: unknown[]) => createInviteMock(...args),
        revokeInvite: (...args: unknown[]) => revokeInviteMock(...args),
        listEmailInvitations: (...args: unknown[]) =>
          listEmailInvitationsMock(...(args as [])),
        revokeEmailInvitation: (...args: unknown[]) => revokeEmailInvitationMock(...args),
      },
    },
  };
});

const members: MemberDto[] = [
  {
    userId: 'u1',
    email: 'owner@example.com',
    displayName: 'Trip Owner',
    role: 'Owner',
  },
  {
    userId: 'u2',
    email: 'editor@example.com',
    displayName: 'Alex Editor',
    role: 'Editor',
  },
];

function renderCollaboratorsModal(onChanged = () => {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <CollaboratorsModal
          open
          onOpenChange={() => {}}
          tripId="t1"
          members={members}
          isOwner
          onChanged={onChanged}
        />
      </ToastProvider>
    </QueryClientProvider>
  );
}

describe('CollaboratorsModal', () => {
  beforeEach(() => {
    addMemberMock.mockReset().mockResolvedValue({
      id: 'einv-new',
      email: 'friend@example.com',
      role: 'Editor',
      createdAt: '2026-12-15T10:00:00Z',
    });
    listEmailInvitationsMock.mockReset().mockResolvedValue([]);
    revokeEmailInvitationMock.mockReset().mockResolvedValue(undefined);
    removeMemberMock.mockReset().mockResolvedValue(undefined);
    listInvitesMock.mockReset().mockResolvedValue([
      {
        id: 'inv-1',
        token: 'tok-invite-1',
        inviteUrl: 'http://localhost:8080/invite/tok-invite-1',
        role: 'Editor',
        expiresAt: '2026-12-20T12:00:00Z',
      },
    ]);
    createInviteMock.mockReset().mockResolvedValue({
      id: 'inv-2',
      token: 'tok-invite-2',
      inviteUrl: 'http://localhost:8080/invite/tok-invite-2',
      role: 'Editor',
      expiresAt: '2026-12-21T12:00:00Z',
    });
    revokeInviteMock.mockReset().mockResolvedValue(undefined);
  });

  it('lists active /invite/ links, creates invites with expiry chip presets, and confirms before revoking', async () => {
    renderCollaboratorsModal();

    expect(document.getElementById('invite-role')).toBeTruthy();

    const inviteInput = await screen.findByDisplayValue(/\/invite\/tok-invite-1$/);
    expect(inviteInput).toBeTruthy();

    const oneDayChip = screen.getByRole('button', { name: /1 day|1 tag/i });
    fireEvent.click(oneDayChip);
    fireEvent.submit(document.getElementById('invite-role')!.closest('form')!);

    await waitFor(() => {
      expect(createInviteMock).toHaveBeenCalledWith('t1', {
        role: 'Editor',
        expiresInHours: 24,
      });
    });

    const moreBtn = screen.getByRole('button', { name: /more trip actions|weitere/i });
    fireEvent.pointerDown(moreBtn, { button: 0, ctrlKey: false });
    fireEvent.keyDown(moreBtn, { key: 'Enter' });

    const revokeItem = await screen.findByRole('menuitem', { name: /revoke|widerrufen/i });
    fireEvent.click(revokeItem);

    expect(revokeInviteMock).not.toHaveBeenCalled();

    const dialogs = await screen.findAllByRole('dialog');
    const confirmDialog = dialogs[dialogs.length - 1];
    fireEvent.click(
      within(confirmDialog).getByRole('button', { name: /revoke|widerrufen/i })
    );

    await waitFor(() => {
      expect(revokeInviteMock).toHaveBeenCalledWith('t1', 'inv-1');
    });
  });

  it('invites by email (pending, not a member yet) and confirms before removing a collaborator', async () => {
    const onChanged = vi.fn();
    renderCollaboratorsModal(onChanged);

    const emailInput = document.getElementById('collab-email') as HTMLInputElement;
    fireEvent.change(emailInput, { target: { value: 'friend@example.com' } });
    listEmailInvitationsMock.mockResolvedValue([
      {
        id: 'einv-new',
        email: 'friend@example.com',
        role: 'Editor',
        createdAt: '2026-12-15T10:00:00Z',
      },
    ]);
    fireEvent.submit(emailInput.closest('form')!);

    await waitFor(() => {
      expect(addMemberMock).toHaveBeenCalledWith('t1', {
        email: 'friend@example.com',
        role: 'Editor',
      });
    });
    // The invite is shown as pending; the member list is not refreshed as if they joined.
    expect(await screen.findByText('Pending')).toBeInTheDocument();
    expect(onChanged).not.toHaveBeenCalled();

    const deleteButtons = screen
      .getAllByRole('button', { name: /^(delete|löschen)$/i })
      .filter((b) => !(b as HTMLButtonElement).disabled);
    expect(deleteButtons.length).toBe(1);
    fireEvent.click(deleteButtons[0]);

    expect(removeMemberMock).not.toHaveBeenCalled();

    const dialogs = await screen.findAllByRole('dialog');
    const confirmDialog = dialogs[dialogs.length - 1];
    fireEvent.click(
      within(confirmDialog).getByRole('button', { name: /delete|löschen/i })
    );

    await waitFor(() => {
      expect(removeMemberMock).toHaveBeenCalledWith('t1', 'u2');
      expect(onChanged).toHaveBeenCalled();
    });
  });

  it('shows an error alert with retry instead of an empty state when invite loading fails', async () => {
    listInvitesMock.mockRejectedValueOnce(new Error('Invites unavailable'));

    renderCollaboratorsModal();

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/invites unavailable|could not load/i);
    expect(screen.queryByText(/no active invite links yet/i)).toBeNull();

    listInvitesMock.mockResolvedValueOnce([]);
    fireEvent.click(screen.getByRole('button', { name: /retry|erneut/i }));

    await waitFor(() => {
      expect(listInvitesMock).toHaveBeenCalledTimes(2);
    });
  });

  it('lists pending email invitations and revokes one after confirmation', async () => {
    listEmailInvitationsMock.mockResolvedValue([
      {
        id: 'einv-1',
        email: 'pending@example.com',
        role: 'Viewer',
        createdAt: '2026-12-15T10:00:00Z',
      },
    ]);
    renderCollaboratorsModal();

    expect(await screen.findByText('pending@example.com')).toBeInTheDocument();
    expect(screen.getByText('Pending')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Revoke invitation' }));
    expect(revokeEmailInvitationMock).not.toHaveBeenCalled();

    const dialogs = await screen.findAllByRole('dialog');
    const confirmDialog = dialogs[dialogs.length - 1];
    expect(confirmDialog.textContent).toContain('pending@example.com');
    fireEvent.click(within(confirmDialog).getByRole('button', { name: /revoke/i }));

    await waitFor(() => {
      expect(revokeEmailInvitationMock).toHaveBeenCalledWith('t1', 'einv-1');
    });
  });
});
