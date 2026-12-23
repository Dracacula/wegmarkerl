import type { KeyboardEvent, RefObject } from 'react';
import { cn } from '@/lib/utils';
import { NOTE_READING } from '../config/noteDesigns';
import { FOCUS } from '../config/shell';
import type { NoteElement } from '../domain/chapterDocument';
import { NotePaper, noteHasHeading } from './elements/NotePaper';

export const noteName = (note: NoteElement): string => (noteHasHeading(note) ? (note.title?.trim() ?? '') : '');

export const overflows = (scroller: HTMLElement | null): boolean => scroller !== null && scroller.scrollHeight > scroller.clientHeight;

const SCROLL_STEPS: Record<string, (page: number) => number> = {
  ArrowUp: () => -NOTE_READING.lineHeight,
  ArrowDown: () => NOTE_READING.lineHeight,
  PageUp: (page) => -page,
  PageDown: (page) => page,
  ' ': (page) => page,
  Home: () => -Infinity,
  End: () => Infinity,
};

/** The focus starts on Close, so the reading keys are passed on to the text; inside the text the browser handles them. */
export function scrollNote(event: KeyboardEvent, scroller: HTMLElement | null): void {
  const step = SCROLL_STEPS[event.key];
  if (!step || !scroller || !overflows(scroller) || event.target === scroller) return;
  event.preventDefault();
  const distance = step(scroller.clientHeight - NOTE_READING.lineHeight) * (event.key === ' ' && event.shiftKey ? -1 : 1);
  scroller.scrollTop = Math.max(0, Math.min(scroller.scrollHeight, scroller.scrollTop + distance));
}

export function NoteViewer({ note, name, scrollerRef }: { note: NoteElement; name: string; scrollerRef: RefObject<HTMLDivElement | null> }) {
  return (
    <div className={cn('flex flex-col', NOTE_READING.width, NOTE_READING.height)}>
      <NotePaper
        element={note}
        reading
        bodyProps={{
          ref: scrollerRef,
          role: 'group',
          'aria-label': name,
          tabIndex: 0,
          'data-note-scroll': '',
          className: cn('min-h-0 flex-auto select-text overflow-y-auto overscroll-contain [scrollbar-color:var(--book-rule-strong)_transparent] [scrollbar-width:thin]', FOCUS),
        }}
      >
        <div className="whitespace-pre-wrap [overflow-wrap:anywhere]">{note.text.trim()}</div>
      </NotePaper>
    </div>
  );
}
