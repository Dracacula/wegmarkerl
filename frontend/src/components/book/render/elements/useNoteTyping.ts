import { useEffect, useRef, useState, type HTMLAttributes } from 'react';
import { useBookActions } from '../BookActionsContext';
import { useSelectedPress } from './useSelectedPress';

export function useNoteTyping(allowed: boolean) {
  const [typing, setTyping] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const editable = allowed && typing;
  const commitEdit = useBookActions()?.commitEdit;
  const commitRef = useRef(commitEdit);
  commitRef.current = commitEdit;

  useEffect(() => {
    if (!allowed) setTyping(false);
  }, [allowed]);

  useEffect(() => {
    if (!editable) return;
    return () => commitRef.current?.('text');
  }, [editable]);

  useEffect(() => {
    const area = textareaRef.current;
    if (editable && area) {
      area.focus();
      area.setSelectionRange(area.value.length, area.value.length);
    }
  }, [editable]);

  const press = useSelectedPress(() => {
    if (allowed) setTyping(true);
  });
  const handlers: HTMLAttributes<HTMLDivElement> = {
    ...press,
    onDoubleClick: (e) => {
      if (!allowed) return;
      e.stopPropagation();
      setTyping(true);
    },
    onBlur: (e) => {
      const next = e.relatedTarget as Node | null;
      if (editable && !(next && e.currentTarget.contains(next))) setTyping(false);
    },
    onKeyDown: (e) => {
      if (editable && e.key === 'Escape') {
        e.stopPropagation();
        setTyping(false);
      }
    },
  };

  return { editable, textareaRef, handlers };
}
