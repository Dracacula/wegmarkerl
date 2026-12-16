import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import '@/i18n';
import { ShareModal } from './ShareModal';
import { ToastProvider } from '@/components/ui';
import type { ShareLinkDto, TripDetailDto } from '@/lib/types';

const listMock = vi.fn<() => Promise<ShareLinkDto[]>>();
const createMock = vi.fn();
const revokeMock = vi.fn();
const leaveMock = vi.fn();

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return {
    ...actual,
    api: {
      ...actual.api,
      trips: {
        ...actual.api.trips,
        leave: (...args: unknown[]) => leaveMock(...args),
      },
      shares: {
        ...actual.api.shares,
        list: (...args: unknown[]) => listMock(...(args as [])),
        create: (...args: unknown[]) => createMock(...args),
        revoke: (...args: unknown[]) => revokeMock(...args),
      },
    },
  };
});

const baseTrip: TripDetailDto = {
  id: 't1',
  title: 'Alps Trip',
  description: null,
  startDate: '2026-07-01',
  endDate: '2026-07-03',
  coverAttachmentId: null,
  generalNotes: null,
  role: 'Owner',
  rowVersion: 1,
  categories: [],
  days: [
    {
      id: 'd1',
      kind: 'Day',
      date: '2026-07-01',
      title: 'Day 1',
      sortOrder: 0,
      notes: null,
      stops: [
        {
          id: 's1',
          tripDayId: 'd1',
          categoryId: null,
          sortOrder: 0,
          title: 'Grossglockner',
          startTime: null,
          endTime: null,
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
        },
      ],
      legs: [],
    },
  ],
  attachments: [],
  members: [],
};

function renderShareModal(tripOverrides: Partial<TripDetailDto> = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <ShareModal open onOpenChange={() => {}} trip={{ ...baseTrip, ...tripOverrides }} />
      </ToastProvider>
    </QueryClientProvider>
  );
}

describe('ShareModal', () => {
  beforeEach(() => {
    listMock.mockReset().mockResolvedValue([]);
    createMock.mockReset().mockResolvedValue({
      id: 'sh1',
      token: 'abc-global-token',
      label: 'Family Link',
      scopeType: 'FullTrip',
      scopedDayIds: [],
      scopedStopIds: [],
      includePrivateNotes: false,
      includeTickets: true,
      expiresAt: null,
      createdAt: '2026-12-12T00:00:00Z',
    });
    revokeMock.mockReset().mockResolvedValue(undefined);
    leaveMock.mockReset().mockResolvedValue(undefined);
  });

  it('defaults includePrivateNotes and includeTickets to OFF', () => {
    renderShareModal();

    const checkboxes = screen.getAllByRole('checkbox') as HTMLInputElement[];
    expect(checkboxes.length).toBeGreaterThanOrEqual(2);
    for (const cb of checkboxes) {
      expect(cb.checked).toBe(false);
    }
  });

  it('displays active global share URLs, creates with includeTickets, and confirms before revoking', async () => {
    listMock.mockResolvedValue([
      {
        id: 'sh1',
        token: 'abc-global-token',
        label: 'Family Link',
        scopeType: 'FullTrip',
        scopedDayIds: [],
        scopedStopIds: [],
        includePrivateNotes: false,
        includeTickets: false,
        expiresAt: null,
        createdAt: '2026-12-12T00:00:00Z',
      },
    ]);

    renderShareModal();

    const urlInput = await screen.findByDisplayValue(/\/s\/abc-global-token$/);
    expect(urlInput).toBeTruthy();

    fireEvent.change(document.getElementById('share-label')!, {
      target: { value: 'New Global Link' },
    });
    const ticketsCheckbox = screen.getByLabelText(/tickets/i);
    fireEvent.click(ticketsCheckbox);
    fireEvent.submit(document.getElementById('share-label')!.closest('form')!);

    await waitFor(() => {
      expect(createMock).toHaveBeenCalledWith(
        't1',
        expect.objectContaining({
          label: 'New Global Link',
          scopeType: 'FullTrip',
          includePrivateNotes: false,
          includeTickets: true,
        })
      );
    });

    const moreBtn = screen.getByRole('button', { name: /more trip actions|weitere/i });
    fireEvent.pointerDown(moreBtn, { button: 0, ctrlKey: false });
    fireEvent.keyDown(moreBtn, { key: 'Enter' });

    const revokeItem = await screen.findByRole('menuitem', { name: /revoke|widerrufen/i });
    fireEvent.click(revokeItem);

    // Must not revoke before confirmation
    expect(revokeMock).not.toHaveBeenCalled();

    const dialogs = await screen.findAllByRole('dialog');
    const confirmDialog = dialogs[dialogs.length - 1];
    const confirmBtn = within(confirmDialog).getByRole('button', {
      name: /revoke|widerrufen/i,
    });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(revokeMock).toHaveBeenCalledWith('t1', 'sh1');
    });
  });

  it('renders an error alert with retry instead of an empty state when loading fails', async () => {
    listMock.mockRejectedValueOnce(new Error('Network down'));

    renderShareModal();

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/network down|could not load/i);
    expect(screen.queryByText(/no public share links yet/i)).toBeNull();

    listMock.mockResolvedValueOnce([]);
    fireEvent.click(screen.getByRole('button', { name: /retry|erneut/i }));

    await waitFor(() => {
      expect(listMock).toHaveBeenCalledTimes(2);
    });
  });

  it('hides public share controls for non-owners and lets them leave the trip (SEC-20, TRIP-11)', async () => {
    renderShareModal({
      role: 'Editor',
      members: [
        { userId: 'u1', email: 'owner@example.com', displayName: 'Owner', role: 'Owner' },
        { userId: 'u2', email: 'editor@example.com', displayName: 'Editor', role: 'Editor' },
      ],
    });

    // Public link tab & share creation controls must not be rendered or queried
    expect(screen.queryByRole('tab', { name: /public link|öffentlicher link/i })).toBeNull();
    expect(document.getElementById('share-label')).toBeNull();
    expect(listMock).not.toHaveBeenCalled();

    const leaveBtn = screen.getByRole('button', { name: /leave trip|reise verlassen/i });
    fireEvent.click(leaveBtn);
    expect(leaveMock).not.toHaveBeenCalled();

    const dialogs = await screen.findAllByRole('dialog');
    const confirmDialog = dialogs[dialogs.length - 1];
    fireEvent.click(
      within(confirmDialog).getByRole('button', { name: /leave trip|reise verlassen/i })
    );

    await waitFor(() => {
      expect(leaveMock).toHaveBeenCalledWith('t1');
    });
  });

  it('supports Journal-only scope, Include travel journal on FullTrip, and creator badge on Editor links', async () => {
    listMock.mockResolvedValue([
      {
        id: 'sh-ed',
        token: 'ed-journal-token',
        label: 'Lenas Tagebuch',
        scopeType: 'Journal',
        scopedDayIds: [],
        scopedStopIds: [],
        includePrivateNotes: false,
        includeTickets: false,
        includeJournal: false,
        journalChapterId: 'ch-ed-1',
        createdByDisplayName: 'Lena',
        expiresAt: null,
        createdAt: '2026-12-16T00:00:00Z',
      },
    ]);

    renderShareModal();

    // Creator badge visible to Owner on Editor's personal journal link
    expect(await screen.findByText(/By Lena|Von Lena/i)).toBeTruthy();

    // Check Include travel journal on FullTrip
    const journalCheckbox = screen.getByLabelText(/travel journal|reisetagebuch/i) as HTMLInputElement;
    expect(journalCheckbox.checked).toBe(false);
    fireEvent.click(journalCheckbox);
    fireEvent.submit(document.getElementById('share-label')!.closest('form')!);

    await waitFor(() => {
      expect(createMock).toHaveBeenCalledWith(
        't1',
        expect.objectContaining({
          scopeType: 'FullTrip',
          includeJournal: true,
        })
      );
    });
  });
});
