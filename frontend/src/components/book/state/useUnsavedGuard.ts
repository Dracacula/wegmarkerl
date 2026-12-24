import { useEffect } from 'react';
import { useBlocker } from 'react-router-dom';
import { isFailed, type RevisionedStatus } from './revisionedDocumentController';

export function hasUnsavedWork(statuses: readonly (RevisionedStatus | undefined)[]): boolean {
  return statuses.some(isFailed);
}

export function hasPendingWork(docs: readonly ({ status: RevisionedStatus; unsaved: boolean } | undefined)[]): boolean {
  return docs.some((doc) => doc !== undefined && (doc.unsaved || isFailed(doc.status)));
}

export function useUnsavedGuard(active: boolean, warnOnUnload: boolean = active) {
  const blocker = useBlocker(active);

  // Reset a blocker that no longer has a reason.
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
