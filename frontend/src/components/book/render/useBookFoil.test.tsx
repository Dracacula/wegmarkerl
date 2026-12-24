import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, renderHook } from '@testing-library/react';
import { useBookFoil } from './useBookFoil';

const root = document.documentElement;
afterEach(cleanup);

describe('useBookFoil', () => {
  it('puts the cover foil and cloth on the document, where dialogs and menus see them too', () => {
    const { rerender } = renderHook((cover) => useBookFoil(cover), { initialProps: { foil: 'silver', linen: 'navy' } });
    expect(root.dataset.bookFoil).toBe('silver');
    expect(root.style.getPropertyValue('--book-cloth')).toBe('var(--book-tab-navy)');
    rerender({ foil: 'blind', linen: 'sand' });
    expect(root.dataset.bookFoil).toBe('blind');
    expect(root.style.getPropertyValue('--book-cloth')).toBe('var(--book-tab-sand)');
  });

  it('leaves nothing behind for the rest of the app', () => {
    const { unmount } = renderHook(() => useBookFoil({ foil: 'silver', linen: 'navy' }));
    unmount();
    expect(root.dataset.bookFoil).toBeUndefined();
    expect(root.style.getPropertyValue('--book-cloth')).toBe('');
  });
});
