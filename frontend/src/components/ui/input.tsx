import React from 'react';
import { cva } from 'class-variance-authority';
import { cn } from '@/lib/utils';

/** Shared field chrome for Input, Textarea and Select triggers (valid/invalid border + focus ring). */
export const fieldStateVariants = cva(
  'rounded-[var(--radius-control)] bg-[var(--surface-inset)] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] border focus:bg-[var(--surface)] focus:outline-none transition-colors disabled:opacity-55',
  {
    variants: {
      invalid: {
        true: 'border-[var(--danger)] focus:border-[var(--danger)] focus:shadow-[0_0_0_3px_var(--danger-soft)]',
        false:
          'border-[var(--border-input)] focus:border-[var(--route-primary)] focus:shadow-[0_0_0_3px_var(--focus-ring)]',
      },
    },
    defaultVariants: {
      invalid: false,
    },
  }
);

export const inputSizeVariants = cva('', {
  variants: {
    inputSize: {
      sm: 'h-9 sm:h-8 coarse:h-9 px-2.5 text-sm sm:text-[13px] coarse:text-sm',
      md: 'h-10 sm:h-9 coarse:h-10 px-3 text-base sm:text-sm coarse:text-base',
    },
  },
  defaultVariants: {
    inputSize: 'md',
  },
});

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  inputSize?: 'sm' | 'md';
  invalid?: boolean;
  errorMessage?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, inputSize = 'md', invalid = false, errorMessage, id, ...props }, ref) => {
    const errorId = errorMessage && id ? `${id}-error` : undefined;
    const isInvalid = invalid || Boolean(errorMessage);

    const inputEl = (
      <input
        ref={ref}
        id={id}
        aria-invalid={isInvalid || undefined}
        aria-describedby={errorId || props['aria-describedby']}
        className={cn(
          'w-full min-w-0',
          inputSizeVariants({ inputSize }),
          fieldStateVariants({ invalid: isInvalid }),
          className
        )}
        {...props}
      />
    );

    if (!errorMessage) return inputEl;

    return (
      <div className="space-y-1">
        {inputEl}
        <p id={errorId} role="alert" className="text-xs text-[var(--danger-ink)]">
          {errorMessage}
        </p>
      </div>
    );
  }
);
Input.displayName = 'Input';
