import { useCallback, useEffect, useRef } from 'react';
import { useBlocker, useLocation, useNavigate, type BlockerFunction } from 'react-router-dom';

/**
 * Keeps Back from leaving while `busy`. The router only sees a Back that stays in this document, so a page
 * that was opened directly gets an entry of its own to go back to for that time.
 */
export function useIgnoreBack(busy: boolean, needsEntry = true) {
  const blocker = useBlocker(
    useCallback<BlockerFunction>(({ historyAction }) => busy && historyAction === 'POP', [busy])
  );
  const location = useLocation();
  const navigate = useNavigate();
  const added = useRef(false);

  useEffect(() => {
    if (blocker.state === 'blocked') blocker.reset();
  }, [blocker]);

  useEffect(() => {
    if (busy && needsEntry && !added.current && location.key === 'default') {
      added.current = true;
      navigate(location.pathname + location.search, { replace: false });
    } else if (!busy && added.current) {
      added.current = false;
      navigate(-1);
    }
  }, [busy, needsEntry, location, navigate]);
}
