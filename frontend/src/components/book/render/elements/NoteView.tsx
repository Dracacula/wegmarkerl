import { useEffect, useRef, useState, type CSSProperties, type HTMLAttributes } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { CHAPTER_LIMITS } from '../../config/stage';
import { NOTE_TYPE, resolveNoteDesign } from '../../config/noteDesigns';
import { resolveNoteFontFamily, resolveNotePaperTint } from '../../config/palettes';
import type { NoteElement } from '../../domain/chapterDocument';
import { useIsUpcoming } from '../useIsUpcoming';
import { useBookActions } from '../BookActionsContext';
import { canEditText, patcherFor, type ElementViewProps } from './viewTypes';
import { pageType } from '../../config/pageType';
import { MARKER_CATALOG } from '../../domain/catalog';
import { StickyHint, StickyPaper, StickyText } from '../StickyPaper';

const TORN_EDGE =
  'polygon(0% 1%, 4% 0%, 9% 1.5%, 16% 0.3%, 23% 1.2%, 31% 0%, 39% 1.4%, 48% 0.2%, 57% 1.3%, 66% 0%, 75% 1.2%, 84% 0.3%, 93% 1.3%, 100% 0.4%, 99.4% 96%, 94% 99%, 87% 96.5%, 79% 99.5%, 71% 96.8%, 63% 99.2%, 54% 96.6%, 45% 99.4%, 36% 96.8%, 27% 99.2%, 18% 96.5%, 9% 99.4%, 2% 97%, 0% 99%)';
const LINE = `calc(1em * ${NOTE_TYPE.lineHeight})`;

export function NoteView(props: ElementViewProps<NoteElement>) {
  const { element, onPatch } = props;
  const { t } = useTranslation();
  const placeholder = t(useIsUpcoming(props.trip, props.today) ? 'book.elements.notePlaceholderUpcoming' : 'book.elements.notePlaceholder');
  const [typing, setTyping] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const allowed = canEditText(props);
  const editable = allowed && typing;
  const pressedSelected = useRef(false);
  const patch = patcherFor<NoteElement>('note', onPatch);
  const commitEdit = useBookActions()?.commitEdit;
  const commitRef = useRef(commitEdit);
  commitRef.current = commitEdit;

  const design = resolveNoteDesign(element.variant);
  const tint = resolveNotePaperTint(element.stickyColor ?? design.defaultTint);
  const font = resolveNoteFontFamily(element.fontFamily);
  const showHeading = typeof element.showHeading === 'boolean' ? element.showHeading : design.defaultShowHeading;
  const tinted = design.usesPaperTint;
  const textColor = tinted ? tint.textHex : 'var(--book-ink)';
  const mutedColor = tinted ? tint.mutedTextHex : 'var(--book-ink-3)';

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

  const surface: CSSProperties = {
    backgroundColor: tinted ? tint.bgHex : 'transparent',
    color: textColor,
    border: tinted ? `1px solid ${tint.borderHex}` : undefined,
    padding: tinted
      ? 'calc(1.8 * var(--ju)) calc(2.0 * var(--ju))'
      : 'calc(0.6 * var(--ju)) calc(0.8 * var(--ju))',
    clipPath: design.hasTornEdge ? TORN_EDGE : undefined,
  };

  const body: CSSProperties = {
    fontSize: `calc(${NOTE_TYPE.baseFontUnits * element.fontScale} * var(--ju))`,
    lineHeight: NOTE_TYPE.lineHeight,
    fontFamily: font.cssFontFamily,
    fontStyle: font.italic ? 'italic' : 'normal',
    ...(design.hasRuledLines
      ? {
          backgroundImage: tinted
            ? `repeating-linear-gradient(to bottom, transparent 0, transparent calc(${LINE} - 1px), rgba(50, 74, 110, 0.16) calc(${LINE} - 1px), rgba(50, 74, 110, 0.16) ${LINE})`
            : `repeating-linear-gradient(to bottom, transparent 0, transparent calc(${LINE} - 1px), var(--book-rule) calc(${LINE} - 1px), var(--book-rule) ${LINE})`,
        }
      : {}),
    ...(design.hasDotGrid
      ? {
          backgroundImage: 'radial-gradient(circle, rgba(64, 58, 46, 0.28) 1px, transparent 1px)',
          backgroundSize: 'calc(2.6 * var(--ju)) calc(2.6 * var(--ju))',
        }
      : {}),
  };

  const headingRule = design.hasIndexHeaderRule
    ? 'rgba(182, 75, 50, 0.55)'
    : tinted
      ? 'rgba(0,0,0,0.14)'
      : 'var(--book-rule)';

  const frame = {
    'data-testid': `book-note-${element.id}`,
    'data-note-variant': design.id,
    'data-note-heading': showHeading ? 'true' : 'false',
    'data-no-book-swipe': editable ? 'true' : undefined,
  };
  /** Selection is read at pointerdown: the press that selects must not also start typing. */
  const handlers: HTMLAttributes<HTMLDivElement> = {
    onPointerDown: (e) => {
      pressedSelected.current = e.currentTarget.closest('[data-element-id]')?.getAttribute('data-selected') === 'true';
    },
    onClick: () => {
      if (allowed && pressedSelected.current) setTyping(true);
      pressedSelected.current = false;
    },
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

  const title = (style: CSSProperties, className: string) => (
    <input
      type="text"
      aria-label={t('book.markers.options.stickyTitle')}
      value={element.title ?? ''}
      onChange={(e) => patch({ title: e.target.value })}
      onPointerDown={(e) => e.stopPropagation()}
      placeholder={t(design.id === 'sticky' ? 'book.stickyTitle' : 'book.elements.noteTitlePlaceholder')}
      maxLength={MARKER_CATALOG.stickyTitleMax}
      className={cn('w-full border-0 bg-transparent outline-none', className)}
      style={style}
    />
  );

  const area = (
    <textarea
      ref={textareaRef}
      data-testid={`book-note-textarea-${element.id}`}
      value={element.text}
      maxLength={CHAPTER_LIMITS.noteChars}
      onChange={(e) => patch({ text: e.target.value })}
      onPointerDown={(e) => e.stopPropagation()}
      placeholder={placeholder}
      className="h-full w-full resize-none border-0 bg-transparent p-0 outline-none"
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
        tinted && 'rounded-[calc(0.8*var(--ju))] shadow-[var(--book-shadow-photo)]',
        editable && 'rounded-[4px] ring-2 ring-[var(--book-brass)]'
      )}
      style={surface}
    >
      {showHeading && (
        <div
          data-testid={`book-note-heading-${element.id}`}
          className="shrink-0 border-b"
          style={{ borderColor: headingRule, marginBottom: 'calc(0.8 * var(--ju))', paddingBottom: 'calc(0.5 * var(--ju))' }}
        >
          {editable ? (
            title({ fontSize: pageType(1.7), color: mutedColor }, 'font-semibold uppercase tracking-[0.14em]')
          ) : (
            <div
              className="truncate font-semibold uppercase tracking-[0.14em]"
              style={{ fontSize: pageType(1.7), color: mutedColor }}
            >
              {element.title?.trim() || t('book.elements.notesLabel')}
            </div>
          )}
        </div>
      )}

      <div className="relative min-h-0 flex-1" style={body}>
        {editable ? (
          area
        ) : (
          <div
            className={cn('h-full w-full overflow-hidden whitespace-pre-wrap break-words', !element.text.trim() && 'italic opacity-50')}
            style={{ color: textColor }}
          >
            {element.text.trim() || placeholder}
          </div>
        )}
      </div>
    </div>
  );
}
