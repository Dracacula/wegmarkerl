import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCoalescedCommit } from './useCoalescedCommit';

const setup = () => {
  const commit = vi.fn();
  const view = renderHook(() => useCoalescedCommit({ commit }, 'nudge', 500));
  return { commit, view, run: view.result.current, labels: () => commit.mock.calls.map(([label]) => label) };
};

describe('useCoalescedCommit', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('commits a run of edits once, after a pause', () => {
    const { run, labels } = setup();
    run.touch();
    vi.advanceTimersByTime(499);
    run.touch();
    vi.advanceTimersByTime(499);
    expect(labels()).toEqual(['pending']);
    vi.advanceTimersByTime(1);
    expect(labels()).toEqual(['pending', 'nudge']);
  });

  it('flushes at once and only when a run is open', () => {
    const { run, labels } = setup();
    run.flush();
    run.touch();
    run.flush();
    vi.runAllTimers();
    expect(labels()).toEqual(['pending', 'nudge']);
  });

  it('drops a run on request and on unmount', () => {
    const { run, view, labels } = setup();
    run.touch();
    run.drop();
    run.touch();
    view.unmount();
    vi.runAllTimers();
    expect(labels()).toEqual(['pending', 'pending']);
  });
});
