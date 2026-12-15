import { describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { api } from './api';
import { ATLAS_QUERY_KEY, JOURNAL_QUERY_KEY, invalidateAtlas } from './atlasCache';

describe('invalidateAtlas', () => {
  it('invalidates both atlas and journal queries and refreshes atlasWaiting badge', async () => {
    const queryClient = new QueryClient();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');
    const meSpy = vi.spyOn(api.auth, 'me').mockResolvedValue({
      id: 'u1',
      email: 'alex@example.com',
      displayName: 'Alex',
      role: 'User',
      locale: 'en',
      csrfToken: 'tok',
      atlasWaiting: 3,
    });
    const setAtlasWaiting = vi.fn();

    await invalidateAtlas(queryClient, setAtlasWaiting);
    await Promise.resolve();

    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: ATLAS_QUERY_KEY,
      exact: true,
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: JOURNAL_QUERY_KEY,
    });
    expect(meSpy).toHaveBeenCalledTimes(1);
    expect(setAtlasWaiting).toHaveBeenCalledWith(3);

    meSpy.mockRestore();
  });

  it('still invalidates atlas queries without throwing when /auth/me fails', async () => {
    const queryClient = new QueryClient();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');
    const meSpy = vi.spyOn(api.auth, 'me').mockRejectedValue(new Error('offline'));
    const setAtlasWaiting = vi.fn();

    await expect(invalidateAtlas(queryClient, setAtlasWaiting)).resolves.toBeUndefined();
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: ATLAS_QUERY_KEY,
      exact: true,
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: JOURNAL_QUERY_KEY,
    });
    expect(setAtlasWaiting).not.toHaveBeenCalled();

    meSpy.mockRestore();
  });
});
