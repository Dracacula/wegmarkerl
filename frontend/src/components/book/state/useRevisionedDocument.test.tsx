import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { ApiError } from '@/lib/api';
import type { JournalChapterDto } from '@/lib/types';
import { useRevisionedDocument } from './useRevisionedDocument';

interface Doc {
  n: number;
}

type Save = (json: string, expectedRevision: number) => Promise<{ revision: number; json: string }>;

function conflict(json: string, revision: number): ApiError {
  return new ApiError(409, 'conflict', undefined, {
    latestChapter: { documentJson: json, revision } as JournalChapterDto,
  });
}

function setup(save: Save, overrides: { revision?: number; json?: string; readOnly?: boolean } = {}) {
  const props = {
    key: 'k',
    revision: overrides.revision ?? 1,
    json: overrides.json ?? '{"n":0}',
    readOnly: overrides.readOnly,
    parse: (json: string) => JSON.parse(json) as Doc,
    serialize: (doc: Doc) => JSON.stringify(doc),
    save,
  };
  const view = renderHook((p: typeof props) => useRevisionedDocument<Doc>(p), { initialProps: props });
  return { ...view, props };
}

const echo: Save = async (json, expected) => ({ revision: expected + 1, json });

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('useRevisionedDocument', () => {
  it('reports unsaved work from the edit until the save lands, including edits made during a save', async () => {
    let finish: () => void = () => {};
    const slow: Save = (json, expected) => new Promise((resolve) => (finish = () => resolve({ revision: expected + 1, json })));
    const { result } = setup(slow);
    expect(result.current.unsaved).toBe(false);

    act(() => result.current.update((d) => ({ n: d.n + 1 })));
    expect(result.current.unsaved).toBe(true);

    await act(() => vi.advanceTimersByTimeAsync(800));
    expect(result.current.status).toBe('saving');
    expect(result.current.unsaved).toBe(true);

    await act(async () => finish());
    expect(result.current.status).toBe('saved');
    expect(result.current.unsaved).toBe(false);
  });

  it('an update that changes nothing is neither unsaved work nor a save', async () => {
    const save = vi.fn(echo);
    const { result } = setup(save);

    act(() => result.current.update((d) => d));
    expect(result.current.unsaved).toBe(false);
    await act(() => vi.advanceTimersByTimeAsync(800));
    expect(save).not.toHaveBeenCalled();
  });

  it('debounces saves by 800 ms and sends the latest revision', async () => {
    const save = vi.fn(echo);
    const { result } = setup(save);

    act(() => result.current.update((d) => ({ n: d.n + 1 })));
    await act(() => vi.advanceTimersByTimeAsync(799));
    expect(save).not.toHaveBeenCalled();
    act(() => result.current.update((d) => ({ n: d.n + 1 })));
    await act(() => vi.advanceTimersByTimeAsync(799));
    expect(save).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenLastCalledWith('{"n":2}', 1);
    expect(result.current.status).toBe('saved');

    act(() => result.current.update(() => ({ n: 9 })));
    await act(() => vi.advanceTimersByTimeAsync(800));
    expect(save).toHaveBeenLastCalledWith('{"n":9}', 2);
  });

  it('saves at once for an immediate update', async () => {
    const save = vi.fn(echo);
    const { result } = setup(save);
    await act(async () => result.current.update(() => ({ n: 4 }), { immediate: true }));
    expect(save).toHaveBeenCalledWith('{"n":4}', 1);
  });

  it('409 keeps local edits and exposes the conflict', async () => {
    const save = vi.fn<Save>().mockRejectedValue(conflict('{"n":9}', 5));
    const { result } = setup(save);

    act(() => result.current.update(() => ({ n: 3 })));
    await act(() => vi.advanceTimersByTimeAsync(800));

    expect(result.current.status).toBe('conflict');
    expect(result.current.doc).toEqual({ n: 3 });
    expect(result.current.conflict).toEqual({ latestJson: '{"n":9}', latestRevision: 5 });

    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('overwrite resends with the latest revision', async () => {
    const save = vi.fn<Save>().mockRejectedValueOnce(conflict('{"n":9}', 5)).mockImplementation(echo);
    const { result } = setup(save);
    act(() => result.current.update(() => ({ n: 3 })));
    await act(() => vi.advanceTimersByTimeAsync(800));

    await act(async () => result.current.overwrite());

    expect(save).toHaveBeenLastCalledWith('{"n":3}', 5);
    expect(result.current.status).toBe('saved');
    expect(result.current.conflict).toBeUndefined();
    expect(result.current.doc).toEqual({ n: 3 });
  });

  it('loadLatest replaces the local doc', async () => {
    const save = vi.fn<Save>().mockRejectedValueOnce(conflict('{"n":9}', 5)).mockImplementation(echo);
    const { result } = setup(save);
    act(() => result.current.update(() => ({ n: 3 })));
    await act(() => vi.advanceTimersByTimeAsync(800));

    act(() => result.current.loadLatest());

    expect(result.current.doc).toEqual({ n: 9 });
    expect(result.current.status).toBe('idle');
    expect(result.current.conflict).toBeUndefined();
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(save).toHaveBeenCalledTimes(1);

    act(() => result.current.update((d) => ({ n: d.n + 1 })));
    await act(() => vi.advanceTimersByTimeAsync(800));
    expect(save).toHaveBeenLastCalledWith('{"n":10}', 5);
  });

  it('edits made while a save is in flight are saved afterwards', async () => {
    let release!: (v: { revision: number; json: string }) => void;
    const first = new Promise<{ revision: number; json: string }>((r) => (release = r));
    const save = vi.fn<Save>().mockReturnValueOnce(first).mockImplementation(echo);
    const { result } = setup(save);

    act(() => result.current.update(() => ({ n: 1 })));
    await act(() => vi.advanceTimersByTimeAsync(800));
    expect(save).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe('saving');

    act(() => result.current.update(() => ({ n: 2 })));
    await act(() => vi.advanceTimersByTimeAsync(800));
    expect(save).toHaveBeenCalledTimes(1);

    await act(async () => release({ revision: 2, json: '{"n":1}' }));
    await act(() => vi.advanceTimersByTimeAsync(0));

    expect(save).toHaveBeenCalledTimes(2);
    expect(save).toHaveBeenLastCalledWith('{"n":2}', 2);
    expect(result.current.doc).toEqual({ n: 2 });
    expect(result.current.status).toBe('saved');
  });

  it('a 409 during the debounce window after an in-flight save keeps both edits local', async () => {
    let fail!: (e: unknown) => void;
    const first = new Promise<{ revision: number; json: string }>((_, rej) => (fail = rej));
    const save = vi.fn<Save>().mockReturnValueOnce(first);
    const { result } = setup(save);

    act(() => result.current.update(() => ({ n: 1 })));
    await act(() => vi.advanceTimersByTimeAsync(800));
    act(() => result.current.update(() => ({ n: 2 })));
    await act(async () => fail(conflict('{"n":7}', 4)));

    expect(result.current.status).toBe('conflict');
    expect(result.current.doc).toEqual({ n: 2 });
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('a non-conflict failure sets error and retries on the next edit', async () => {
    const save = vi.fn<Save>().mockRejectedValueOnce(new Error('offline')).mockImplementation(echo);
    const { result } = setup(save);
    act(() => result.current.update(() => ({ n: 1 })));
    await act(() => vi.advanceTimersByTimeAsync(800));
    expect(result.current.status).toBe('error');

    act(() => result.current.update(() => ({ n: 2 })));
    await act(() => vi.advanceTimersByTimeAsync(800));
    expect(save).toHaveBeenLastCalledWith('{"n":2}', 1);
    expect(result.current.status).toBe('saved');
  });

  it('flush saves pending edits without waiting for the debounce', async () => {
    const save = vi.fn(echo);
    const { result } = setup(save);
    act(() => result.current.update(() => ({ n: 5 })));
    await act(() => result.current.flush());
    expect(save).toHaveBeenCalledWith('{"n":5}', 1);
  });

  it('unmounting saves pending edits', async () => {
    const save = vi.fn(echo);
    const { result, unmount } = setup(save);
    act(() => result.current.update(() => ({ n: 5 })));
    unmount();
    await vi.advanceTimersByTimeAsync(0);
    expect(save).toHaveBeenCalledWith('{"n":5}', 1);
  });

  it('adopts a newer server revision while clean and ignores it while dirty', async () => {
    const save = vi.fn<Save>().mockRejectedValue(conflict('{"n":50}', 6));
    const { result, rerender, props } = setup(save);

    rerender({ ...props, revision: 3, json: '{"n":30}' });
    expect(result.current.doc).toEqual({ n: 30 });

    act(() => result.current.update(() => ({ n: 31 })));
    rerender({ ...props, revision: 4, json: '{"n":40}' });
    expect(result.current.doc).toEqual({ n: 31 });

    await act(() => vi.advanceTimersByTimeAsync(800));
    expect(save).toHaveBeenLastCalledWith('{"n":31}', 3);
    expect(result.current.status).toBe('conflict');
  });

  it('ignores updates on a read-only document', async () => {
    const save = vi.fn(echo);
    const { result } = setup(save, { readOnly: true });
    act(() => result.current.update(() => ({ n: 1 })));
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(result.current.doc).toEqual({ n: 0 });
    expect(save).not.toHaveBeenCalled();
  });
});
