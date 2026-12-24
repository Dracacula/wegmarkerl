import { useSyncExternalStore } from 'react';
import { NOTE_STORE } from './config';

// Storage may be blocked; `session` then carries the answers until the page is closed.
const session = new Map<string, boolean>();
const listeners = new Set<() => void>();

function stored(): string[] {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(NOTE_STORE.key) ?? '[]');
    return Array.isArray(value) ? value.filter((key): key is string => typeof key === 'string') : [];
  } catch {
    return [];
  }
}

export const isDismissed = (key: string): boolean => session.get(key) ?? stored().includes(key);

export function setDismissed(key: string, dismissed: boolean): void {
  session.set(key, dismissed);
  const rest = stored().filter((other) => other !== key);
  try {
    window.localStorage.setItem(NOTE_STORE.key, JSON.stringify((dismissed ? [...rest, key] : rest).slice(-NOTE_STORE.keep)));
  } catch {
    // Kept in `session` only.
  }
  listeners.forEach((listener) => listener());
}

export const forgetSessionNotes = () => session.clear();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const useDismissed = (key: string | null): boolean => useSyncExternalStore(subscribe, () => key !== null && isDismissed(key));
