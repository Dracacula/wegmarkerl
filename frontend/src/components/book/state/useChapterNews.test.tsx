import type { ReactNode } from 'react';
import { act, renderHook } from '@testing-library/react';
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import { JOURNAL_QUERY_KEY } from '@/lib/atlasCache';
import type { JournalChapterDto, JournalResponseDto, JournalTripDto } from '@/lib/types';
import { SYNC_CONFIG } from '../config/sync';
import { useChapterNews } from './useChapterNews';

const mocks = vi.hoisted(() => ({ news: vi.fn() }));
vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return { ...actual, api: { ...actual.api, atlas: { ...actual.api.atlas, journalChapterNews: mocks.news } } };
});

const chapter = (extra: Partial<JournalChapterDto> = {}) => ({ id: 'ch', isShared: true, revision: 3, ...extra }) as JournalChapterDto;
const trip = (activeChapter = chapter()) => ({ tripId: 't', activeChapter }) as JournalTripDto;
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

function open(shown: JournalTripDto | undefined = trip()) {
  const client = new QueryClient();
  client.setQueryData(JOURNAL_QUERY_KEY, { trips: [trip()] } as JournalResponseDto);
  const reload = vi.spyOn(client, 'invalidateQueries');
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const known = { revision: 3 };
  const chapterOf = (() => ({ getRevision: () => known.revision })) as never;
  const hook = renderHook(({ on }) => useChapterNews(on, chapterOf), { wrapper, initialProps: { on: shown as JournalTripDto | undefined } });
  const cached = () => client.getQueryData<JournalResponseDto>(JOURNAL_QUERY_KEY)!.trips[0].activeChapter;
  return { ...hook, cached, known, reload };
}

describe('asking for news of a shared chapter', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mocks.news.mockResolvedValue(null);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
    focusManager.setFocused(undefined);
  });

  it('asks at once and then at every interval, with the revision it has by then', async () => {
    const { known } = open();
    await wait(0);
    expect(mocks.news).toHaveBeenLastCalledWith('t', 'ch', 3);
    known.revision = 4;
    await wait(SYNC_CONFIG.newsMs);
    expect(mocks.news).toHaveBeenLastCalledWith('t', 'ch', 4);
    expect(mocks.news).toHaveBeenCalledTimes(2);
  });

  it('hands a newer chapter to the journal', async () => {
    const latest = chapter({ revision: 5, documentJson: '{}' });
    mocks.news.mockResolvedValue(latest);
    const { cached } = open();
    await wait(0);
    expect(cached()).toEqual(latest);
  });

  it('never asks for a personal chapter or when no chapter is open', async () => {
    open(trip(chapter({ isShared: false })));
    const { rerender } = open();
    await wait(0);
    mocks.news.mockClear();
    rerender({ on: undefined });
    await wait(SYNC_CONFIG.newsMs * 3);
    expect(mocks.news).not.toHaveBeenCalled();
  });

  it('pauses while the tab is hidden and asks right away when it is back', async () => {
    open();
    await wait(0);
    mocks.news.mockClear();
    act(() => focusManager.setFocused(false));
    await wait(SYNC_CONFIG.newsMs * 3);
    expect(mocks.news).not.toHaveBeenCalled();
    act(() => focusManager.setFocused(true));
    await wait(0);
    expect(mocks.news).toHaveBeenCalledOnce();
  });

  it('asks less often while it keeps failing, and as often as before once it works', async () => {
    mocks.news.mockRejectedValue(new Error('offline'));
    open();
    await wait(0);
    await wait(SYNC_CONFIG.newsMs);
    expect(mocks.news).toHaveBeenCalledOnce();
    await wait(SYNC_CONFIG.newsMs);
    expect(mocks.news).toHaveBeenCalledTimes(2);
    mocks.news.mockResolvedValue(null);
    await wait(SYNC_CONFIG.newsMs * 4);
    expect(mocks.news).toHaveBeenCalledTimes(3);
    await wait(SYNC_CONFIG.newsMs);
    expect(mocks.news).toHaveBeenCalledTimes(4);
  });

  it('reloads the journal once when the chapter is no longer theirs', async () => {
    mocks.news.mockRejectedValue(new ApiError(404, 'gone'));
    const { reload } = open();
    await wait(0);
    expect(reload).toHaveBeenCalledExactlyOnceWith({ queryKey: JOURNAL_QUERY_KEY });
  });
});
