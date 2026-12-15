import React from 'react';
import { cva } from 'class-variance-authority';
import { cn } from '@/lib/utils';

export type BadgeTone = 'neutral' | 'primary' | 'walk' | 'danger';

export const badgeVariants = cva(
  'inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium rounded-[var(--radius-pill)] whitespace-nowrap',
  {
    variants: {
      tone: {
        neutral: 'bg-[var(--surface-inset)] text-[var(--ink-secondary)]',
        primary: 'bg-[var(--route-primary-soft)] text-[var(--route-ink)]',
        walk: 'bg-[var(--walk-accent-soft)] text-[var(--walk-ink)]',
        danger: 'bg-[var(--danger-soft)] text-[var(--danger-ink)]',
      } satisfies Record<BadgeTone, string>,
    },
    defaultVariants: {
      tone: 'neutral',
    },
  }
);

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
}

export function Badge({ tone = 'neutral', className, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}
