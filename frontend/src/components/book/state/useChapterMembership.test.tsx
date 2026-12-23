import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { JournalChapterDto, JournalChapterStateDto, JournalResponseDto, JournalSharingDto, JournalTripDto } from '@/lib/types';
import { JOURNAL_QUERY_KEY } from '@/lib/atlasCache';
import { ApiError } from '@/lib/api';
import { sharingDto } from '../membership.testutil';
import { useChapterMembership } from './useChapterMembership';

const mocks = vi.hoisted(() => ({ settings: vi.fn(), membership: vi.fn(), journal: vi.fn() }));

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return { ...actual, api: { ...actual.api, atlas: { ...actual.api.atlas, updateJournalSettings: mocks.settings, answerJournalMembership: mocks.membership, journal: mocks.journal } } };
});

const TRIP = '00000000-0000-4000-8000-000000000001';
const chapter = (id: string, isShared: boolean): JournalChapterDto =>
  ({ id, tripId: TRIP, isShared, ownerUserId: isShared ? null : 'u1', schemaVersion: 2, documentJson: '{}', revision: 3, canEdit: true, updatedByUserId: null, updatedByDisplayName: null, createdAt: '', updatedAt: '' }) as JournalChapterDto;
const state = (sharing: Partial<JournalSharingDto>, active: JournalChapterDto | null): JournalChapterStateDto => ({ tripId: TRIP, sharing: sharingDto(sharing), activeChapter: active });

function setup(status: 'saved' | 'conflict' | 'error' = 'saved') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const trip = { tripId: TRIP, title: 'Vienna', role: 'Editor', sharing: sharingDto({ state: 'Invited' }), activeChapter: chapter('personal', false) } as unknown as JournalTripDto;
  client.setQueryData<JournalResponseDto>(JOURNAL_QUERY_KEY, { trips: [trip], today: '2026-12-18', scratchedCount: 0, underFoilCount: 0 } as JournalResponseDto);
  const flush = vi.fn().mockResolvedValue(undefined);
  const chapterOf = vi.fn(() => ({ flush, status }) as never);
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const hook = renderHook(() => useChapterMembership(chapterOf), { wrapper });
  const tripNow = () => client.getQueryData<JournalResponseDto>(JOURNAL_QUERY_KEY)!.trips[0];
  return { ...hook, flush, tripNow };
}

beforeEach(() => {
  mocks.settings.mockReset();
  mocks.membership.mockReset();
  mocks.journal.mockReset().mockImplementation(() => new Promise(() => {}));
});

describe('useChapterMembership', () => {
  it('saves what is pending, then joins, and puts the shared chapter into the book', async () => {
    mocks.membership.mockResolvedValue(state({ state: 'Joined', inSharedChapter: true }, chapter('shared', true)));
    const { result, flush, tripNow } = setup();
    let outcome: string | undefined;
    await act(async () => {
      outcome = await result.current.answer(TRIP, 'Accept');
    });
    expect(outcome).toBe('ok');
    expect(flush).toHaveBeenCalledTimes(1);
    expect(mocks.membership).toHaveBeenCalledWith(TRIP, 'Accept');
    expect(tripNow().sharing).toMatchObject({ state: 'Joined', inSharedChapter: true });
    expect(tripNow().activeChapter?.id).toBe('shared');
  });

  it('leaves the trip without an open chapter while the copy waits', async () => {
    mocks.membership.mockResolvedValue(state({ state: 'Left' }, null));
    const { result, tripNow } = setup();
    await act(async () => void (await result.current.answer(TRIP, 'LeaveWithoutCopy')));
    expect(tripNow().activeChapter).toBeNull();
  });

  it('turns sharing on or off for the owner', async () => {
    mocks.settings.mockResolvedValue(state({ enabled: false }, chapter('personal', false)));
    const { result, tripNow } = setup();
    await act(async () => void (await result.current.setSharing(TRIP, false)));
    expect(mocks.settings).toHaveBeenCalledWith(TRIP, { sharedJournalEnabled: false });
    expect(tripNow().sharing?.enabled).toBe(false);
  });

  it.each([true, false])('passes on whether the private note is shared: %s', async (share) => {
    mocks.settings.mockResolvedValue(state({ enabled: true }, chapter('personal', true)));
    const { result } = setup();
    await act(async () => void (await result.current.setSharing(TRIP, true, share)));
    expect(mocks.settings).toHaveBeenCalledWith(TRIP, { sharedJournalEnabled: true, sharePrivateNote: share });
  });

  it.each(['conflict', 'error'] as const)('does not swap the chapter under edits that are %s', async (status) => {
    const { result, tripNow } = setup(status);
    let outcome: string | undefined;
    await act(async () => {
      outcome = await result.current.answer(TRIP, 'Accept');
    });
    expect(outcome).toBe('unsaved');
    expect(mocks.membership).not.toHaveBeenCalled();
    expect(tripNow().sharing?.state).toBe('Invited');
  });

  it('reports a failed change and leaves the book as it was', async () => {
    mocks.membership.mockRejectedValue(new Error('offline'));
    const { result, tripNow } = setup();
    let outcome: string | undefined;
    await act(async () => {
      outcome = await result.current.answer(TRIP, 'Accept');
    });
    expect(outcome).toBe('failed');
    expect(tripNow()).toMatchObject({ sharing: { state: 'Invited' }, activeChapter: { id: 'personal' } });
  });

  it('shows the current state when the step no longer fits', async () => {
    mocks.membership.mockRejectedValue(new ApiError(409, 'changed', undefined, { latestMembership: state({ state: 'None' }, chapter('personal', false)) }));
    const { result, tripNow } = setup();
    let outcome: string | undefined;
    await act(async () => {
      outcome = await result.current.answer(TRIP, 'Accept');
    });
    expect(outcome).toBe('changed');
    expect(tripNow().sharing?.state).toBe('None');
  });
});
