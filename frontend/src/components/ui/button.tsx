import React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva } from 'class-variance-authority';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'accent';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'icon';

export const buttonVariants = cva(
  'inline-flex items-center justify-center transition-[background-color,color,transform,opacity] duration-120 ease-[var(--ease-out)] active:scale-[0.97] rounded-[var(--radius-control)] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100 select-none whitespace-nowrap',
  {
    variants: {
      variant: {
        primary:
          'bg-[var(--route-primary)] text-[var(--ink-inverse)] border border-transparent hover:bg-[var(--route-primary-hover)] shadow-xs',
        secondary:
          'bg-[var(--surface)] text-[var(--ink-primary)] border border-transparent shadow-[var(--elevation-card)] atlas-interactive',
        ghost:
          'bg-transparent text-[var(--ink-secondary)] border border-transparent atlas-interactive',
        danger:
          'bg-[var(--danger)] text-[var(--ink-inverse)] border border-transparent hover:bg-[var(--danger-hover)] shadow-xs',
        accent:
          'bg-[var(--walk-accent-soft)] text-[var(--walk-ink)] border border-transparent hover:opacity-90',
      } satisfies Record<ButtonVariant, string>,
      size: {
        sm: 'h-9 sm:h-8 coarse:h-9 px-2.5 text-[13px] font-medium gap-1.5',
        md: 'h-10 sm:h-9 coarse:h-10 px-3.5 text-sm font-semibold gap-2',
        lg: 'h-11 sm:h-10 coarse:h-11 px-5 text-[15px] font-semibold gap-2',
        icon: 'h-10 w-10 sm:h-9 sm:w-9 coarse:h-10 coarse:w-10 p-0 justify-center',
      } satisfies Record<ButtonSize, string>,
    },
    defaultVariants: {
      variant: 'secondary',
      size: 'md',
    },
  }
);

/**
 * Class string for non-button elements (links, labels) that should look like a Button.
 * Caller classes win over conflicting defaults (e.g. `hidden sm:inline-flex`).
 */
export function buttonClass(
  variant: ButtonVariant = 'secondary',
  size: ButtonSize = 'md',
  className = ''
): string {
  return cn(buttonVariants({ variant, size }), className);
}

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  /** Render the single child element with button styling instead of a `<button>` (shadcn/ui `asChild`). */
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = 'secondary',
      size = 'md',
      loading = false,
      asChild = false,
      disabled,
      className,
      type = 'button',
      children,
      ...props
    },
    ref
  ) => {
    const classes = buttonClass(variant, size, className);

    if (asChild) {
      return (
        <Slot ref={ref} className={classes} aria-busy={loading || undefined} {...props}>
          {children}
        </Slot>
      );
    }

    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        className={classes}
        {...props}
      >
        {loading && <Loader2 className="h-4 w-4 animate-spin shrink-0" />}
        {children}
      </button>
    );
  }
);
Button.displayName = 'Button';
