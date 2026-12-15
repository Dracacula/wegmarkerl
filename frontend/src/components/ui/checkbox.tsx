import React from 'react';
import { cn } from '@/lib/utils';

/*
 * Native checkbox styled with the Atlas accent (no @radix-ui/react-checkbox dependency installed).
 * Keeps the boolean `onChange(checked)` contract used across the app.
 */
export interface CheckboxProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'onChange' | 'checked'> {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** When set, renders a labelled row (`className` then applies to the row). */
  label?: React.ReactNode;
  hint?: string;
}

const checkboxInputClass =
  'h-[18px] w-[18px] rounded-[4px] accent-[var(--route-primary)] shrink-0 cursor-pointer';

export const Checkbox = React.forwardRef<HTMLInputElement, CheckboxProps>(
  ({ checked, onChange, disabled, label, hint, className, ...props }, ref) => {
    const input = (
      <input
        ref={ref}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className={label === undefined ? cn(checkboxInputClass, className) : checkboxInputClass}
        {...props}
      />
    );

    if (label === undefined) return input;

    return (
      <label
        className={cn(
          'flex items-center gap-2.5 min-h-11 py-1.5 text-sm sm:text-[13px] text-[var(--ink-primary)] cursor-pointer select-none',
          disabled && 'opacity-55 cursor-not-allowed',
          className
        )}
      >
        {input}
        <span className="min-w-0 flex-1">
          <span className="inline-flex items-center gap-1.5">{label}</span>
          {hint && <span className="block text-xs text-[var(--ink-muted)] mt-0.5">{hint}</span>}
        </span>
      </label>
    );
  }
);
Checkbox.displayName = 'Checkbox';
