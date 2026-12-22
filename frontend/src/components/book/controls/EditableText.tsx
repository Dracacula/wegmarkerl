import { useEffect, useLayoutEffect, useRef, useState, type ClipboardEvent, type CSSProperties, type ElementType, type KeyboardEvent } from 'react';
import { TEXT_EDIT } from '../config/frontMatter';
import { plainText } from '../domain/bookEdits';
import { PIN, THREAD_BG } from '../config/thread';

interface Props {
  value: string;
  /** Shown while the field is empty and not being typed in: what the book writes by itself. */
  fallback: string;
  max: number;
  label: string;
  /** What an empty field asks for, shown faintly until something is typed. */
  placeholder?: string;
  /** How faint the placeholder is, when not the default. */
  hintOpacity?: number;
  as?: ElementType;
  testId?: string;
  className?: string;
  style?: CSSProperties;
  /** Starts focused with the whole text selected: a rename that was asked for. */
  autoFocus?: boolean;
  /** Every keystroke, already cut to `max`. */
  onChange(text: string): void;
  /** Focus arrived: the point Escape returns to. */
  onBegin?(): void;
  /** Escape: the text goes back to what it was at focus; false when the book could not go back, so the field shows the book as it is. */
  onCancel?(): boolean;
  /** Leaving the field: the edit is finished. */
  onCommit?(): void;
}

const CORNERS: CSSProperties[] = [
  { left: -TEXT_EDIT.frameInset, top: -TEXT_EDIT.frameInset },
  { right: -TEXT_EDIT.frameInset, top: -TEXT_EDIT.frameInset },
  { right: -TEXT_EDIT.frameInset, bottom: -TEXT_EDIT.frameInset },
];

function selectAll(node: HTMLElement) {
  const range = document.createRange();
  range.selectNodeContents(node);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

function caretToEnd(node: HTMLElement) {
  const range = document.createRange();
  range.selectNodeContents(node);
  range.collapse(false);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

/** Inline plain-text editing: one line, a paste keeps only its text, and the length stops at `max`. */
export function EditableText({ value, fallback, max, label, placeholder, hintOpacity, as: Tag = 'span', testId, className, style, autoFocus, onChange, onBegin, onCancel, onCommit }: Props) {
  const ref = useRef<HTMLElement>(null);
  const [focused, setFocused] = useState(false);
  const composing = useRef(false);
  const current = useRef({ value, fallback });
  current.current = { value, fallback };
  const atFocus = useRef('');
  /** What this field last reported itself, so only changes from elsewhere (undo, redo, a reload) rewrite the text. */
  const reported = useRef<string | null>(null);

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || composing.current) return;
    if (focused && value === reported.current) return;
    reported.current = value;
    const shown = value || fallback;
    if (node.textContent !== shown) node.textContent = shown;
  }, [value, fallback, focused]);

  useEffect(() => {
    if (autoFocus) ref.current?.focus();
  }, [autoFocus]);

  const apply = (node: HTMLElement, raw: string) => {
    const text = plainText(raw, max);
    if (node.textContent !== text) {
      node.textContent = text;
      caretToEnd(node);
    }
    reported.current = text;
    onChange(text);
  };

  const onPaste = (event: ClipboardEvent<HTMLElement>) => {
    event.preventDefault();
    const node = event.currentTarget;
    const pasted = event.clipboardData.getData('text/plain');
    const range = window.getSelection()?.rangeCount ? window.getSelection()!.getRangeAt(0) : null;
    const current = node.textContent ?? '';
    let start = current.length;
    let end = current.length;
    if (range && node.contains(range.startContainer) && node.contains(range.endContainer)) {
      const lead = document.createRange();
      lead.selectNodeContents(node);
      lead.setEnd(range.startContainer, range.startOffset);
      start = lead.toString().length;
      end = start + range.toString().length;
    }
    const joined = current.slice(0, start) + plainText(pasted, max) + current.slice(end);
    apply(node, joined);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    event.stopPropagation();
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      event.currentTarget.blur();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      const node = event.currentTarget;
      const rewound = onCancel?.() ?? true;
      reported.current = null;
      node.textContent = rewound ? atFocus.current : current.current.value || current.current.fallback;
      node.blur();
    }
  };

  return (
    <div className="relative block w-full" data-editable-text="true" data-no-book-swipe="true">
      <Tag
        ref={ref}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-label={label}
        tabIndex={0}
        spellCheck={false}
        data-testid={testId}
        data-empty={value === '' ? 'true' : undefined}
        data-placeholder={placeholder}
        className={className}
        style={{ minWidth: value === '' ? TEXT_EDIT.minWidth : undefined, minHeight: '1em', cursor: 'text', outline: 'none', ...style }}
        onFocus={(event: React.FocusEvent<HTMLElement>) => {
          setFocused(true);
          atFocus.current = event.currentTarget.textContent ?? '';
          reported.current = value;
          onBegin?.();
          // What the book writes by itself is selected, so typing replaces it and leaving untouched keeps it.
          if (value === '' || autoFocus) selectAll(event.currentTarget);
        }}
        onBlur={() => {
          setFocused(false);
          onCommit?.();
        }}
        onCompositionStart={() => {
          composing.current = true;
        }}
        onCompositionEnd={(event: React.CompositionEvent<HTMLElement>) => {
          composing.current = false;
          apply(event.currentTarget, event.currentTarget.textContent ?? '');
        }}
        onInput={(event: React.FormEvent<HTMLElement>) => {
          const raw = event.currentTarget.textContent ?? '';
          if (!composing.current) return apply(event.currentTarget, raw);
          const text = plainText(raw, max);
          reported.current = text;
          onChange(text);
        }}
        onPaste={onPaste}
        onKeyDown={onKeyDown}
      />
      {value === '' && !focused && fallback === '' && placeholder && (
        <span aria-hidden="true" data-testid="text-placeholder" className="pointer-events-none absolute inset-x-0 top-0 opacity-50" style={{ ...style, opacity: hintOpacity }}>
          {placeholder}
        </span>
      )}
      {value === '' && !focused && fallback === '' && (
        <i aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0" style={{ borderBottom: TEXT_EDIT.cueLine, opacity: TEXT_EDIT.cueOpacity }} />
      )}
      {focused && (
        <span aria-hidden="true" data-testid="text-frame" className="pointer-events-none absolute" style={{ inset: -TEXT_EDIT.frameInset, background: THREAD_BG }}>
          {CORNERS.map((corner, i) => (
            <span key={i} style={{ ...PIN, ...corner }} />
          ))}
        </span>
      )}
    </div>
  );
}
