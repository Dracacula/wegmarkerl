import type { ComponentProps, CSSProperties, ReactNode } from 'react';
import { NOTE_READING, type NoteBodyProps } from '../config/noteDesigns';
import { stickyDesignSpec } from '../config/stickyDesigns';
import { StickyPaper } from './StickyPaper';

interface StickyReadingPaperProps extends Pick<ComponentProps<typeof StickyPaper>, 'design' | 'paper' | 'ink' | 'title' | 'titleTestId'> {
  type: Pick<CSSProperties, 'fontFamily' | 'fontStyle'>;
  bodyProps?: NoteBodyProps;
  children: ReactNode;
}

/** A sticky note at reading size, scrolling inside its own paper: the same for a page note and a book marker. */
export function StickyReadingPaper({ design, paper, ink, type, title, titleTestId, bodyProps, children }: StickyReadingPaperProps) {
  const line = `${NOTE_READING.lineHeight}px`;
  return (
    <div className="flex min-h-0 w-full flex-col">
      <StickyPaper design={design} paper={paper} ink={ink} type={{ ...type, fontSize: `${NOTE_READING.fontSize}px`, lineHeight: line }} unit={NOTE_READING.stickyUnit} grows title={title} titleTestId={titleTestId}>
        <div {...bodyProps}>
          <div style={{ backgroundImage: stickyDesignSpec(design).ruled?.(ink, line) }}>{children}</div>
        </div>
      </StickyPaper>
    </div>
  );
}
