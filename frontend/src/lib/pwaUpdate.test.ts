import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MIN_CHECK_GAP_MS,
  UPDATE_CHECK_INTERVAL_MS,
  applyPwaUpdate,
  checkForPwaUpdate,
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

  it('surfaces update immediately on registration if a worker is already waiting', () => {
    const { env } = createEnv();
    const updateSW = vi.fn().mockResolvedValue(undefined);
    let capturedOptions: RegisterSwOptions | undefined;

    registerPwaWith((opts) => {
      capturedOptions = opts;
      return updateSW;
    }, env);

    capturedOptions?.onRegisteredSW?.('/sw.js', {
      update: vi.fn().mockResolvedValue(undefined),
      waiting: {},
    });

    expect(getPwaUpdateSnapshot().needRefresh).toBe(true);
  });
});

describe('checkForPwaUpdate', () => {
  beforeEach(() => {
    resetPwaUpdateState();
  });

  it('returns offline when navigator is offline without calling update', async () => {
    const { env, state } = createEnv();
    state.online = false;
    const update = vi.fn().mockResolvedValue(undefined);
    let capturedOptions: RegisterSwOptions | undefined;

    registerPwaWith((opts) => {
      capturedOptions = opts;
      return vi.fn().mockResolvedValue(undefined);
    }, env);
    capturedOptions?.onRegisteredSW?.('/sw.js', { update });

    await expect(checkForPwaUpdate()).resolves.toBe('offline');
    expect(update).not.toHaveBeenCalled();
  });

  it('returns unavailable when no service worker registration exists', async () => {
    const { env } = createEnv();
    registerPwaWith(() => vi.fn().mockResolvedValue(undefined), env);

    await expect(checkForPwaUpdate()).resolves.toBe('unavailable');
  });

  it('re-surfaces the update prompt when a waiting worker already exists after dismissal', async () => {
    const { env } = createEnv();
    const updateSW = vi.fn().mockResolvedValue(undefined);
    const update = vi.fn().mockResolvedValue(undefined);
    let capturedOptions: RegisterSwOptions | undefined;

    registerPwaWith((opts) => {
      capturedOptions = opts;
      return updateSW;
    }, env);
    capturedOptions?.onRegisteredSW?.('/sw.js', { update, waiting: {} });
    dismissPwaUpdate();
    expect(getPwaUpdateSnapshot().needRefresh).toBe(false);

    await expect(checkForPwaUpdate()).resolves.toBe('update-found');
    expect(getPwaUpdateSnapshot().needRefresh).toBe(true);
    expect(update).not.toHaveBeenCalled();
  });

  it('waits for an installing worker and reports update-found once installed', async () => {
    const { env } = createEnv();
    const updateSW = vi.fn().mockResolvedValue(undefined);
    let stateChangeListener: (() => void) | undefined;
    const installing = {
      state: 'installing',
      addEventListener: (_type: 'statechange', fn: () => void) => {
        stateChangeListener = fn;
      },
      removeEventListener: vi.fn<(_type: 'statechange', _fn: () => void) => void>(),
    };
    const reg: {
      update: () => Promise<void>;
      waiting: unknown | null;
      installing: typeof installing | null;
    } = {
      update: vi.fn<() => Promise<void>>().mockImplementation(async () => {
        reg.installing = installing;
      }),
      waiting: null,
      installing: null,
    };
    let capturedOptions: RegisterSwOptions | undefined;

    registerPwaWith((opts) => {
      capturedOptions = opts;
      return updateSW;
    }, env);
    capturedOptions?.onRegisteredSW?.('/sw.js', reg);

    const checkPromise = checkForPwaUpdate();
    await flush();
    installing.state = 'installed';
    reg.waiting = installing;
    if (stateChangeListener) {
      stateChangeListener();
    }

    await expect(checkPromise).resolves.toBe('update-found');
    expect(getPwaUpdateSnapshot().needRefresh).toBe(true);
  });

  it('returns up-to-date when update() finds no new service worker', async () => {
    const { env } = createEnv();
    const update = vi.fn().mockResolvedValue(undefined);
    let capturedOptions: RegisterSwOptions | undefined;

    registerPwaWith((opts) => {
      capturedOptions = opts;
      return vi.fn().mockResolvedValue(undefined);
    }, env);
    capturedOptions?.onRegisteredSW?.('/sw.js', { update, waiting: null, installing: null });

    await expect(checkForPwaUpdate()).resolves.toBe('up-to-date');
    expect(update).toHaveBeenCalledTimes(1);
    expect(getPwaUpdateSnapshot().needRefresh).toBe(false);
  });
});
