import type { CSSProperties, HTMLAttributes, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { NOTE_READING, resolveNoteDesign, type NoteBodyProps } from '../../config/noteDesigns';
import { pageType } from '../../config/pageType';
import { stickyDesignSpec } from '../../config/stickyDesigns';
import type { NoteElement } from '../../domain/chapterDocument';
import { StickyPaper } from '../StickyPaper';
import { StickyReadingPaper } from '../StickyReadingPaper';
import { noteLook } from './noteLook';

export function noteHasHeading(element: NoteElement): boolean {
  return typeof element.showHeading === 'boolean' ? element.showHeading : resolveNoteDesign(element.variant).defaultShowHeading;
}

interface NotePaperProps {
  element: NoteElement;
  /** `null` is the printed heading; a node takes its place while it is edited. */
  heading?: ReactNode;
  /** The whole note at reading size on a paper of its own height, scrolling inside. */
  reading?: boolean;
  frame?: HTMLAttributes<HTMLDivElement> & { [key: `data-${string}`]: string | undefined };
  editing?: boolean;
  bodyProps?: NoteBodyProps;
  /** The text carries the ruled lines itself, because it scrolls. */
  rulesScroll?: boolean;
  children: ReactNode;
}

/** The lines or dots a note is written on. */
export function noteRules(element: NoteElement): CSSProperties {
  const design = resolveNoteDesign(element.variant);
  const { tint, body } = noteLook(element, design);
  if (design.id === 'sticky') return { backgroundImage: stickyDesignSpec(element.stickyDesign).ruled?.(tint.textHex) };
  return { backgroundImage: body.backgroundImage, backgroundSize: body.backgroundSize };
}

/** The look of a note, the same on the page and in the viewer. */
export function NotePaper({ element, heading, reading = false, frame, editing = false, bodyProps, rulesScroll = false, children }: NotePaperProps) {
  const { t } = useTranslation();
  const design = resolveNoteDesign(element.variant);
  const { tint, surface, body, mutedColor, headingRule } = noteLook(element, design, reading ? NOTE_READING : undefined);
  const showHeading = noteHasHeading(element);
  const headingId = `book-note-heading-${element.id}`;

  if (design.id === 'sticky') {
    const { fontSize, fontFamily, fontStyle } = body;
    const sticky = { design: element.stickyDesign, paper: tint.bgHex, ink: tint.textHex, titleTestId: headingId, title: showHeading ? (heading ?? (element.title?.trim() || '')) : undefined };
    if (reading) {
      return (
        <StickyReadingPaper {...sticky} type={{ fontFamily, fontStyle }} bodyProps={bodyProps}>
          {children}
        </StickyReadingPaper>
      );
    }
    return (
      <div {...frame} className={cn('relative h-full w-full', editing && 'ring-2 ring-[var(--book-brass)]')}>
        <StickyPaper {...sticky} type={{ fontSize, fontFamily, fontStyle }} rulesScroll={rulesScroll}>
          {children}
        </StickyPaper>
      </div>
    );
  }

  const paper: CSSProperties = reading
    ? { ...surface, backgroundColor: design.usesPaperTint ? surface.backgroundColor : 'var(--book-paper)', padding: NOTE_READING.padding }
    : surface;
  const headingStyle: CSSProperties = { fontSize: pageType(1.7), color: mutedColor };
  return (
    <div
      {...frame}
      className={cn(
        'flex w-full flex-col overflow-hidden',
        reading ? 'min-h-0 rounded-[var(--radius-inner)] shadow-[var(--book-shadow-photo)]' : 'h-full',
        design.usesPaperTint && !reading && 'rounded-[calc(0.8*var(--ju))] shadow-[var(--book-shadow-photo)]',
        editing && 'rounded-[4px] ring-2 ring-[var(--book-brass)]'
      )}
      style={paper}
    >
      {showHeading && (
        <div
          data-testid={headingId}
          className="shrink-0 border-b"
          style={{ borderColor: headingRule, marginBottom: 'calc(0.8 * var(--ju))', paddingBottom: 'calc(0.5 * var(--ju))' }}
        >
          {heading ?? (
            <div className="truncate font-semibold uppercase tracking-[0.14em]" style={headingStyle}>
              {element.title?.trim() || t('book.elements.notesLabel')}
            </div>
          )}
        </div>
      )}
      {reading ? (
        <div {...bodyProps}>
          <div style={body}>{children}</div>
        </div>
      ) : (
        <div className="relative min-h-0 flex-1" style={rulesScroll ? { ...body, backgroundImage: undefined } : body}>
          {children}
        </div>
      )}
    </div>
  );
}
