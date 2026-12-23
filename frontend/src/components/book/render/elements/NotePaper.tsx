import type { CSSProperties, HTMLAttributes, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { NOTE_READING, resolveNoteDesign } from '../../config/noteDesigns';
import { pageType } from '../../config/pageType';
import { stickyDesignSpec } from '../../config/stickyDesigns';
import type { NoteElement } from '../../domain/chapterDocument';
import { StickyPaper } from '../StickyPaper';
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
  bodyProps?: HTMLAttributes<HTMLDivElement> & { ref?: React.Ref<HTMLDivElement>; 'data-note-scroll'?: string };
  children: ReactNode;
}

/** The look of a note, the same on the page and in the viewer. */
export function NotePaper({ element, heading, reading = false, frame, editing = false, bodyProps, children }: NotePaperProps) {
  const { t } = useTranslation();
  const design = resolveNoteDesign(element.variant);
  const { tint, surface, body, mutedColor, headingRule } = noteLook(element, design, reading ? NOTE_READING : undefined);
  const showHeading = noteHasHeading(element);
  const headingId = `book-note-heading-${element.id}`;

  if (design.id === 'sticky') {
    const type: CSSProperties = { fontSize: body.fontSize, fontFamily: body.fontFamily, fontStyle: body.fontStyle, ...(reading && { lineHeight: body.lineHeight }) };
    return (
      <div {...frame} className={cn(reading ? 'flex min-h-0 w-full flex-col' : 'relative h-full w-full', editing && 'ring-2 ring-[var(--book-brass)]')}>
        <StickyPaper
          design={element.stickyDesign}
          paper={tint.bgHex}
          ink={tint.textHex}
          type={type}
          unit={reading ? NOTE_READING.stickyUnit : undefined}
          grows={reading}
          titleTestId={headingId}
          title={showHeading ? (heading ?? (element.title?.trim() || '')) : undefined}
        >
          {reading ? (
            <div {...bodyProps}>
              <div style={{ backgroundImage: stickyDesignSpec(element.stickyDesign).ruled?.(tint.textHex, `${NOTE_READING.lineHeight}px`) }}>{children}</div>
            </div>
          ) : (
            children
          )}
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
        <div className="relative min-h-0 flex-1" style={body}>
          {children}
        </div>
      )}
    </div>
  );
}
