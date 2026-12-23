import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { ChevronRight, LoaderCircle, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { FOCUS } from '../../config/shell';
import { PILL, PILL_GREEN, PILL_OUTLINE, SUBTLE, WIDE_BUTTON } from '../sharingStyles';
import type { Problem } from './useStep';

export interface Size {
  sheet: boolean;
}

export function Chip({ icon: Icon, initial }: { icon?: LucideIcon; initial?: string }) {
  return (
    <span
      aria-hidden="true"
      className="grid size-8 shrink-0 place-items-center rounded-full text-[13px] font-semibold"
      style={initial === undefined ? { background: 'var(--book-brass-soft)', color: 'var(--book-brass-ink)' } : { background: 'var(--book-paper-warm)', color: 'var(--book-ink)', boxShadow: 'inset 0 0 0 1px var(--book-rule-strong)' }}
    >
      {Icon ? <Icon width={15} height={15} /> : initial}
    </span>
  );
}

export const ROW_TITLE = 'block text-[13px] font-semibold leading-[1.3] text-[var(--book-ink)] [overflow-wrap:anywhere]';
export const ROW_TEXT = 'block text-xs leading-[1.4] text-[var(--book-ink-3)] [overflow-wrap:anywhere]';

export function InfoRow({ icon, title, text, children }: { icon: LucideIcon; title: string; text: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <Chip icon={icon} />
      <span className="min-w-[9rem] flex-1">
        <b className={ROW_TITLE}>{title}</b>
        <small className={ROW_TEXT}>{text}</small>
      </span>
      {children && <span className="ml-auto">{children}</span>}
    </div>
  );
}

interface LinkRowProps {
  icon: LucideIcon;
  title: string;
  text: string;
  focusKey: string;
  testId: string;
  onOpen(): void;
}

export function LinkRow({ icon, title, text, focusKey, testId, onOpen }: LinkRowProps) {
  return (
    <button type="button" data-focus={focusKey} data-testid={testId} onClick={onOpen} className={`flex min-h-11 w-full items-center gap-2.5 rounded-lg border-0 bg-transparent p-0 text-left ${FOCUS}`}>
      <Chip icon={icon} />
      <span className="min-w-0 flex-1">
        <b className={ROW_TITLE}>{title}</b>
        <small className={ROW_TEXT}>{text}</small>
      </span>
      <ChevronRight aria-hidden="true" width={16} height={16} className="shrink-0 text-[var(--book-ink-3)]" />
    </button>
  );
}

interface BoxProps {
  icon?: LucideIcon;
  title: string;
  plain?: boolean;
  busy?: boolean;
  children: ReactNode;
}

export function Box({ icon: Icon, title, plain = false, busy = false, children }: BoxProps) {
  return (
    <div
      role="group"
      aria-label={title}
      aria-busy={busy || undefined}
      className="rounded-xl px-3.5 py-3 text-[13px] leading-[1.45] text-[var(--book-ink-2)]"
      style={plain ? { background: 'var(--book-paper-warm)', boxShadow: 'inset 0 0 0 1px var(--book-rule-strong)' } : { background: 'var(--book-brass-soft)' }}
    >
      <b className="mb-1 flex items-start gap-2 text-sm font-semibold leading-[1.4] text-[var(--book-ink)] [overflow-wrap:anywhere]">
        {Icon && <Icon aria-hidden="true" width={15} height={15} className="mt-[3px] shrink-0" />}
        <span className="min-w-0">{title}</span>
      </b>
      {children}
    </div>
  );
}

export const Actions = ({ children }: { children: ReactNode }) => <div className="mt-3 flex flex-wrap gap-2">{children}</div>;

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, Size {
  focusKey: string;
  icon?: LucideIcon;
  green?: boolean;
  wide?: boolean;
  /** The progress text while this button's step runs. */
  busyText?: string | false;
}

export function ActionButton({ focusKey, icon: Icon, green = false, wide = false, busyText = false, sheet, children, disabled, ...props }: ButtonProps) {
  return (
    <button
      type="button"
      {...props}
      data-focus={focusKey}
      disabled={disabled}
      className={wide ? WIDE_BUTTON(sheet) : `${PILL(sheet)} max-w-full disabled:opacity-60`}
      style={green ? PILL_GREEN : PILL_OUTLINE}
    >
      {busyText ? <LoaderCircle aria-hidden="true" width={14} height={14} className="shrink-0 animate-spin motion-reduce:animate-none" /> : Icon && <Icon aria-hidden="true" width={14} height={14} className="shrink-0" />}
      {busyText || children}
    </button>
  );
}

export const Hint = ({ children }: { children: ReactNode }) => <p className={`m-0 mt-2.5 ${SUBTLE}`}>{children}</p>;

export function Failure({ problem }: { problem: Problem | null }) {
  const { t } = useTranslation();
  if (!problem) return null;
  return (
    <p role="alert" className="m-0 mt-3 text-[13px] font-semibold" style={{ color: 'var(--book-danger-ink)' }}>
      {t(problem === 'unsaved' ? 'book.chapterSettings.unsaved' : 'book.chapterSettings.failed')}
    </p>
  );
}
