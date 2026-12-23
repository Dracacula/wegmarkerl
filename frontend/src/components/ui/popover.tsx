import React from 'react';
import * as RadixPopover from '@radix-ui/react-popover';
import { BackLayer } from '@/lib/backLayers';
import { cn } from '@/lib/utils';

export const PopoverRoot = RadixPopover.Root;
export const PopoverTrigger = RadixPopover.Trigger;
export const PopoverAnchor = RadixPopover.Anchor;

export const PopoverContent = React.forwardRef<
  React.ComponentRef<typeof RadixPopover.Content>,
  React.ComponentPropsWithoutRef<typeof RadixPopover.Content>
>(({ className, align = 'center', sideOffset = 6, collisionPadding = 12, children, ...props }, ref) => (
  <RadixPopover.Portal>
    <RadixPopover.Content
      ref={ref}
      align={align}
      sideOffset={sideOffset}
      collisionPadding={collisionPadding}
      className={cn(
        'z-50 max-w-[calc(100%-1.5rem)] max-h-[var(--radix-popover-content-available-height)] overflow-y-auto overscroll-contain atlas-scroll p-3.5 atlas-popover atlas-pop-anim',
        className
      )}
      {...props}
    >
      {children}
      <BackLayer />
    </RadixPopover.Content>
  </RadixPopover.Portal>
));
PopoverContent.displayName = 'PopoverContent';

export interface PopoverProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger: React.ReactNode;
  children: React.ReactNode;
  align?: 'start' | 'center' | 'end';
  side?: 'top' | 'right' | 'bottom' | 'left';
  padding?: 'default' | 'menu';
  className?: string;
}

export function Popover({
  open,
  onOpenChange,
  trigger,
  children,
  align = 'center',
  side = 'bottom',
  padding = 'default',
  className = 'w-72',
}: PopoverProps) {
  return (
    <PopoverRoot open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent
        align={align}
        side={side}
        className={cn(padding === 'menu' && 'p-1', className)}
      >
        {children}
      </PopoverContent>
    </PopoverRoot>
  );
}
