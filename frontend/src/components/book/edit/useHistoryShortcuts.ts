import { useEffect, useRef } from 'react';
import { EDITABLE_TARGET } from '../render/useBookTurning';

export const UNDO_KEY = 'z';
export const REDO_KEYS = ['y'] as const;

interface HistoryControls {
  undo(): void;
  redo(): void;
  canUndo: boolean;
  canRedo: boolean;
}

interface Options {
  history: HistoryControls;
  paused?: boolean;
}

/** Ctrl/Cmd+Z undoes, Ctrl/Cmd+Shift+Z and Ctrl+Y redo; text fields keep their native undo. */
export function useHistoryShortcuts({ history, paused = false }: Options): void {
  const latest = useRef(history);
  latest.current = history;

  useEffect(() => {
    if (paused) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || !(event.ctrlKey || event.metaKey)) return;
      if (event.target instanceof Element && event.target.closest(EDITABLE_TARGET)) return;
      const key = event.key.toLowerCase();
      const redo = (key === UNDO_KEY && event.shiftKey) || (REDO_KEYS as readonly string[]).includes(key);
      const undo = key === UNDO_KEY && !event.shiftKey;
      if (!undo && !redo) return;
      const { canUndo, canRedo } = latest.current;
      if (redo ? !canRedo : !canUndo) return;
      event.preventDefault();
      if (redo) latest.current.redo();
      else latest.current.undo();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [paused]);
}
