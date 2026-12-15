import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MIN_CHECK_GAP_MS,
  UPDATE_CHECK_INTERVAL_MS,
  applyPwaUpdate,
  dismissPwaUpdate,
  getPwaUpdateSnapshot,
  registerPwaWith,
  resetPwaUpdateState,
  subscribeToPwaUpdate,
  watchForUpdates,
  type RegisterSwOptions,
  type UpdateWatcherEnv,
} from './pwaUpdate';

function createEnv() {
  const state = { online: true, visible: true, now: 1_000_000 };
  const listeners: Record<string, Array<() => void>> = {};
  const intervals: Array<{ fn: () => void; ms: number }> = [];
  const add = (type: string, fn: () => void) => {
    (listeners[type] ??= []).push(fn);
    return () => {
      listeners[type] = listeners[type].filter((l) => l !== fn);
    };
  };
  const env: UpdateWatcherEnv = {
    isOnline: () => state.online,
    isVisible: () => state.visible,
    now: () => state.now,
    addWindowListener: add,
    addDocumentListener: add,
    setInterval: (fn, ms) => {
      const entry = { fn, ms };
      intervals.push(entry);
      return () => intervals.splice(intervals.indexOf(entry), 1);
    },
  };
  const fire = (type: string) => (listeners[type] ?? []).forEach((fn) => fn());
  const tick = () => intervals.forEach((i) => i.fn());
  return { env, state, fire, tick, listeners, intervals };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('watchForUpdates', () => {
  it('checks for an update when the app returns to the foreground', async () => {
    const { env, fire } = createEnv();
    const update = vi.fn().mockResolvedValue(undefined);
    watchForUpdates({ update }, env);

    fire('visibilitychange');
    await flush();

    expect(update).toHaveBeenCalledTimes(1);
  });

  it('does not check while offline', async () => {
    const { env, state, fire, tick } = createEnv();
    state.online = false;
    const update = vi.fn().mockResolvedValue(undefined);
    watchForUpdates({ update }, env);

    fire('visibilitychange');
    tick();
    await flush();

    expect(update).not.toHaveBeenCalled();
  });

  it('checks immediately when connectivity returns, even right after another check', async () => {
    const { env, state, fire } = createEnv();
    const update = vi.fn().mockResolvedValue(undefined);
    watchForUpdates({ update }, env);

    fire('visibilitychange');
    await flush();
    state.now += 1_000;
    fire('online');
    await flush();

    expect(update).toHaveBeenCalledTimes(2);
  });

  it('throttles repeated foreground checks within the minimum gap', async () => {
    const { env, state, fire } = createEnv();
    const update = vi.fn().mockResolvedValue(undefined);
    watchForUpdates({ update }, env);

    fire('visibilitychange');
    await flush();
    state.now += MIN_CHECK_GAP_MS - 1;
    fire('visibilitychange');
    await flush();
    expect(update).toHaveBeenCalledTimes(1);

    state.now += 1;
    fire('visibilitychange');
    await flush();
    expect(update).toHaveBeenCalledTimes(2);
  });

  it('skips foreground checks when the document becomes hidden', async () => {
    const { env, state, fire } = createEnv();
    state.visible = false;
    const update = vi.fn().mockResolvedValue(undefined);
    watchForUpdates({ update }, env);

    fire('visibilitychange');
    await flush();

    expect(update).not.toHaveBeenCalled();
  });

  it('polls periodically only while visible', async () => {
    const { env, state, tick, intervals } = createEnv();
    const update = vi.fn().mockResolvedValue(undefined);
    watchForUpdates({ update }, env);
    expect(intervals[0].ms).toBe(UPDATE_CHECK_INTERVAL_MS);

    state.visible = false;
    tick();
    await flush();
    expect(update).not.toHaveBeenCalled();

    state.visible = true;
    tick();
    await flush();
    expect(update).toHaveBeenCalledTimes(1);
  });

  it('does not overlap checks and recovers after a failed check', async () => {
    const { env, state, fire } = createEnv();
    let reject!: (err: Error) => void;
    const update = vi
      .fn()
      .mockImplementationOnce(() => new Promise((_, r) => (reject = r)))
      .mockResolvedValue(undefined);
    watchForUpdates({ update }, env);

    fire('online');
    fire('online');
    expect(update).toHaveBeenCalledTimes(1);

    reject(new Error('network down'));
    await flush();
    state.now += 10;
    fire('online');
    await flush();
    expect(update).toHaveBeenCalledTimes(2);
  });

  it('removes all listeners and timers when disposed', () => {
    const { env, listeners, intervals } = createEnv();
    const dispose = watchForUpdates({ update: vi.fn().mockResolvedValue(undefined) }, env);

    dispose();

    expect(listeners.online).toHaveLength(0);
    expect(listeners.visibilitychange).toHaveLength(0);
    expect(intervals).toHaveLength(0);
  });
});

describe('prompted PWA update flow', () => {
  beforeEach(() => {
    resetPwaUpdateState();
  });

  it('prompts instead of auto-reloading when a new service worker is waiting', async () => {
    const { env, fire } = createEnv();
    const updateSW = vi.fn().mockResolvedValue(undefined);
    const updateCheck = vi.fn().mockResolvedValue(undefined);
    let capturedOptions: RegisterSwOptions | undefined;

    const dispose = registerPwaWith((opts) => {
      capturedOptions = opts;
      return updateSW;
    }, env);

    const listener = vi.fn();
    subscribeToPwaUpdate(listener);

    expect(getPwaUpdateSnapshot().needRefresh).toBe(false);
    capturedOptions?.onRegisteredSW?.('/sw.js', { update: updateCheck });
    fire('visibilitychange');
    await flush();
    expect(updateCheck).toHaveBeenCalledTimes(1);

    // New service worker enters waiting state -> must NOT auto-reload
    capturedOptions?.onNeedRefresh?.();
    expect(getPwaUpdateSnapshot().needRefresh).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(updateSW).not.toHaveBeenCalled();

    await applyPwaUpdate();
    expect(updateSW).toHaveBeenCalledTimes(1);
    expect(updateSW).toHaveBeenCalledWith(true);
    expect(getPwaUpdateSnapshot().needRefresh).toBe(false);

    dispose();
  });

  it('allows dismissing the update prompt without reloading', () => {
    const { env } = createEnv();
    const updateSW = vi.fn().mockResolvedValue(undefined);
    let capturedOptions: RegisterSwOptions | undefined;

    registerPwaWith((opts) => {
      capturedOptions = opts;
      return updateSW;
    }, env);

    capturedOptions?.onNeedRefresh?.();
    expect(getPwaUpdateSnapshot().needRefresh).toBe(true);

    dismissPwaUpdate();
    expect(getPwaUpdateSnapshot().needRefresh).toBe(false);
    expect(updateSW).not.toHaveBeenCalled();
  });
});
