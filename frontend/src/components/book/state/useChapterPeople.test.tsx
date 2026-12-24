import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { JOURNAL_QUERY_KEY } from '@/lib/atlasCache';
import type { JournalPeopleDto, JournalPersonDto } from '@/lib/types';

const mocks = vi.hoisted(() => ({ people: vi.fn() }));
vi.mock('@/lib/api', async (original) => {
  const actual = await original<typeof import('@/lib/api')>();
  return { ...actual, api: { ...actual.api, atlas: { ...actual.api.atlas, journalPeople: mocks.people } } };
});
vi.mock('../config/sync', async (original) => {
  const actual = await original<typeof import('../config/sync')>();
  return { ...actual, SYNC_CONFIG: { ...actual.SYNC_CONFIG, newsMs: 20 } };
});

import { useChapterPeople } from './useChapterPeople';

const answered = (state: JournalPersonDto['state']): JournalPeopleDto => ({
  sharingEnabled: true,
  people: [{ userId: 'sami', displayName: 'Sami', role: 'Editor', state, inSharedChapter: state === 'Joined' }],
});

function setup(enabled = true) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const reloads = () => invalidate.mock.calls.filter(([filters]) => filters?.queryKey === JOURNAL_QUERY_KEY).length;
  return { ...renderHook(() => useChapterPeople('t', enabled), { wrapper }), reloads };
}

describe('useChapterPeople', () => {
  beforeEach(() => mocks.people.mockReset());

  it('shows an answer that arrives while the panel is open, and reloads the names in the book once', async () => {
    mocks.people.mockResolvedValue(answered('Invited'));
    const { result, reloads } = setup();
    await waitFor(() => expect(result.current.people?.[0].state).toBe('Invited'));
    const before = reloads();

    mocks.people.mockResolvedValue(answered('Joined'));
    await waitFor(() => expect(result.current.people?.[0].state).toBe('Joined'));
    const calls = mocks.people.mock.calls.length;
    await waitFor(() => expect(mocks.people.mock.calls.length).toBeGreaterThan(calls + 1));
    expect(reloads()).toBe(before + 1);
  });

  it('asks for nobody while sharing is off', async () => {
    setup(false);
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(mocks.people).not.toHaveBeenCalled();
  });
});
