import { describe, expect, it, vi } from 'vitest';
import { GuideStore } from './guideStore';

describe('GuideStore', () => {
  it('draws coinciding guides once and tells listeners only about real changes', () => {
    const store = new GuideStore();
    const listener = vi.fn();
    store.subscribe(listener);
    const hits = [
      { axis: 'x', at: 50, kind: 'center' },
      { axis: 'x', at: 50, kind: 'item-center' },
    ] as const;
    store.set('p', hits);
    expect(store.getSnapshot().hits).toHaveLength(1);
    store.set('p', hits);
    expect(listener).toHaveBeenCalledTimes(1);
    store.clear();
    expect(store.getSnapshot().pageId).toBeNull();
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
