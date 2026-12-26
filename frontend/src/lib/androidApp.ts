import { useSyncExternalStore } from 'react';

/** Contract with `AppBridge` in android/Wegmarkerl.Mobile. */
export type AppMode = 'new' | 'phone' | 'server';

export type UpdateStep =
  | 'none'
  | 'checking'
  | 'upToDate'
  | 'available'
  | 'downloading'
  | 'installing'
  | 'needsPermission'
  | 'checkFailed'
  | 'downloadFailed'
  | 'downloadDamaged'
  | 'installFailed';

export interface AppUpdateState {
  step: UpdateStep;
  version: string | null;
  received: number;
  total: number;
}

export interface AppState {
  mode: AppMode;
  serverOrigin: string | null;
  appVersion: string;
  phoneTrips: number;
  offerCopy: boolean;
  update: AppUpdateState;
}

export type AppPage = 'start' | 'connect' | 'unreachable' | 'copy' | 'backup';

export interface ServerCheck {
  outcome:
    | 'found'
    | 'invalidAddress'
    | 'notEncrypted'
    | 'notReachable'
    | 'certificateNotTrusted'
    | 'notWegmarkerl';
  origin: string | null;
  version: string | null;
  encrypted: boolean;
}

export interface CopyTrip {
  id: string;
  title: string;
  startDate: string | null;
  endDate: string | null;
  copied: boolean;
}

export type CopyOutcome = 'copied' | 'notReachable' | 'signedOut' | 'tooLarge' | 'refused';
export type SaveOutcome = 'saved' | 'cancelled' | 'failed';

export interface PickedBackup {
  info: { appVersion: string; createdAt: string; trips: number } | null;
  problem: 'unreadable' | 'newer' | null;
}

interface AppMessagePort {
  postMessage: (message: string) => void;
}

declare global {
  interface Window {
    wegmarkerlApp?: AppMessagePort;
  }
}

/** The built-in server gives every port a loopback address of its own (`PhoneServer.OriginFor`). */
const PHONE_HOST = /^127(\.\d{1,3}){3}$/;

export function isAndroidApp(): boolean {
  return typeof window !== 'undefined' && window.wegmarkerlApp !== undefined;
}

/** The trips of this page are stored on the phone itself: no accounts, and saving needs no connection. */
export function keepsTripsOnPhone(): boolean {
  return isAndroidApp() && PHONE_HOST.test(window.location.hostname);
}

export const APP_PAGES_PATH = '/app';

/** The app's own screens (start, connect, backup, …), where nobody is signed in to anything. */
export function isAppPage(pathname: string): boolean {
  return keepsTripsOnPhone() && pathname.startsWith(`${APP_PAGES_PATH}/`);
}

/** "reise.example.com:8443" for the texts. */
export function hostOf(origin: string | null): string {
  return origin?.replace(/^https?:\/\//, '') ?? '';
}

export class AppRequestError extends Error {}

const waiting = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();
const listeners = new Set<() => void>();
let listening = false;
let nextId = 1;
let state: AppState | null = null;
let asked = false;

function setState(next: AppState) {
  state = next;
  listeners.forEach((listener) => listener());
}

function receive(event: MessageEvent<string>) {
  // The app is no window and has no origin; every page and frame has one of the two.
  if (event.source !== null || event.origin !== '') return;
  const message = JSON.parse(event.data) as
    | { id: number; ok: boolean; result?: unknown }
    | { event: 'update'; data: AppUpdateState };
  if ('event' in message) {
    if (message.event === 'update' && state) setState({ ...state, update: message.data });
    return;
  }
  const request = waiting.get(message.id);
  waiting.delete(message.id);
  if (message.ok) request?.resolve(message.result);
  else request?.reject(new AppRequestError('The app refused the request.'));
}

function ask<T = void>(method: string, params: Record<string, unknown> = {}): Promise<T> {
  const app = window.wegmarkerlApp;
  if (!app) return Promise.reject(new AppRequestError('Not running in the Android app.'));
  if (!listening) {
    window.addEventListener('message', receive);
    listening = true;
  }
  return new Promise<T>((resolve, reject) => {
    const id = nextId++;
    waiting.set(id, { resolve: resolve as (value: unknown) => void, reject });
    app.postMessage(JSON.stringify({ id, method, params }));
  });
}

export async function refreshAppState(): Promise<AppState> {
  const next = await ask<AppState>('state');
  setState(next);
  return next;
}

export const androidApp = {
  openPage: (page: AppPage) => ask('openPage', { page }),
  setTheme: (dark: boolean, canvas: string) => ask('setTheme', { dark, canvas }),
  declineCopy: () => ask('declineCopy').then(refreshAppState),
  checkUpdate: () => ask('checkUpdate'),
  installUpdate: () => ask('installUpdate'),
  cancelUpdate: () => ask('cancelUpdate'),
  openInstallSettings: () => ask('openInstallSettings'),
  openFile: (name: string, type: string, content: string) => ask<boolean>('openFile', { name, type, content }),
  checkServer: (address: string) => ask<ServerCheck>('checkServer', { address }),
  openServer: (origin: string) => ask('openServer', { origin }),
  usePhone: () => ask('usePhone').then(refreshAppState),
  backUp: () => ask<SaveOutcome>('backUp'),
  pickBackup: () => ask<PickedBackup>('pickBackup'),
  restore: () => ask('restore'),
  discardBackup: () => ask('discardBackup'),
  listTrips: () => ask<CopyTrip[]>('listTrips'),
  copyTrip: (id: string) => ask<CopyOutcome>('copyTrip', { id }),
};

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!asked && isAndroidApp()) {
    asked = true;
    refreshAppState().catch(() => {
      asked = false;
    });
  }
  return () => {
    listeners.delete(listener);
  };
}

/** What the app knows, or null in a browser and until it has answered. */
export function useAppState(): AppState | null {
  return useSyncExternalStore(subscribe, () => state);
}

export function resetAndroidAppForTests() {
  waiting.clear();
  listeners.clear();
  window.removeEventListener('message', receive);
  listening = false;
  state = null;
  asked = false;
}
