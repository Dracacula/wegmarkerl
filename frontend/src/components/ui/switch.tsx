import React from 'react';
import * as RadixSwitch from '@radix-ui/react-switch';
import { cn } from '@/lib/utils';

export interface SwitchProps extends React.ComponentPropsWithoutRef<typeof RadixSwitch.Root> {
  /** When set, renders an Atlas settings row: label (+ hint) on the left, switch on the right. */
  label?: React.ReactNode;
  hint?: string;
}

const SwitchControl = React.forwardRef<
  React.ComponentRef<typeof RadixSwitch.Root>,
  React.ComponentPropsWithoutRef<typeof RadixSwitch.Root>
>(({ className, ...props }, ref) => (
  <RadixSwitch.Root
    ref={ref}
    className={cn(
      'w-9 h-5 rounded-full bg-[var(--control-track-off)] data-[state=checked]:bg-[var(--route-primary)] transition-colors relative shrink-0 cursor-pointer disabled:cursor-not-allowed',
      className
    )}
    {...props}
  >
    <RadixSwitch.Thumb className="block w-4 h-4 rounded-full bg-white shadow-xs transition-transform translate-x-0.5 data-[state=checked]:translate-x-[18px]" />
  </RadixSwitch.Root>
));
SwitchControl.displayName = 'SwitchControl';

/**
 * shadcn/ui Switch. Without `label` it renders the bare switch; with `label` it renders the
 * labelled Atlas row (`className` then applies to the row).
 */
export const Switch = React.forwardRef<React.ComponentRef<typeof RadixSwitch.Root>, SwitchProps>(
  ({ label, hint, className, id, disabled, ...props }, ref) => {
    if (label === undefined) {
      return <SwitchControl ref={ref} id={id} disabled={disabled} className={className} {...props} />;
    }

    return (
      <label
        htmlFor={id}
        className={cn(
          'flex items-center justify-between gap-3 min-h-11 py-1.5 cursor-pointer select-none',
          disabled && 'opacity-55 cursor-not-allowed',
          className
        )}
      >
        <span className="min-w-0 flex-1">
          <span className="block text-sm sm:text-[13px] font-medium text-[var(--ink-primary)]">
            {label}
          </span>
          {hint && <span className="block text-xs text-[var(--ink-muted)] mt-0.5">{hint}</span>}
        </span>
        <SwitchControl ref={ref} id={id} disabled={disabled} {...props} />
      </label>
    );
  }
);
Switch.displayName = 'Switch';
