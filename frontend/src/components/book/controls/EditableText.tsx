import { useEffect, useLayoutEffect, useRef, useState, type ClipboardEvent, type CSSProperties, type ElementType, type KeyboardEvent } from 'react';
import { TEXT_EDIT } from '../config/frontMatter';
import { plainText } from '../domain/bookEdits';
import { PIN, THREAD_BG } from '../config/thread';

interface Props {
  value: string;
  fallback: string;
  max: number;
  label: string;
  placeholder?: string;
  hintOpacity?: number;
  as?: ElementType;
  testId?: string;
  className?: string;
  style?: CSSProperties;
  autoFocus?: boolean;
  onChange(text: string): void;
  onBegin?(): void;
  onCancel?(): boolean;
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

/** Where the selection lies in the node's text; the end of the text when it is elsewhere. */
function selectedSpan(node: HTMLElement): { start: number; end: number } {
  const range = window.getSelection()?.rangeCount ? window.getSelection()!.getRangeAt(0) : null;
  const length = (node.textContent ?? '').length;
  if (!range || !node.contains(range.startContainer) || !node.contains(range.endContainer)) return { start: length, end: length };
  const lead = document.createRange();
  lead.selectNodeContents(node);
  lead.setEnd(range.startContainer, range.startOffset);
  const start = lead.toString().length;
  return { start, end: start + range.toString().length };
}

function EmptyCue({ placeholder, style, hintOpacity }: Pick<Props, 'placeholder' | 'style' | 'hintOpacity'>) {
  return (
    <>
      {placeholder && (
        <span aria-hidden="true" data-testid="text-placeholder" className="pointer-events-none absolute inset-x-0 top-0 opacity-50" style={{ ...style, opacity: hintOpacity }}>
          {placeholder}
        </span>
      )}
      <i aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0" style={{ borderBottom: TEXT_EDIT.cueLine, opacity: TEXT_EDIT.cueOpacity }} />
    </>
  );
}

function SelectionFrame() {
  return (
    <span aria-hidden="true" data-testid="text-frame" className="pointer-events-none absolute" style={{ inset: -TEXT_EDIT.frameInset, background: THREAD_BG }}>
      {CORNERS.map((corner, i) => (
        <span key={i} style={{ ...PIN, ...corner }} />
      ))}
    </span>
  );
}

export function EditableText({ value, fallback, max, label, placeholder, hintOpacity, as: Tag = 'span', testId, className, style, autoFocus, onChange, onBegin, onCancel, onCommit }: Props) {
  const ref = useRef<HTMLElement>(null);
  const [focused, setFocused] = useState(false);
  const composing = useRef(false);
  const current = useRef({ value, fallback });
  current.current = { value, fallback };
  const atFocus = useRef('');
  /** Only changes from elsewhere may rewrite the text, or the caret jumps. */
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
    const current = node.textContent ?? '';
    const { start, end } = selectedSpan(node);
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
      {value === '' && !focused && fallback === '' && <EmptyCue placeholder={placeholder} style={style} hintOpacity={hintOpacity} />}
      {focused && <SelectionFrame />}
    </div>
  );
}
