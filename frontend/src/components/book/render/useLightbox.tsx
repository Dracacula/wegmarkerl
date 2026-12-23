import { useCallback, useState } from 'react';
import type { BookActions } from './BookActionsContext';
import { Lightbox, type LightboxState } from './Lightbox';

export function useLightbox() {
  const [state, setState] = useState<LightboxState | null>(null);
  const open = useCallback<NonNullable<BookActions['openLightbox']>>((images, index, origin) => setState({ images, index, origin }), []);
  const openNote = useCallback<NonNullable<BookActions['openNote']>>((note, origin) => setState({ note, origin }), []);
  const node = (
    <Lightbox state={state} onIndexChange={(next) => setState((current) => (current && 'images' in current ? { ...current, index: next } : current))} onClose={() => setState(null)} />
  );
  return { open, openNote, isOpen: state !== null, node };
}
