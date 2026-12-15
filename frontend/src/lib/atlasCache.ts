import type { QueryClient } from '@tanstack/react-query';
import { api } from './api';

export const ATLAS_QUERY_KEY = ['atlas'] as const;
export const JOURNAL_QUERY_KEY = ['atlas', 'journal'] as const;

/**
 * Invalidates both the Atlas scratch map and Travel Journal queries and refreshes
 * the top-bar Atlas waiting badge when a trip, stop, day, photo, or membership changes.
 */
export function invalidateAtlas(
  queryClient: QueryClient,
  setAtlasWaiting?: (count: number) => void
): Promise<void> {
  if (setAtlasWaiting) {
    Promise.resolve(api.auth.me())
      .then((me) => {
        if (me && typeof me.atlasWaiting === 'number') {
          setAtlasWaiting(me.atlasWaiting);
        }
      })
      .catch(() => {
        // Best-effort refresh of the Atlas waiting badge
      });
  }

  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ATLAS_QUERY_KEY, exact: true }),
    queryClient.invalidateQueries({ queryKey: JOURNAL_QUERY_KEY }),
  ]).then(() => undefined);
}
