import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ShareLinkDto } from '@/lib/types';
import { useChapterLinks } from './useChapterLinks';

const mocks = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn(), revoke: vi.fn() }));

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return { ...actual, api: { ...actual.api, shares: { ...actual.api.shares, listJournal: mocks.list, createJournal: mocks.create, revokeJournal: mocks.revoke } } };
});

const TRIP = '00000000-0000-4000-8000-000000000001';
const link = (id: string, label = id): ShareLinkDto =>
  ({ id, token: `tok-${id}`, label, scopeType: 'Journal', scopedDayIds: [], scopedStopIds: [], includePrivateNotes: false, includeTickets: false, expiresAt: null, createdAt: '2026-12-18T10:00:00Z', shareUrl: `http://x/s/tok-${id}` }) as ShareLinkDto;

function setup(props: { enabled?: boolean } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return renderHook(() => useChapterLinks({ tripId: TRIP, enabled: props.enabled ?? true, untitled: 'Untitled link' }), { wrapper });
}

beforeEach(() => {
  mocks.list.mockReset().mockResolvedValue([link('a')]);
  mocks.create.mockReset();
  mocks.revoke.mockReset().mockResolvedValue(undefined);
});
afterEach(() => vi.useRealTimers());

describe('useChapterLinks list', () => {
  it('loads the links of the chapter when enabled', async () => {
    const { result } = setup();
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.links.map((l) => l.id)).toEqual(['a']);
    expect(mocks.list).toHaveBeenCalledWith(TRIP);
  });

  it('does not ask while disabled', () => {
    setup({ enabled: false });
    expect(mocks.list).not.toHaveBeenCalled();
  });

  it('reports a list that could not load', async () => {
    mocks.list.mockRejectedValue(new Error('offline'));
    const { result } = setup();
    await waitFor(() => expect(result.current.listFailed).toBe(true));
    expect(result.current.links).toEqual([]);
  });
});

describe('useChapterLinks create', () => {
  it('lists the new link first and remembers it for focus', async () => {
    mocks.create.mockResolvedValue(link('b', 'For the grandparents'));
    const { result } = setup();
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => {
      await result.current.create('For the grandparents', null);
    });
    expect(result.current.links.map((l) => l.id)).toEqual(['b', 'a']);
    expect(result.current.createdId).toBe('b');
    expect(result.current.createFailed).toBe(false);
    expect(mocks.create).toHaveBeenCalledWith(TRIP, { label: 'For the grandparents', expiresAt: null });
  });

  it('names an unnamed link and ends the chosen day at its last second', async () => {
    mocks.create.mockResolvedValue(link('b'));
    const { result } = setup();
    await act(async () => {
      await result.current.create('   ', '2026-12-31');
    });
    expect(mocks.create).toHaveBeenCalledWith(TRIP, { label: 'Untitled link', expiresAt: '2026-12-31T23:59:59Z' });
  });

  it('says it failed, keeps the list and lets the same call be tried again', async () => {
    mocks.create.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(link('b'));
    const { result } = setup();
    await waitFor(() => expect(result.current.loading).toBe(false));
    let created: boolean | undefined;
    await act(async () => {
      created = await result.current.create('x', null);
    });
    expect(created).toBe(false);
    expect(result.current.createFailed).toBe(true);
    expect(result.current.links.map((l) => l.id)).toEqual(['a']);
    await act(async () => {
      created = await result.current.create('x', null);
    });
    expect(created).toBe(true);
    expect(result.current.createFailed).toBe(false);
  });

  it('cannot be submitted twice while it runs', async () => {
    let finish: (value: ShareLinkDto) => void = () => {};
    mocks.create.mockReturnValue(new Promise<ShareLinkDto>((resolve) => (finish = resolve)));
    const { result } = setup();
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => void result.current.create('x', null));
    await waitFor(() => expect(result.current.creating).toBe(true));
    await act(async () => {
      expect(await result.current.create('x', null)).toBe(false);
    });
    expect(mocks.create).toHaveBeenCalledTimes(1);
    await act(async () => finish(link('b')));
    expect(result.current.creating).toBe(false);
  });
});

describe('useChapterLinks revoke', () => {
  it('asks first, then removes the link', async () => {
    const { result } = setup();
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => result.current.askRevoke('a'));
    expect(result.current.confirmingId).toBe('a');
    expect(mocks.revoke).not.toHaveBeenCalled();
    await act(async () => {
      await result.current.revoke('a');
    });
    expect(mocks.revoke).toHaveBeenCalledWith(TRIP, 'a');
    expect(result.current.links).toEqual([]);
    expect(result.current.confirmingId).toBeNull();
  });

  it('keeping the link ends the question and calls nothing', async () => {
    const { result } = setup();
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => result.current.askRevoke('a'));
    act(() => result.current.keep());
    expect(result.current.confirmingId).toBeNull();
    expect(mocks.revoke).not.toHaveBeenCalled();
  });

  it('keeps the link and the question when the server refuses', async () => {
    mocks.revoke.mockRejectedValue(new Error('offline'));
    const { result } = setup();
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => result.current.askRevoke('a'));
    await act(async () => {
      await result.current.revoke('a');
    });
    expect(result.current.revokeFailedId).toBe('a');
    expect(result.current.confirmingId).toBe('a');
    expect(result.current.links.map((l) => l.id)).toEqual(['a']);
  });
});

describe('useChapterLinks copy', () => {
  it('copies the share address and shows Copied for two seconds', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const { result } = setup();
    await waitFor(() => expect(result.current.loading).toBe(false));
    vi.useFakeTimers();
    await act(async () => {
      await result.current.copy(link('a'));
    });
    expect(writeText).toHaveBeenCalledWith('http://x/s/tok-a');
    expect(result.current.copiedId).toBe('a');
    await act(async () => void vi.advanceTimersByTime(1999));
    expect(result.current.copiedId).toBe('a');
    await act(async () => void vi.advanceTimersByTime(2));
    expect(result.current.copiedId).toBeNull();
  });

  it('falls back to the app address when the link carries none', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const { result } = setup();
    await act(async () => {
      await result.current.copy({ ...link('a'), shareUrl: undefined });
    });
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/s/tok-a`);
  });

  it('says so when the browser refuses to copy', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) }, configurable: true });
    const { result } = setup();
    await act(async () => {
      await result.current.copy(link('a'));
    });
    expect(result.current.copiedId).toBeNull();
    expect(result.current.copyFailed).toBe(true);
  });

  it('copies over plain HTTP, where the Clipboard API is missing', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    const execCommand = vi.fn().mockReturnValue(true);
    Object.defineProperty(document, 'execCommand', { value: execCommand, configurable: true });
    const { result } = setup();
    await act(async () => {
      await result.current.copy(link('a'));
    });
    expect(execCommand).toHaveBeenCalledWith('copy');
    expect(result.current.copiedId).toBe('a');
    expect(result.current.copyFailed).toBe(false);
    Reflect.deleteProperty(document, 'execCommand');
  });
});
