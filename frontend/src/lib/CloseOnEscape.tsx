import { useEffect } from 'react';
import { useBackLayer } from './backLayers';
import { useStableCallback } from './useStableCallback';

/** While it is mounted, Escape and Back close what it belongs to. A dialog, panel or menu that is open above it goes first. */
export function CloseOnEscape({ onClose }: { onClose: () => void }): null {
  useBackLayer();
  const close = useStableCallback(onClose);
  useEffect(() => {
    // Dialogs listen on the document and mark the event as used before it arrives here.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) close();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [close]);
  return null;
}
