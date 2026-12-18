import { useEffect } from 'react';
import { useBlocker } from 'react-router-dom';
import type { RevisionedStatus } from './useRevisionedDocument';

/** A conflict or a failed save means local edits exist that the server never took. */
export function hasUnsavedWork(statuses: readonly (RevisionedStatus | undefined)[]): boolean {
  return statuses.some((status) => status === 'conflict' || status === 'error');
}

/**
 * Work the tab must not lose: a conflict or failed save, and also an edit still in its debounce or in flight.
 * Leaving the page in-app flushes a pending edit, so only a closing tab needs this wider test.
 */
export function hasPendingWork(docs: readonly ({ status: RevisionedStatus; unsaved: boolean } | undefined)[]): boolean {
  return docs.some((doc) => doc !== undefined && (doc.unsaved || doc.status === 'conflict' || doc.status === 'error'));
}

/** Blocks in-app navigation (a data router is required) while `active`, and closing the tab while `warnOnUnload`. */
export function useUnsavedGuard(active: boolean, warnOnUnload: boolean = active) {
  const blocker = useBlocker(active);

  // A dialog still open when the work gets saved has nothing left to warn about: the reader stays, unblocked.
  useEffect(() => {
    if (!active && blocker.state === 'blocked') blocker.reset();
  }, [active, blocker]);

  useEffect(() => {
    if (!warnOnUnload) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [warnOnUnload]);

  return blocker;
}
