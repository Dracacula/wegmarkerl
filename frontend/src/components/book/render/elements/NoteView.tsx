import type { CSSProperties, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { CHAPTER_LIMITS } from '../../config/stage';
import { resolveNoteDesign } from '../../config/noteDesigns';
import type { NoteElement } from '../../domain/chapterDocument';
import { useIsUpcoming } from '../useIsUpcoming';
import { canEditText, patcherFor, type ElementViewProps } from './viewTypes';
import { ElementInput } from './ElementInput';
import { pageType } from '../../config/pageType';
import { MARKER_CATALOG } from '../../domain/catalog';
import { StickyHint, StickyPaper, StickyText } from '../StickyPaper';
import { noteLook } from './noteLook';
import { useNoteTyping } from './useNoteTyping';

interface PaperHeadingProps {
  element: NoteElement;
  editable: boolean;
  rule: string;
  color: string;
  input(style: CSSProperties, className: string): ReactNode;
}

function PaperHeading({ element, editable, rule, color, input }: PaperHeadingProps) {
  const { t } = useTranslation();
  const style: CSSProperties = { fontSize: pageType(1.7), color };
  return (
    <div
      data-testid={`book-note-heading-${element.id}`}
      className="shrink-0 border-b"
      style={{ borderColor: rule, marginBottom: 'calc(0.8 * var(--ju))', paddingBottom: 'calc(0.5 * var(--ju))' }}
    >
      {editable ? (
        input(style, 'font-semibold uppercase tracking-[0.14em]')
      ) : (
        <div className="truncate font-semibold uppercase tracking-[0.14em]" style={style}>
          {element.title?.trim() || t('book.elements.notesLabel')}
        </div>
      )}
    </div>
  );
}

function PaperText({ text, placeholder, color }: { text: string; placeholder: string; color: string }) {
  return (
    <div className={cn('h-full w-full overflow-hidden whitespace-pre-wrap break-words', !text.trim() && 'italic opacity-50')} style={{ color }}>
      {text.trim() || placeholder}
    </div>
  );
}

export function NoteView(props: ElementViewProps<NoteElement>) {
  const { element, onPatch } = props;
  const { t } = useTranslation();
  const placeholder = t(useIsUpcoming(props.trip, props.today) ? 'book.elements.notePlaceholderUpcoming' : 'book.elements.notePlaceholder');
  const { editable, textareaRef, handlers } = useNoteTyping(canEditText(props));
  const patch = patcherFor<NoteElement>('note', onPatch);

  const design = resolveNoteDesign(element.variant);
  const { tint, surface, body, textColor, mutedColor, headingRule } = noteLook(element, design);
  const showHeading = typeof element.showHeading === 'boolean' ? element.showHeading : design.defaultShowHeading;

  const frame = {
    'data-testid': `book-note-${element.id}`,
    'data-note-variant': design.id,
    'data-note-heading': showHeading ? 'true' : 'false',
    'data-no-book-swipe': editable ? 'true' : undefined,
  };

  const title = (style: CSSProperties, className: string) => (
    <ElementInput
      aria-label={t('book.markers.options.stickyTitle')}
      value={element.title}
      onValue={(title) => patch({ title })}
      placeholder={t(design.id === 'sticky' ? 'book.stickyTitle' : 'book.elements.noteTitlePlaceholder')}
      maxLength={MARKER_CATALOG.stickyTitleMax}
      className={cn('w-full', className)}
      style={style}
    />
  );

  const area = (
    <ElementInput
      multiline
      ref={textareaRef}
      data-testid={`book-note-textarea-${element.id}`}
      value={element.text}
      maxLength={CHAPTER_LIMITS.noteChars}
      onValue={(text) => patch({ text })}
      placeholder={placeholder}
      className="h-full w-full resize-none p-0"
      style={{ fontSize: 'inherit', lineHeight: 'inherit', fontFamily: 'inherit', fontStyle: 'inherit', color: textColor }}
    />
  );

  if (design.id === 'sticky') {
    const hint = props.mode === 'design' && <StickyHint>{t('book.stickyTitle')}</StickyHint>;
    return (
      <div {...frame} {...handlers} className={cn('relative h-full w-full', editable && 'ring-2 ring-[var(--book-brass)]')}>
        <StickyPaper
          design={element.stickyDesign}
          paper={tint.bgHex}
          ink={tint.textHex}
          type={{ fontSize: body.fontSize, fontFamily: body.fontFamily, fontStyle: body.fontStyle }}
          titleTestId={`book-note-heading-${element.id}`}
          title={showHeading ? (editable ? title({ font: 'inherit', color: 'inherit', padding: 0 }, '') : element.title?.trim() || hint || '') : undefined}
        >
          {editable ? area : <StickyText>{element.text.trim() || <StickyHint>{placeholder}</StickyHint>}</StickyText>}
        </StickyPaper>
      </div>
    );
  }

  return (
    <div
      {...frame}
      {...handlers}
      className={cn(
        'flex h-full w-full flex-col overflow-hidden',
        design.usesPaperTint && 'rounded-[calc(0.8*var(--ju))] shadow-[var(--book-shadow-photo)]',
        editable && 'rounded-[4px] ring-2 ring-[var(--book-brass)]'
      )}
      style={surface}
    >
      {showHeading && <PaperHeading element={element} editable={editable} rule={headingRule} color={mutedColor} input={title} />}

      <div className="relative min-h-0 flex-1" style={body}>
        {editable ? area : <PaperText text={element.text} placeholder={placeholder} color={textColor} />}
      </div>
    </div>
  );
}
