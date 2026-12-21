import { createContext, useContext, useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';

export interface FailedImages {
  has(url: string): boolean;
  mark(url: string): void;
  clear(): void;
  subscribe(listener: () => void): () => void;
  version(): number;
}

function createFailedImages(): FailedImages {
  const urls = new Set<string>();
  const listeners = new Set<() => void>();
  let version = 0;
  const changed = () => {
    version += 1;
    listeners.forEach((listener) => listener());
  };
  return {
    has: (url) => urls.has(url),
    mark(url) {
      if (urls.has(url)) return;
      urls.add(url);
      changed();
    },
    clear() {
      if (urls.size === 0) return;
      urls.clear();
      changed();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    version: () => version,
  };
}

const FailedImagesContext = createContext<FailedImages | null>(null);

export function FailedImagesProvider({ children }: { children: ReactNode }) {
  const store = useRef<FailedImages | null>(null);
  store.current ??= createFailedImages();
  useEffect(() => {
    const retry = () => store.current?.clear();
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, []);
  return <FailedImagesContext.Provider value={store.current}>{children}</FailedImagesContext.Provider>;
}

export function useFailedImages(): FailedImages | null {
  const store = useContext(FailedImagesContext);
  useSyncExternalStore(
    (listener) => store?.subscribe(listener) ?? (() => {}),
    () => store?.version() ?? 0
  );
  return store;
}
