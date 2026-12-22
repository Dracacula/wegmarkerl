import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { JournalChapterDto, JournalChapterStateDto, JournalResponseDto, JournalTripDto } from '@/lib/types';
import { JOURNAL_QUERY_KEY } from '@/lib/atlasCache';
import { useChapterMembership } from './useChapterMembership';

const mocks = vi.hoisted(() => ({ settings: vi.fn(), membership: vi.fn(), journal: vi.fn() }));

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return { ...actual, api: { ...actual.api, atlas: { ...actual.api.atlas, updateJournalSettings: mocks.settings, updateJournalMembership: mocks.membership, journal: mocks.journal } } };
});

const TRIP = '00000000-0000-4000-8000-000000000001';
const chapter = (id: string, isShared: boolean): JournalChapterDto =>
  ({ id, tripId: TRIP, isShared, ownerUserId: isShared ? null : 'u1', schemaVersion: 2, documentJson: '{}', revision: 3, canEdit: true, updatedByUserId: null, updatedByDisplayName: null, createdAt: '', updatedAt: '' }) as JournalChapterDto;
const state = (enabled: boolean, useShared: boolean | null, active: JournalChapterDto): JournalChapterStateDto => ({ tripId: TRIP, sharedJournalEnabled: enabled, useSharedJournal: useShared, activeChapter: active });

function setup(status: 'saved' | 'conflict' | 'error' = 'saved') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const trip = { tripId: TRIP, title: 'Vienna', role: 'Editor', sharedJournalEnabled: true, useSharedJournal: null, activeChapter: chapter('personal', false) } as unknown as JournalTripDto;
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
    mocks.membership.mockResolvedValue(state(true, true, chapter('shared', true)));
    const { result, flush, tripNow } = setup();
    let outcome: string | undefined;
    await act(async () => {
      outcome = await result.current.chooseMembership(TRIP, true);
    });
    expect(outcome).toBe('ok');
    expect(flush).toHaveBeenCalledTimes(1);
    expect(mocks.membership).toHaveBeenCalledWith(TRIP, { useSharedJournal: true });
    expect(tripNow()).toMatchObject({ useSharedJournal: true, sharedJournalEnabled: true });
    expect(tripNow().activeChapter?.id).toBe('shared');
  });

  it('keeping the own chapter records the choice', async () => {
    mocks.membership.mockResolvedValue(state(true, false, chapter('personal', false)));
    const { result, tripNow } = setup();
    await act(async () => void (await result.current.chooseMembership(TRIP, false)));
    expect(tripNow().useSharedJournal).toBe(false);
  });

  it('turns sharing on or off for the owner', async () => {
    mocks.settings.mockResolvedValue(state(false, null, chapter('personal', false)));
    const { result, tripNow } = setup();
    await act(async () => void (await result.current.setSharedEnabled(TRIP, false)));
    expect(mocks.settings).toHaveBeenCalledWith(TRIP, { sharedJournalEnabled: false });
    expect(tripNow().sharedJournalEnabled).toBe(false);
  });

  it.each(['conflict', 'error'] as const)('does not swap the chapter under edits that are %s', async (status) => {
    const { result, tripNow } = setup(status);
    let outcome: string | undefined;
    await act(async () => {
      outcome = await result.current.chooseMembership(TRIP, true);
    });
    expect(outcome).toBe('unsaved');
    expect(mocks.membership).not.toHaveBeenCalled();
    expect(tripNow().useSharedJournal).toBeNull();
  });

  it('reports a refused change and leaves the book as it was', async () => {
    mocks.membership.mockRejectedValue(new Error('offline'));
    const { result, tripNow } = setup();
    let outcome: string | undefined;
    await act(async () => {
      outcome = await result.current.chooseMembership(TRIP, true);
    });
    expect(outcome).toBe('failed');
    expect(tripNow().useSharedJournal).toBeNull();
    expect(tripNow().activeChapter?.id).toBe('personal');
  });
});
