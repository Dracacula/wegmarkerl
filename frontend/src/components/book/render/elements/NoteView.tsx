import type { ComponentProps, CSSProperties, ReactNode } from 'react';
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
import { useBookActions } from '../BookActionsContext';
import { ClampedText } from '../ClampedText';
import { StickyHint, StickyText } from '../StickyPaper';
import { useReadingOverflow } from '../overflow/useReadingOverflow';
import { NoteCutTag } from './NoteMarks';
import { NotePaper, noteRules } from './NotePaper';
import { noteLook } from './noteLook';
import { useNoteTyping } from './useNoteTyping';

type Clamped = Pick<ComponentProps<typeof ClampedText>, 'onCut' | 'overflow' | 'textStyle'>;

function PaperText({ text, placeholder, color, ...clamped }: { text: string; placeholder: string; color: string } & Clamped) {
  return (
    <ClampedText textClassName="whitespace-pre-wrap break-words" className={cn(!text.trim() && 'italic opacity-50')} {...clamped}>
      <span style={{ color }}>{text.trim() || placeholder}</span>
    </ClampedText>
  );
}

export function NoteView(props: ElementViewProps<NoteElement>) {
  const { element, onPatch, mode } = props;
  const { t } = useTranslation();
  const placeholder = t(useIsUpcoming(props.trip, props.today) ? 'book.elements.notePlaceholderUpcoming' : 'book.elements.notePlaceholder');
  const { editable, textareaRef, handlers } = useNoteTyping(canEditText(props));
  const patch = patcherFor<NoteElement>('note', onPatch);
  const openNote = useBookActions()?.openNote;

  const design = resolveNoteDesign(element.variant);
  const { textColor, mutedColor } = noteLook(element, design);
  const sticky = design.id === 'sticky';
  const designing = mode === 'design';
  const written = element.text.trim() !== '';
  const overflow = useReadingOverflow({
    element,
    mode,
    name: t('book.elements.noteReadAll'),
    open: openNote && written ? (origin) => openNote(element, origin) : undefined,
  });
  const cut = overflow.overflows && written;
  const rules = noteRules(element);
  const rulesScroll = overflow.box.scrolls && overflow.overflows && !editable;
  const clamped: Clamped = {
    onCut: overflow.box.onOverflow,
    textStyle: rulesScroll ? rules : undefined,
    overflow: { ...overflow.box, more: { label: (count) => t('book.elements.moreLines', { count }), style: { color: mutedColor, ...(rulesScroll ? rules : {}) } } },
  };

  const frame = {
    'data-testid': `book-note-${element.id}`,
    'data-no-book-swipe': editable ? 'true' : undefined,
    ...handlers,
  };

  const title = (style: CSSProperties, className: string) => (
    <ElementInput
      aria-label={t('book.markers.options.stickyTitle')}
      value={element.title}
      onValue={(title) => patch({ title })}
      placeholder={t(sticky ? 'book.stickyTitle' : 'book.elements.noteTitlePlaceholder')}
      maxLength={MARKER_CATALOG.stickyTitleMax}
      className={cn('w-full', className)}
      style={style}
    />
  );

  const heading = (): ReactNode => {
    if (!editable) return sticky && designing && !element.title?.trim() ? <StickyHint>{t('book.stickyTitle')}</StickyHint> : null;
    if (sticky) return title({ font: 'inherit', color: 'inherit', padding: 0 }, '');
    return title({ fontSize: pageType(1.7), color: mutedColor }, 'font-semibold uppercase tracking-[0.14em]');
  };

  const printed = sticky ? (
    <StickyText {...clamped}>{element.text.trim() || <StickyHint>{placeholder}</StickyHint>}</StickyText>
  ) : (
    <PaperText text={element.text} placeholder={placeholder} color={textColor} {...clamped} />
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

  /** While typing, the printed text is laid out unseen behind the field: it alone tells what a reader will miss. */
  const content = editable ? (
    <div className="relative h-full w-full">
      {designing && (
        <div aria-hidden="true" className="invisible absolute inset-0">
          {printed}
        </div>
      )}
      {area}
    </div>
  ) : (
    printed
  );

  return (
    <>
      {!editable && overflow.behind}
      <NotePaper element={element} heading={heading()} frame={frame} editing={editable} rulesScroll={rulesScroll}>
        {content}
      </NotePaper>
      {!editable && overflow.above}
      {cut && designing && !element.scrollable && <NoteCutTag elementId={element.id} />}
    </>
  );
}
