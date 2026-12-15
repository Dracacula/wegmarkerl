/**
 * The service worker uses `registerType: 'prompt'`: a new worker waits until the user
 * confirms via `applyPwaUpdate()`, so a reload never destroys unsaved form edits.
 */

export const UPDATE_CHECK_INTERVAL_MS = 30 * 60 * 1000;
/** Avoid hammering the server when visibility/online events fire in quick succession. */
export const MIN_CHECK_GAP_MS = 60 * 1000;

export interface UpdateCheckTarget {
  update: () => Promise<unknown>;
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
  snapshot = { needRefresh: false };
  listeners.clear();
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
  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      notifyPwaUpdateAvailable(() => updateSW(true));
    },
    onRegisteredSW(_swUrl, registration) {
      if (registration) {
        disposeWatcher = watchForUpdates(registration, env);
      }
    },
  });
  return () => {
    disposeWatcher?.();
    disposeWatcher = null;
  };
}

export async function registerPwa(): Promise<void> {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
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
