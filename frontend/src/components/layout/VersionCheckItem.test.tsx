import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkForPwaUpdate } from '@/lib/pwaUpdate';
import { useUpdateCheck } from './VersionCheckItem';

vi.mock('@/lib/pwaUpdate', () => ({ checkForPwaUpdate: vi.fn() }));

describe('useUpdateCheck', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

  const start = async (result: 'update-found' | 'up-to-date') => {
    vi.mocked(checkForPwaUpdate).mockResolvedValue(result);
    const onUpdateFound = vi.fn();
    const hook = renderHook(() => useUpdateCheck(onUpdateFound));
    act(() => void hook.result.current.check());
    await advance(449);
    expect(hook.result.current.state).toBe('checking');
    await advance(1);
    expect(hook.result.current.state).toBe(result);
    return { hook, onUpdateFound };
  };

  it('reports a found update shortly after showing it', async () => {
    const { hook, onUpdateFound } = await start('update-found');
    await advance(900);
    expect(onUpdateFound).toHaveBeenCalledTimes(1);
    expect(hook.result.current.state).toBe('idle');
  });

  it('keeps other results longer and reports nothing', async () => {
    const { hook, onUpdateFound } = await start('up-to-date');
    await advance(2399);
    expect(hook.result.current.state).toBe('up-to-date');
    await advance(1);
    expect(hook.result.current.state).toBe('idle');
    expect(onUpdateFound).not.toHaveBeenCalled();
  });

  it('reset cancels the pending result timer', async () => {
    const { hook, onUpdateFound } = await start('update-found');
    act(() => hook.result.current.reset());
    await advance(900);
    expect(hook.result.current.state).toBe('idle');
    expect(onUpdateFound).not.toHaveBeenCalled();
  });
});
