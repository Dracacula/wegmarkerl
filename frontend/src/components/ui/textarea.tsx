import React from 'react';
import { cn } from '@/lib/utils';
import { fieldStateVariants } from './input';

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  invalid?: boolean;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, invalid = false, ...props }, ref) => (
    <textarea
      ref={ref}
      aria-invalid={invalid || undefined}
      className={cn(
        'w-full min-w-0 min-h-[96px] p-3 text-base sm:text-sm coarse:text-base resize-y',
        fieldStateVariants({ invalid }),
        className
      )}
      {...props}
    />
  )
);
Textarea.displayName = 'Textarea';
