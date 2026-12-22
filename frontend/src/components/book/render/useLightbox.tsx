import { useCallback, useState } from 'react';
import type { BookActions } from './BookActionsContext';
import { Lightbox, type LightboxState } from './Lightbox';

export function useLightbox() {
  const [state, setState] = useState<LightboxState | null>(null);
  const open = useCallback<NonNullable<BookActions['openLightbox']>>((images, index, origin) => setState({ images, index, origin }), []);
  const node = (
    <Lightbox state={state} onIndexChange={(next) => setState((current) => (current ? { ...current, index: next } : current))} onClose={() => setState(null)} />
  );
  return { open, isOpen: state !== null, node };
}
