import React from 'react';
import { cva } from 'class-variance-authority';
import { AlertCircle } from 'lucide-react';
import { cn } from '@/lib/utils';

export type AlertTone = 'danger' | 'info' | 'warning';

export const alertVariants = cva(
  'px-3.5 py-3 rounded-[var(--radius-control)] flex flex-wrap items-center justify-between gap-3',
  {
    variants: {
      tone: {
        danger: 'bg-[var(--danger-soft)] text-[var(--danger-ink)]',
        warning: 'bg-[var(--walk-accent-soft)] text-[var(--warning-ink)]',
        info: 'bg-[var(--route-primary-soft)] text-[var(--route-ink)]',
      } satisfies Record<AlertTone, string>,
    },
    defaultVariants: {
      tone: 'danger',
    },
  }
);

export function AlertTitle({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('text-sm font-semibold leading-snug', className)} {...props} />;
}

export function AlertDescription({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('text-xs mt-0.5', className)} {...props} />;
}

export interface AlertProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'title'> {
  tone?: AlertTone;
  title?: React.ReactNode;
  description?: React.ReactNode;
  /** Trailing action (e.g. a retry button), wraps below the message on narrow widths. */
  action?: React.ReactNode;
}

/**
 * Atlas alert (`role="alert"`). Pass `title`/`description` for the standard layout, or compose
 * `AlertTitle`/`AlertDescription` as children (shadcn/ui style).
 */
export function Alert({
  tone = 'danger',
  title,
  description,
  action,
  className,
  children,
  ...props
}: AlertProps) {
  return (
    <div role="alert" className={cn(alertVariants({ tone }), className)} {...props}>
      <div className="flex items-start gap-2.5 min-w-0 flex-1">
        <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
        <div className="min-w-0">
          {title && <AlertTitle>{title}</AlertTitle>}
          {description && <AlertDescription>{description}</AlertDescription>}
          {children}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
