/*
 * Alpine Atlas composites built on top of the shadcn/ui primitives in this folder.
 * Primitive components (tabs, dropdown-menu, switch, checkbox, alert, skeleton, …) live in
 * their own files; this module only holds app-specific compositions.
 */
import React, { useRef, useState } from 'react';
import { cva } from 'class-variance-authority';
import { Check, Copy, ExternalLink } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { copyToClipboard } from '@/lib/clipboard';
import { Button, buttonClass, type ButtonVariant } from './button';
import { Input } from './input';
import { Dialog } from './dialog';
import { useToast } from './toast';

export interface IconButtonProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label'> {
  'aria-label': string;
  variant?: ButtonVariant;
  loading?: boolean;
}

export const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(
  ({ variant = 'ghost', className, ...props }, ref) => (
    <Button ref={ref} variant={variant} size="icon" className={className} {...props} />
  )
);
IconButton.displayName = 'IconButton';

export type ChipSize = 'sm' | 'md';

export const chipVariants = cva(
  'relative inline-flex items-center justify-center rounded-[var(--radius-pill)] font-medium transition-colors cursor-pointer whitespace-nowrap select-none disabled:opacity-50',
  {
    variants: {
      size: {
        sm: "h-7 sm:h-6 coarse:h-7 px-2 gap-1 text-xs coarse:after:content-[''] coarse:after:absolute coarse:after:-inset-y-2 coarse:after:inset-x-0",
        md: "h-8 sm:h-[26px] coarse:h-8 px-2.5 sm:px-2 coarse:px-2.5 gap-1 text-xs coarse:after:content-[''] coarse:after:absolute coarse:after:-inset-y-1.5 coarse:after:inset-x-0",
      } satisfies Record<ChipSize, string>,
      selected: {
        true: 'bg-[var(--route-primary-soft)] text-[var(--route-ink)] shadow-[inset_0_0_0_1px_var(--route-primary)]',
        false: 'bg-[var(--surface-inset)] text-[var(--ink-secondary)] atlas-interactive',
      },
    },
    defaultVariants: {
      size: 'md',
      selected: false,
    },
  }
);

export interface ChipProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  selected?: boolean;
  size?: ChipSize;
}

export function Chip({ selected = false, size = 'md', className, children, ...props }: ChipProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={cn(chipVariants({ size, selected }), className)}
      {...props}
    >
      {children}
    </button>
  );
}

export interface SegmentedOption<T extends string> {
  value: T;
  label: React.ReactNode;
  ariaLabel?: string;
  title?: string;
  testId?: string;
  /** The element id, for a tabpanel that is labelled by this tab. */
  id?: string;
}

export type SegmentedTone = 'inset' | 'paper';
export type SegmentedSize = 'default' | 'roomy' | 'icon';

const TRACK_TONE: Record<SegmentedTone, string> = {
  inset: 'bg-[var(--surface-inset)] border border-[var(--border-subtle)]',
  paper: 'bg-[var(--book-paper-edge)]',
};

const THUMB_TONE: Record<SegmentedTone, { on: string; off: string }> = {
  inset: {
    on: 'bg-[var(--segment-active)] text-[var(--ink-primary)] shadow-xs',
    off: 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]',
  },
  paper: {
    on: 'bg-[var(--book-pop)] text-[var(--book-ink)] shadow-xs',
    off: 'text-[var(--book-ink-2)] hover:text-[var(--book-ink)]',
  },
};

const COARSE_HIT = "coarse:after:content-[''] coarse:after:absolute coarse:after:-inset-y-2 coarse:after:inset-x-0";
const ROOMY_COARSE_HIT = "coarse:before:content-[''] coarse:before:absolute coarse:before:inset-x-0 coarse:before:-inset-y-[7px]";
const ICON_HIT = "before:content-[''] before:absolute before:-inset-x-0.5 before:-inset-y-1";
const BASE_BUTTON = `relative inline-flex items-center justify-center font-semibold transition-colors cursor-pointer whitespace-nowrap select-none`;
const FOCUS_RING = 'outline-offset-2 focus-visible:outline-2 focus-visible:outline-[var(--book-focus)]';

const BUTTON_SIZE: Record<SegmentedSize, { compact: string; regular: string }> = {
  default: {
    compact: `h-[26px] sm:h-[22px] coarse:h-[30px] px-1.5 sm:px-2 gap-1 text-xs ${COARSE_HIT}`,
    regular: `h-[30px] sm:h-[26px] coarse:h-[30px] px-2 sm:px-2.5 gap-1.5 text-xs sm:text-[13px] ${COARSE_HIT}`,
  },
  roomy: { compact: `h-[30px] px-2.5 gap-1.5 text-[13px] ${ROOMY_COARSE_HIT} ${FOCUS_RING}`, regular: `h-[30px] px-3 gap-1.5 text-[13px] ${ROOMY_COARSE_HIT} ${FOCUS_RING}` },
  icon: { compact: `h-9 w-10 gap-0 ${ICON_HIT} ${FOCUS_RING}`, regular: `h-9 w-10 gap-0 ${ICON_HIT} ${FOCUS_RING}` },
};

export function SegmentedControl<T extends string>({
  value,
  onValueChange,
  options,
  ariaLabel,
  fullWidth = false,
  compact = false,
  tone = 'inset',
  size = 'default',
  pill = false,
  tabs,
  controls,
  scroll = false,
  arrowKeys = true,
  listRef,
  listStyle,
  className,
}: {
  value: T;
  onValueChange: (val: T) => void;
  options: SegmentedOption<T>[];
  ariaLabel: string;
  fullWidth?: boolean;
  compact?: boolean;
  /** Track colour: the app's inset surface, or the journal's paper edge inside the book. */
  tone?: SegmentedTone;
  size?: SegmentedSize;
  /** Fully rounded track and thumb, to sit beside circular buttons. */
  pill?: boolean;
  /** Tab semantics (tablist, tab, aria-selected) for a control that switches a panel. */
  tabs?: boolean;
  /** The id of the tabpanel the tabs switch. */
  controls?: string;
  /** Scrolls sideways when the options outgrow the space, keeping a 44 px high touch band around the track. */
  scroll?: boolean;
  /** Arrow keys move the selection (one tab stop). Off, every option is a tab stop and the arrows reach the page, e.g. a book that turns on them. */
  arrowKeys?: boolean;
  listRef?: React.Ref<HTMLDivElement>;
  listStyle?: React.CSSProperties;
  className?: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  const handleKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (!arrowKeys) return;
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % options.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + options.length) % options.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = options.length - 1;
    if (nextIdx !== null) {
      e.preventDefault();
      onValueChange(options[nextIdx].value);
      refs.current[nextIdx]?.focus();
    }
  };

  const trackRadius = pill ? 'rounded-full' : 'rounded-[var(--radius-control)]';
  const trackPad = size === 'default' ? (compact ? 'p-[2px]' : 'p-[3px]') : 'p-[2px] gap-1';
  const trackMin = size === 'default' ? (compact ? 'min-h-8 sm:min-h-7 coarse:min-h-9' : 'min-h-9 sm:min-h-8 coarse:min-h-9') : '';
  const sizing = BUTTON_SIZE[size][compact ? 'compact' : 'regular'];
  const thumbTone = THUMB_TONE[tone];

  const group = {
    role: tabs ? 'tablist' : 'radiogroup',
    'aria-label': ariaLabel,
  } as const;
  const trackClass = cn(fullWidth ? 'flex w-full' : 'inline-flex', 'items-center', trackPad, trackMin, trackRadius, TRACK_TONE[tone]);

  const buttons = options.map((opt, idx) => {
    const active = opt.value === value;
    return (
      <button
        key={opt.value}
        ref={(el) => {
          refs.current[idx] = el;
        }}
        type="button"
        role={tabs ? 'tab' : 'radio'}
        {...(tabs ? { 'aria-selected': active, 'aria-controls': controls } : { 'aria-checked': active })}
        id={opt.id}
        data-testid={opt.testId}
        aria-label={opt.ariaLabel}
        title={opt.title}
        tabIndex={active || !arrowKeys ? 0 : -1}
        onClick={() => onValueChange(opt.value)}
        onKeyDown={(e) => handleKeyDown(e, idx)}
        className={cn(BASE_BUTTON, sizing, pill ? 'rounded-full' : 'rounded-[5px]', fullWidth && 'flex-1', active ? thumbTone.on : thumbTone.off)}
      >
        {opt.label}
      </button>
    );
  });

  if (scroll) {
    return (
      <div
        {...group}
        ref={listRef}
        style={listStyle}
        className={cn('min-w-0 max-w-full overflow-x-auto [scrollbar-width:none] coarse:py-[5px]', className)}
      >
        <div className={cn(trackClass, 'w-max')}>{buttons}</div>
      </div>
    );
  }

  return (
    <div {...group} className={cn(trackClass, className)}>
      {buttons}
    </div>
  );
}

export function InsetPanel({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        'p-3 rounded-[var(--radius-control)] bg-[var(--surface-inset)] border border-[var(--border-subtle)]',
        className
      )}
    >
      {children}
    </div>
  );
}

export function SectionLabel({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <h3 className={cn('text-xs font-semibold text-[var(--ink-secondary)]', className)}>
      {children}
    </h3>
  );
}

export function CopyField({
  value,
  ariaLabel,
  openHref,
  openLabel,
  className,
}: {
  value: string;
  ariaLabel: string;
  openHref?: string;
  openLabel?: string;
  className?: string;
}) {
  const { t } = useTranslation();
  const { pushToast } = useToast();
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const ok = await copyToClipboard(value);
    if (ok) {
      setCopied(true);
      pushToast({ title: t('app.copied') });
      window.setTimeout(() => setCopied(false), 1600);
    } else {
      pushToast({ title: t('sharing.copyFailed'), tone: 'danger' });
    }
  };

  return (
    <div className={cn('flex items-center gap-1.5', className)}>
      <Input
        readOnly
        inputSize="sm"
        value={value}
        aria-label={ariaLabel}
        onFocus={(e) => e.currentTarget.select()}
        className="font-mono bg-[var(--surface)]"
      />
      <Button size="sm" variant="secondary" className="shrink-0" onClick={handleCopy}>
        {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
        {copied ? t('app.copied') : t('app.copy')}
      </Button>
      {openHref && (
        <a
          href={openHref}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={openLabel ?? t('sharing.openLink')}
          title={openLabel ?? t('sharing.openLink')}
          className={buttonClass('secondary', 'icon', 'shrink-0')}
        >
          <ExternalLink className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
        </a>
      )}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  secondaryAction,
  className,
}: {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  secondaryAction?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('text-center py-12 px-4 flex flex-col items-center', className)}>
      {icon && (
        <div className="h-12 w-12 rounded-full bg-[var(--route-primary-soft)] text-[var(--route-ink)] inline-flex items-center justify-center mb-3.5">
          {icon}
        </div>
      )}
      <h2 className="text-lg font-semibold text-[var(--ink-primary)]">{title}</h2>
      {description && (
        <p className="text-sm text-[var(--ink-muted)] mt-1 max-w-md">{description}</p>
      )}
      {(action || secondaryAction) && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          {action}
          {secondaryAction}
        </div>
      )}
    </div>
  );
}

export function FullPageState({
  header,
  icon,
  title,
  description,
  action,
}: {
  header?: React.ReactNode;
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="min-h-[100dvh] flex flex-col bg-[var(--canvas)] text-[var(--ink-primary)]">
      {header}
      <main className="flex-1 flex items-center justify-center p-4">
        <div className="w-full max-w-md atlas-card p-6 sm:p-8 text-center space-y-4">
          {icon && <div className="flex justify-center">{icon}</div>}
          <div className="space-y-1.5">
            <h1 className="text-lg font-semibold">{title}</h1>
            {description && <p className="text-sm text-[var(--ink-muted)]">{description}</p>}
          </div>
          {action && <div className="pt-1 flex justify-center">{action}</div>}
        </div>
      </main>
    </div>
  );
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel,
  tone = 'danger',
  loading = false,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  confirmLabel: string;
  cancelLabel: string;
  tone?: 'danger' | 'primary';
  loading?: boolean;
  onConfirm: () => void | Promise<void>;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="ghost" disabled={loading} onClick={() => onOpenChange(false)}>
            {cancelLabel}
          </Button>
          <Button
            variant={tone === 'danger' ? 'danger' : 'primary'}
            loading={loading}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      {description && <p className="text-sm text-[var(--ink-secondary)]">{description}</p>}
    </Dialog>
  );
}
