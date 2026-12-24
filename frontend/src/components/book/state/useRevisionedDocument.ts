import { useEffect, useMemo, useSyncExternalStore } from 'react';
import {
  RevisionedDocumentController,
  type RevisionedDocView,
  type RevisionedDocumentOptions,
} from './revisionedDocumentController';

export type { RevisionedConflict, RevisionedStatus } from './revisionedDocumentController';

export function useRevisionedDocument<T>(opts: RevisionedDocumentOptions<T>): RevisionedDocView<T> {
  // Deps are the key alone on purpose.
  const controller = useMemo(() => new RevisionedDocumentController(opts), [opts.key]);

  useEffect(() => {
    controller.configure(opts);
    controller.syncServer(opts.json, opts.revision);
  });
  useEffect(() => () => void controller.detach(), [controller]);

  return useSyncExternalStore(controller.subscribe, controller.getSnapshot);
}

export type RevisionedDoc<T> = ReturnType<typeof useRevisionedDocument<T>>;
