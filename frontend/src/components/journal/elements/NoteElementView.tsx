import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import type { NoteElement } from '../journalDocument';
import { computeNoteAutoGrowHeight } from '../canvasTransform';
import { resolveNoteDesign } from '@/components/book/config/noteDesigns';
import {
  resolveNoteFontFamily,
  resolveNotePaperTint,
} from '@/components/book/config/palettes';

const BASE_NOTE_FONT_CQW = 2.6;
const NOTE_LINE_HEIGHT = 1.65;

export interface NoteElementViewProps {
  element: NoteElement;
  designMode: boolean;
  isSelected: boolean;
  isEditingText: boolean;
  canQuickEdit: boolean;
  pageHeightPx: number;
  onRequestEditText: () => void;
  onFinishEditText: () => void;
  onChange: (patch: Partial<NoteElement>) => void;
}

export function NoteElementView({
  element,
  designMode,
  isSelected,
  isEditingText,
  canQuickEdit,
  pageHeightPx,
  onRequestEditText,
  onFinishEditText,
  onChange,
}: NoteElementViewProps) {
  const { t } = useTranslation();
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const designSpec = resolveNoteDesign(element.variant);
  const tintSpec = resolveNotePaperTint(element.stickyColor ?? designSpec.defaultTint);
  const fontSpec = resolveNoteFontFamily(element.fontFamily);
  const showHeading =
    typeof element.showHeading === 'boolean'
      ? element.showHeading
      : designSpec.defaultShowHeading;

  const editable = isEditingText && !element.locked;
  const fontSizeCss = `calc(${BASE_NOTE_FONT_CQW * element.fontScale} * var(--ju, 1cqw))`;
  const lineHeightCss = `${NOTE_LINE_HEIGHT}`;

  useEffect(() => {
    if (editable && textareaRef.current) {
      textareaRef.current.focus();
      const len = textareaRef.current.value.length;
      textareaRef.current.setSelectionRange(len, len);
    }
  }, [editable]);

  const handleTextChange = (nextText: string) => {
    const patch: Partial<NoteElement> = { text: nextText };
    const ta = textareaRef.current;
    if (ta && pageHeightPx > 0) {
      const contentH = ta.scrollHeight + 24;
      const grownH = computeNoteAutoGrowHeight(element, contentH, pageHeightPx);
      if (grownH > element.h + 0.25) {
        patch.h = grownH;
      }
    }
    onChange(patch);
  };

  const usesTintedSurface = designSpec.usesPaperTint;
  const textColorStyle = usesTintedSurface ? tintSpec.textHex : 'var(--ink-primary)';
  const mutedColorStyle = usesTintedSurface ? tintSpec.mutedTextHex : 'var(--ink-muted)';

  const surfaceBackgroundStyle: React.CSSProperties = {
    backgroundColor: usesTintedSurface ? tintSpec.bgHex : 'transparent',
    color: textColorStyle,
    border: usesTintedSurface ? `1px solid ${tintSpec.borderHex}` : undefined,
    padding: usesTintedSurface
      ? 'calc(1.8 * var(--ju, 1cqw)) calc(2.0 * var(--ju, 1cqw))'
      : 'calc(0.6 * var(--ju, 1cqw)) calc(0.8 * var(--ju, 1cqw))',
    clipPath: designSpec.hasTornEdge
      ? 'polygon(0% 1%, 4% 0%, 9% 1.5%, 16% 0.3%, 23% 1.2%, 31% 0%, 39% 1.4%, 48% 0.2%, 57% 1.3%, 66% 0%, 75% 1.2%, 84% 0.3%, 93% 1.3%, 100% 0.4%, 99.4% 96%, 94% 99%, 87% 96.5%, 79% 99.5%, 71% 96.8%, 63% 99.2%, 54% 96.6%, 45% 99.4%, 36% 96.8%, 27% 99.2%, 18% 96.5%, 9% 99.4%, 2% 97%, 0% 99%)'
      : undefined,
  };

  const bodyPatternStyle: React.CSSProperties = {
    fontSize: fontSizeCss,
    lineHeight: lineHeightCss,
    fontFamily: fontSpec.cssFontFamily,
    fontStyle: fontSpec.italic ? 'italic' : 'normal',
    ...(designSpec.hasRuledLines
      ? {
          backgroundImage: usesTintedSurface
            ? 'repeating-linear-gradient(to bottom, transparent 0, transparent calc(1em * 1.65 - 1px), rgba(50, 74, 110, 0.16) calc(1em * 1.65 - 1px), rgba(50, 74, 110, 0.16) calc(1em * 1.65))'
            : 'repeating-linear-gradient(to bottom, transparent 0, transparent calc(1em * 1.65 - 1px), var(--journal-rule) calc(1em * 1.65 - 1px), var(--journal-rule) calc(1em * 1.65))',
        }
      : {}),
    ...(designSpec.hasDotGrid
      ? {
          backgroundImage:
            'radial-gradient(circle, rgba(64, 58, 46, 0.28) 1px, transparent 1px)',
          backgroundSize: 'calc(2.6 * var(--ju, 1cqw)) calc(2.6 * var(--ju, 1cqw))',
        }
      : {}),
  };

  return (
    <div
      data-testid={`journal-note-surface-${element.id}`}
      data-note-variant={designSpec.id}
      data-note-heading={showHeading ? 'true' : 'false'}
      data-no-book-swipe={editable ? 'true' : undefined}
      onDoubleClick={(e) => {
        if (!canQuickEdit || element.locked) return;
        e.stopPropagation();
        onRequestEditText();
      }}
      onBlur={(e) => {
        if (!editable) return;
        const nextFocus = e.relatedTarget as Node | null;
        if (nextFocus && e.currentTarget.contains(nextFocus)) return;
        onFinishEditText();
      }}
      onKeyDown={(e) => {
        if (editable && e.key === 'Escape') {
          e.stopPropagation();
          onFinishEditText();
        }
      }}
      className={cn(
        'w-full h-full flex flex-col overflow-hidden transition-shadow',
        usesTintedSurface && 'rounded-[calc(0.8*var(--ju,1cqw))] shadow-[var(--journal-photo-shadow)]',
        editable && 'ring-2 ring-[var(--journal-handle-brass)] rounded-[4px]',
        !designMode && canQuickEdit && !element.locked && 'cursor-text'
      )}
      style={surfaceBackgroundStyle}
    >
      {designSpec.id === 'sticky' && (
        <div
          aria-hidden="true"
          className="h-[calc(0.9*var(--ju,1cqw))] -mx-[calc(2.0*var(--ju,1cqw))] -mt-[calc(1.8*var(--ju,1cqw))] mb-[calc(1.0*var(--ju,1cqw))] opacity-35 shrink-0"
          style={{ backgroundColor: 'rgba(0,0,0,0.08)' }}
        />
      )}

      {showHeading && (
        <div
          data-testid={`journal-note-heading-${element.id}`}
          className="mb-[calc(0.8*var(--ju,1cqw))] pb-[calc(0.5*var(--ju,1cqw))] border-b shrink-0"
          style={{
            borderColor: designSpec.hasIndexHeaderRule
              ? 'rgba(182, 75, 50, 0.55)'
              : usesTintedSurface
                ? 'rgba(0,0,0,0.14)'
                : 'var(--journal-rule)',
          }}
        >
          {editable ? (
            <input
              type="text"
              value={element.title ?? ''}
              onChange={(e) => onChange({ title: e.target.value })}
              onPointerDown={(e) => e.stopPropagation()}
              placeholder={t('journal.noteTitlePlaceholder')}
              maxLength={80}
              className="w-full bg-transparent border-0 outline-none uppercase font-semibold tracking-[0.14em]"
              style={{
                fontSize: 'calc(1.7 * var(--ju, 1cqw))',
                color: mutedColorStyle,
              }}
            />
          ) : (
            <div
              className="uppercase font-semibold tracking-[0.14em] truncate"
              style={{
                fontSize: 'calc(1.7 * var(--ju, 1cqw))',
                color: mutedColorStyle,
              }}
            >
              {element.title?.trim() || t('atlas.journal.notesLabel')}
            </div>
          )}
        </div>
      )}

      <div className="flex-1 min-h-0 relative" style={bodyPatternStyle}>
        {editable ? (
          <textarea
            ref={textareaRef}
            data-testid={`journal-note-textarea-${element.id}`}
            value={element.text}
            onChange={(e) => handleTextChange(e.target.value)}
            onPointerDown={(e) => e.stopPropagation()}
            placeholder={t('atlas.journal.notePlaceholder')}
            className="w-full h-full bg-transparent border-0 outline-none resize-none"
            style={{
              fontSize: 'inherit',
              lineHeight: 'inherit',
              fontFamily: 'inherit',
              fontStyle: 'inherit',
              color: textColorStyle,
            }}
          />
        ) : (
          <div
            className={cn(
              'w-full h-full whitespace-pre-wrap break-words overflow-hidden',
              !element.text.trim() && 'opacity-50 italic'
            )}
            style={{ color: textColorStyle }}
          >
            {element.text.trim() ||
              (designMode && isSelected
                ? t('journal.noteDoubleClickHint')
                : t('atlas.journal.notePlaceholder'))}
          </div>
        )}
      </div>
    </div>
  );
}
