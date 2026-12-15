import React from 'react';
import * as RadixDialog from '@radix-ui/react-dialog';
import { cn } from '@/lib/utils';
import {
  DialogCloseButton,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from './dialog';

export const DrawerRoot = DialogRoot;

export const DrawerContent = React.forwardRef<
  React.ComponentRef<typeof RadixDialog.Content>,
  React.ComponentPropsWithoutRef<typeof RadixDialog.Content>
>(({ className, children, ...props }, ref) => (
  <DialogPortal>
    <DialogOverlay className="bg-black/35" />
    <RadixDialog.Content
      ref={ref}
      className={cn(
        'fixed inset-y-0 right-0 z-50 w-full sm:max-w-[480px] h-[100dvh] bg-[var(--surface-elevated)] shadow-[var(--elevation-drawer)] atlas-drawer-anim flex flex-col overscroll-contain',
        className
      )}
      {...props}
    >
      {children}
    </RadixDialog.Content>
  </DialogPortal>
));
DrawerContent.displayName = 'DrawerContent';

export function DrawerHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'flex items-start justify-between gap-3 px-4 sm:px-6 pt-[calc(0.875rem+var(--safe-top))] pb-3.5 border-b border-[var(--border-subtle)] shrink-0',
        className
      )}
      {...props}
    />
  );
}

export function DrawerBody({
  className,
  hasFooter = false,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & { hasFooter?: boolean }) {
  return (
    <div
      className={cn(
        'flex-1 min-h-0 overflow-y-auto atlas-scroll p-4 sm:p-6',
        !hasFooter && 'pb-[calc(1.25rem+var(--safe-bottom))]',
        className
      )}
      {...props}
    />
  );
}

export function DrawerFooter({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'px-4 sm:px-6 py-3 pb-[calc(0.75rem+var(--safe-bottom))] sm:pb-3 border-t border-[var(--border-subtle)] bg-[var(--surface-elevated)] flex items-center justify-between gap-2 shrink-0',
        className
      )}
      {...props}
    />
  );
}

export interface DrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  subtitle?: string;
  headerActions?: React.ReactNode;
  footer?: React.ReactNode;
  widthClass?: string;
  onCloseAutoFocus?: (event: Event) => void;
  children: React.ReactNode;
}

export function Drawer({
  open,
  onOpenChange,
  title,
  subtitle,
  headerActions,
  footer,
  widthClass = 'sm:max-w-[480px]',
  onCloseAutoFocus,
  children,
}: DrawerProps) {
  return (
    <DrawerRoot open={open} onOpenChange={onOpenChange}>
      <DrawerContent
        className={widthClass}
        onCloseAutoFocus={onCloseAutoFocus}
        {...(!subtitle ? { 'aria-describedby': undefined } : {})}
      >
        <DrawerHeader>
          <div className="min-w-0">
            <DialogTitle>{title}</DialogTitle>
            {subtitle && <DialogDescription className="truncate">{subtitle}</DialogDescription>}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {headerActions}
            <DialogCloseButton />
          </div>
        </DrawerHeader>
        <DrawerBody hasFooter={Boolean(footer)}>{children}</DrawerBody>
        {footer && <DrawerFooter>{footer}</DrawerFooter>}
      </DrawerContent>
    </DrawerRoot>
  );
}
