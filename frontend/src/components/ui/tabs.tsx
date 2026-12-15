import React from 'react';
import * as RadixTabs from '@radix-ui/react-tabs';
import { cn } from '@/lib/utils';

export const Tabs = RadixTabs.Root;

export const TabsList = React.forwardRef<
  React.ComponentRef<typeof RadixTabs.List>,
  React.ComponentPropsWithoutRef<typeof RadixTabs.List>
>(({ className, ...props }, ref) => (
  <RadixTabs.List
    ref={ref}
    className={cn(
      'inline-flex flex-wrap max-w-full items-center gap-1 p-1 rounded-[var(--radius-control)] bg-[var(--surface-inset)] border border-[var(--border-subtle)]',
      className
    )}
    {...props}
  />
));
TabsList.displayName = 'TabsList';

export const TabsTrigger = React.forwardRef<
  React.ComponentRef<typeof RadixTabs.Trigger>,
  React.ComponentPropsWithoutRef<typeof RadixTabs.Trigger>
>(({ className, ...props }, ref) => (
  <RadixTabs.Trigger
    ref={ref}
    className={cn(
      "relative inline-flex items-center justify-center gap-1.5 min-h-9 sm:min-h-8 coarse:min-h-9 px-2.5 rounded-[5px] text-xs sm:text-[13px] font-semibold text-[var(--ink-secondary)] transition-colors cursor-pointer select-none whitespace-nowrap coarse:after:content-[''] coarse:after:absolute coarse:after:-inset-y-1.5 coarse:after:inset-x-0 data-[state=active]:bg-[var(--segment-active)] data-[state=active]:text-[var(--ink-primary)] data-[state=active]:shadow-xs hover:text-[var(--ink-primary)]",
      className
    )}
    {...props}
  />
));
TabsTrigger.displayName = 'TabsTrigger';

export const TabsContent = RadixTabs.Content;
