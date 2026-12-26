import { keepsTripsOnPhone } from './androidApp';

/** `registerType: 'prompt'` on purpose: auto-update would reload over unsaved forms. */

export const UPDATE_CHECK_INTERVAL_MS = 30 * 60 * 1000;
export const MIN_CHECK_GAP_MS = 60 * 1000;
export const INSTALLING_WAIT_TIMEOUT_MS = 8_000;

export interface InstallingWorkerLike {
  state?: string;
  addEventListener?: (type: 'statechange', listener: () => void) => void;
  removeEventListener?: (type: 'statechange', listener: () => void) => void;
}

export interface UpdateCheckTarget {
  update: () => Promise<unknown>;
  waiting?: unknown | null;
  installing?: InstallingWorkerLike | null;
}

export interface UpdateWatcherEnv {
  isOnline: () => boolean;
  isVisible: () => boolean;
  now: () => number;
  addWindowListener: (type: 'online', fn: () => void) => () => void;
  addDocumentListener: (type: 'visibilitychange', fn: () => void) => () => void;
  setInterval: (fn: () => void, ms: number) => () => void;
}

export interface PwaUpdateSnapshot {
  needRefresh: boolean;
}

export type PwaCheckResult = 'update-found' | 'up-to-date' | 'offline' | 'unavailable';

export interface RegisterSwOptions {
  immediate?: boolean;
  onNeedRefresh?: () => void;
  onRegisteredSW?: (swUrl: string, registration: UpdateCheckTarget | undefined) => void;
}

export type RegisterSwFn = (options?: RegisterSwOptions) => (reloadPage?: boolean) => Promise<void>;

const browserEnv: UpdateWatcherEnv = {
  isOnline: () => navigator.onLine,
  isVisible: () => document.visibilityState === 'visible',
  now: () => Date.now(),
  addWindowListener: (type, fn) => {
    window.addEventListener(type, fn);
    return () => window.removeEventListener(type, fn);
  },
  addDocumentListener: (type, fn) => {
    document.addEventListener(type, fn);
    return () => document.removeEventListener(type, fn);
  },
  setInterval: (fn, ms) => {
    const id = window.setInterval(fn, ms);
    return () => window.clearInterval(id);
  },
};

let snapshot: PwaUpdateSnapshot = { needRefresh: false };
let pendingReload: (() => Promise<void>) | null = null;
let activeRegistration: UpdateCheckTarget | null = null;
let activeUpdateSW: ((reloadPage?: boolean) => Promise<void>) | null = null;
let activeEnv: UpdateWatcherEnv = browserEnv;
const listeners = new Set<() => void>();

function emitState(nextNeedRefresh: boolean) {
  if (snapshot.needRefresh === nextNeedRefresh) return;
  snapshot = { needRefresh: nextNeedRefresh };
  for (const listener of listeners) {
    listener();
  }
}

export function subscribeToPwaUpdate(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getPwaUpdateSnapshot(): PwaUpdateSnapshot {
  return snapshot;
}

export function notifyPwaUpdateAvailable(applyFn: () => Promise<void>): void {
  pendingReload = applyFn;
  emitState(true);
}

export async function applyPwaUpdate(): Promise<void> {
  const fn = pendingReload;
  pendingReload = null;
  emitState(false);
  if (fn) {
    await fn();
  }
}

export function dismissPwaUpdate(): void {
  emitState(false);
}

export function resetPwaUpdateState(): void {
  pendingReload = null;
  activeRegistration = null;
  activeUpdateSW = null;
  activeEnv = browserEnv;
  snapshot = { needRefresh: false };
  listeners.clear();
}

function isInstallSettled({ state }: InstallingWorkerLike): boolean {
  return state === 'installed' || state === 'activated' || state === 'redundant';
}

function waitForInstallingWorker(
  worker: InstallingWorkerLike,
  timeoutMs = INSTALLING_WAIT_TIMEOUT_MS
): Promise<void> {
  if (!worker.addEventListener || isInstallSettled(worker)) {
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      worker.removeEventListener?.('statechange', onStateChange);
      resolve();
    };
    const onStateChange = () => {
      if (isInstallSettled(worker)) finish();
    };
    const timer = window.setTimeout(finish, timeoutMs);
    worker.addEventListener?.('statechange', onStateChange);
  });
}

export async function checkForPwaUpdate(): Promise<PwaCheckResult> {
  if (!activeEnv.isOnline()) {
    return 'offline';
  }

  const registration = activeRegistration;
  const updateSW = activeUpdateSW;
  if (!registration || !updateSW) {
    return 'unavailable';
  }

  if (registration.waiting) {
    notifyPwaUpdateAvailable(() => updateSW(true));
    return 'update-found';
  }

  try {
    await registration.update();
  } catch {
    return activeEnv.isOnline() ? 'unavailable' : 'offline';
  }

  if (registration.installing) {
    await waitForInstallingWorker(registration.installing);
  }

  if (registration.waiting || snapshot.needRefresh) {
    notifyPwaUpdateAvailable(() => updateSW(true));
    return 'update-found';
  }

  return 'up-to-date';
}

export function watchForUpdates(
  registration: UpdateCheckTarget,
  env: UpdateWatcherEnv = browserEnv
): () => void {
  let lastCheck = Number.NEGATIVE_INFINITY;
  let inFlight = false;

  const check = (force = false) => {
    if (inFlight || !env.isOnline()) return;
    if (!force && env.now() - lastCheck < MIN_CHECK_GAP_MS) return;
    lastCheck = env.now();
    inFlight = true;
    registration
      .update()
      .catch(() => {
        // Network hiccup or server unreachable: try again on the next trigger.
      })
      .finally(() => {
        inFlight = false;
      });
  };

  const disposers = [
    env.addWindowListener('online', () => check(true)),
    env.addDocumentListener('visibilitychange', () => {
      if (env.isVisible()) check();
    }),
    env.setInterval(() => {
      if (env.isVisible()) check();
    }, UPDATE_CHECK_INTERVAL_MS),
  ];

  return () => disposers.forEach((dispose) => dispose());
}

export function registerPwaWith(
  registerSW: RegisterSwFn,
  env: UpdateWatcherEnv = browserEnv
): () => void {
  let disposeWatcher: (() => void) | null = null;
  activeEnv = env;
  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      notifyPwaUpdateAvailable(() => updateSW(true));
    },
    onRegisteredSW(_swUrl, registration) {
      if (registration) {
        activeRegistration = registration;
        activeUpdateSW = updateSW;
        if (registration.waiting) {
          notifyPwaUpdateAvailable(() => updateSW(true));
        }
        disposeWatcher = watchForUpdates(registration, env);
      }
    },
  });
  activeUpdateSW = updateSW;
  return () => {
    disposeWatcher?.();
    disposeWatcher = null;
    activeRegistration = null;
    activeUpdateSW = null;
  };
}

export async function registerPwa(): Promise<void> {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  if (keepsTripsOnPhone()) {
    await navigator.serviceWorker.register('/map-cache-sw.js');
    return;
  }
  const { registerSW } = await import('virtual:pwa-register');
  registerPwaWith((opts) =>
    registerSW({
      immediate: opts?.immediate,
      onNeedRefresh: opts?.onNeedRefresh,
      onRegisteredSW: (swUrl, registration) =>
        opts?.onRegisteredSW?.(swUrl, registration),
    })
  );
}
