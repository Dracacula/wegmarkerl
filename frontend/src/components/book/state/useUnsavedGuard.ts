import { useEffect } from 'react';
import { useBlocker } from 'react-router-dom';
import type { RevisionedStatus } from './useRevisionedDocument';

/** A conflict or a failed save means local edits exist that the server never took. */
export function hasUnsavedWork(statuses: readonly (RevisionedStatus | undefined)[]): boolean {
  return statuses.some((status) => status === 'conflict' || status === 'error');
}

/** Blocks in-app navigation (a data router is required) and closing the tab while `active`. */
export function useUnsavedGuard(active: boolean) {
  const blocker = useBlocker(active);

  // A dialog still open when the work gets saved has nothing left to warn about: the reader stays, unblocked.
  useEffect(() => {
    if (!active && blocker.state === 'blocked') blocker.reset();
  }, [active, blocker]);

  useEffect(() => {
    if (!active) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [active]);

  return blocker;
}
