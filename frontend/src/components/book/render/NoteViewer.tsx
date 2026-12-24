import type { KeyboardEvent, RefObject } from 'react';
import { cn } from '@/lib/utils';
import { NOTE_READING, type NoteBodyProps } from '../config/noteDesigns';
import { FOCUS } from '../config/shell';
import type { JournalMarker } from '../domain/bookMarkers';
import { clamp } from '../domain/values';
import type { ReadableNote } from './BookActionsContext';
import { NotePaper, noteHasHeading } from './elements/NotePaper';
import { STICKY_MARKER_TYPE, stickyMarkerLook } from './markers/MarkerVisual';
import { StickyReadingPaper } from './StickyReadingPaper';

const isMarker = (note: ReadableNote): note is JournalMarker => 'kind' in note;
const hasTitle = (note: ReadableNote): boolean => (isMarker(note) ? Boolean(note.header) : noteHasHeading(note));

export const noteName = (note: ReadableNote): string => (hasTitle(note) ? (note.title?.trim() ?? '') : '');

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
  scroller.scrollTop = clamp(scroller.scrollTop + distance, 0, scroller.scrollHeight);
}

export function NoteViewer({ note, name, scrollerRef }: { note: ReadableNote; name: string; scrollerRef: RefObject<HTMLDivElement | null> }) {
  const bodyProps: NoteBodyProps = {
    ref: scrollerRef,
    role: 'group',
    'aria-label': name,
    tabIndex: 0,
    'data-note-scroll': '',
    className: cn('min-h-0 flex-auto select-text overflow-y-auto overscroll-contain [scrollbar-color:var(--book-rule-strong)_transparent] [scrollbar-width:thin]', FOCUS),
  };
  const text = <div className="whitespace-pre-wrap [overflow-wrap:anywhere]">{note.text?.trim()}</div>;
  return (
    <div className={cn('flex flex-col', NOTE_READING.width, NOTE_READING.height)}>
      {isMarker(note) ? (
        <StickyReadingPaper {...stickyMarkerLook(note)} type={STICKY_MARKER_TYPE} title={note.header ? noteName(note) : undefined} bodyProps={bodyProps}>
          {text}
        </StickyReadingPaper>
      ) : (
        <NotePaper element={note} reading bodyProps={bodyProps}>
          {text}
        </NotePaper>
      )}
    </div>
  );
}
