import React from 'react';
import { cn } from '@/lib/utils';

export type LabelProps = React.LabelHTMLAttributes<HTMLLabelElement>;

/** shadcn/ui-style form label (native `<label>`; no Radix label dependency needed). */
export const Label = React.forwardRef<HTMLLabelElement, LabelProps>(
  ({ className, ...props }, ref) => (
    <label
      ref={ref}
      className={cn('text-xs font-semibold text-[var(--ink-secondary)] leading-snug', className)}
      {...props}
    />
  )
);
Label.displayName = 'Label';

/** Label row with an optional right-aligned hint (e.g. "optional", character counts). */
export function FieldLabel({
  htmlFor,
  children,
  hint,
}: {
  htmlFor?: string;
  children: React.ReactNode;
  hint?: string;
}) {
  return (
    <div className="flex items-baseline justify-between gap-2 mb-1.5">
      <Label htmlFor={htmlFor}>{children}</Label>
      {hint && <span className="text-xs text-[var(--ink-muted)] shrink-0">{hint}</span>}
    </div>
  );
}
