import type { Guide } from '../domain/snapGuides';

export interface GuideState {
  pageId: string | null;
  hits: readonly Guide[];
}

const EMPTY: GuideState = { pageId: null, hits: [] };

/** Chalk lines change while a pointer moves; this store keeps those updates out of the book's React state. */
export class GuideStore {
  private state: GuideState = EMPTY;
  private listeners = new Set<() => void>();

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = () => this.state;

  /** Guides that coincide (page centre and an item centred on it) are drawn once. */
  set(pageId: string | null, all: readonly Guide[]) {
    const seen = new Set<string>();
    const hits = all.filter((g) => {
      const key = `${g.axis}:${g.at}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    const same =
      this.state.pageId === pageId &&
      this.state.hits.length === hits.length &&
      this.state.hits.every((g, i) => g.axis === hits[i].axis && g.at === hits[i].at && g.kind === hits[i].kind);
    if (same) return;
    this.state = pageId && hits.length > 0 ? { pageId, hits } : EMPTY;
    this.listeners.forEach((l) => l());
  }

  clear() {
    this.set(null, []);
  }
}
