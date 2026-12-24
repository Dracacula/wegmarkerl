import { useSyncExternalStore } from 'react';

let dismissed = false;
const listeners = new Set<() => void>();

function set(next: boolean) {
  dismissed = next;
  listeners.forEach((listener) => listener());
}

export const dismissUpdateBanner = () => set(true);
export const restoreUpdateBanner = () => set(false);

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useUpdateDismissed(): boolean {
  return useSyncExternalStore(subscribe, () => dismissed);
}
