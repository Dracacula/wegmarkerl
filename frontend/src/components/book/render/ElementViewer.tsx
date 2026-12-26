import type { CSSProperties, ReactNode, RefObject } from 'react';
import { cn } from '@/lib/utils';
import { ELEMENT_DEFAULTS } from '../config/elementStyles';
import { NOTE_READING } from '../config/noteDesigns';
import { resolveNotePaperTint } from '../config/palettes';
import type { ReadableElement } from './BookActionsContext';
import { ChecklistHeading, ChecklistRow, ChecklistRows } from './elements/ChecklistView';
import { QUOTE_TEXT, QuoteAttribution, QuoteKicker } from './elements/QuoteView';
import { StopRows, StopsHeading } from './elements/StopsView';
import { readingBody } from './NoteViewer';

interface Sheet {
  /** Pixels of one page unit, so that the text comes out at reading size. */
  unit: number;
  paper: string;
  ink: string;
  head: ReactNode;
  body: ReactNode;
  foot?: ReactNode;
}

function sheetOf(readable: ReadableElement): Sheet {
  switch (readable.type) {
    case 'stops':
      return {
        unit: 7.2,
        paper: 'var(--book-paper)',
        ink: 'var(--book-ink)',
        head: <StopsHeading heading={readable.name} count={readable.stops.length} />,
        body: <StopRows stops={readable.stops} look={readable.look} whole />,
      };
    case 'checklist': {
      const tint = resolveNotePaperTint(readable.element.tint ?? ELEMENT_DEFAULTS.checklist.tint);
      return {
        unit: 7.4,
        paper: tint.bgHex,
        ink: tint.textHex,
        head: <ChecklistHeading tint={tint}>{readable.name}</ChecklistHeading>,
        body: (
          <ChecklistRows>
            {readable.element.items.map((item) => (
              <ChecklistRow key={item.id} item={item} tint={tint} whole />
            ))}
          </ChecklistRows>
        ),
      };
    }
    case 'quote':
      return {
        unit: 6,
        paper: 'var(--book-paper-warm)',
        ink: 'var(--book-ink)',
        head: <QuoteKicker />,
        body: (
          <p className="whitespace-pre-line font-serif italic leading-snug [overflow-wrap:anywhere]" style={QUOTE_TEXT}>
            {readable.element.text.trim()}
          </p>
        ),
        foot: readable.element.attribution?.trim() && <QuoteAttribution>{readable.element.attribution.trim()}</QuoteAttribution>,
      };
  }
}

/** An element of a page at reading size, on the same sheet a note is read on. */
export function ElementViewer({ readable, scrollerRef }: { readable: ReadableElement; scrollerRef: RefObject<HTMLDivElement | null> }) {
  const { unit, paper, ink, head, body, foot } = sheetOf(readable);
  return (
    <div className={cn('flex flex-col', NOTE_READING.width, NOTE_READING.height)}>
      <div
        data-testid={`book-reading-${readable.type}`}
        className="flex min-h-0 w-full flex-col overflow-hidden font-serif rounded-[var(--radius-inner)] shadow-[var(--book-shadow-photo)]"
        style={{ '--ju': `${unit}px`, backgroundColor: paper, color: ink, padding: NOTE_READING.padding } as CSSProperties}
      >
        {head}
        <div {...readingBody(readable.name, scrollerRef)}>{body}</div>
        {foot && <div className="mt-3 shrink-0">{foot}</div>}
      </div>
    </div>
  );
}
