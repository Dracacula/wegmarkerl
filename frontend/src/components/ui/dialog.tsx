import React from 'react';
import * as RadixDialog from '@radix-ui/react-dialog';
import { cva } from 'class-variance-authority';
import { X } from 'lucide-react';
import { BackLayer } from '@/lib/backLayers';
import { cn } from '@/lib/utils';

export type DialogSize = 'sm' | 'md' | 'lg' | 'xl';

export const DialogRoot = RadixDialog.Root;
export const DialogTrigger = RadixDialog.Trigger;
export const DialogPortal = RadixDialog.Portal;
export const DialogClose = RadixDialog.Close;

export const DialogOverlay = React.forwardRef<
  React.ComponentRef<typeof RadixDialog.Overlay>,
  React.ComponentPropsWithoutRef<typeof RadixDialog.Overlay>
>(({ className, ...props }, ref) => (
  <RadixDialog.Overlay
    ref={ref}
    className={cn('fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] atlas-overlay-anim', className)}
    {...props}
  />
));
DialogOverlay.displayName = 'DialogOverlay';

const dialogSizeClasses: Record<DialogSize, string> = {
  sm: 'sm:max-w-[440px]',
  md: 'sm:max-w-[520px]',
  lg: 'sm:max-w-[640px]',
  xl: 'sm:max-w-[720px]',
};

export const dialogContentVariants = cva('atlas-drawer flex flex-col overflow-hidden', {
  variants: {
    // Bottom sheet below `sm`, centered dialog from `sm` up.
    sheetOnMobile: {
      true: 'fixed inset-x-0 bottom-0 sm:inset-auto sm:left-1/2 sm:top-1/2 z-50 w-full sm:w-[calc(100%-3rem)] max-h-[92dvh] sm:max-h-[90dvh] sm:-translate-x-1/2 sm:-translate-y-1/2 rounded-t-[var(--radius-drawer)] rounded-b-none sm:rounded-[var(--radius-drawer)] atlas-sheet-anim sm:atlas-dialog-anim',
      false:
        'fixed left-1/2 top-1/2 z-50 w-[calc(100%-1.5rem)] sm:w-[calc(100%-3rem)] max-h-[90dvh] -translate-x-1/2 -translate-y-1/2 atlas-dialog-anim',
    },
  },
  defaultVariants: {
    sheetOnMobile: true,
  },
});

export interface DialogContentProps
  extends React.ComponentPropsWithoutRef<typeof RadixDialog.Content> {
  size?: DialogSize;
  /** Replaces the `size` max-width class entirely (e.g. `sm:max-w-[960px]`). */
  widthClass?: string;
  sheetOnMobile?: boolean;
}

/** Portal + overlay + content panel. Compose with DialogHeader/DialogBody/DialogFooter. */
export const DialogContent = React.forwardRef<
  React.ComponentRef<typeof RadixDialog.Content>,
  DialogContentProps
>(({ className, size = 'md', widthClass, sheetOnMobile = true, children, ...props }, ref) => (
  <DialogPortal>
    <DialogOverlay />
    <RadixDialog.Content
      ref={ref}
      className={cn(
        dialogContentVariants({ sheetOnMobile }),
        widthClass ?? dialogSizeClasses[size],
        className
      )}
      {...props}
    >
      {children}
      <BackLayer />
    </RadixDialog.Content>
  </DialogPortal>
));
DialogContent.displayName = 'DialogContent';

export function DialogHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'flex items-center justify-between gap-3 px-4 sm:px-6 min-h-14 py-3 border-b border-[var(--border-subtle)] shrink-0',
        className
      )}
      {...props}
    />
  );
}

export const DialogTitle = React.forwardRef<
  React.ComponentRef<typeof RadixDialog.Title>,
  React.ComponentPropsWithoutRef<typeof RadixDialog.Title>
>(({ className, ...props }, ref) => (
  <RadixDialog.Title
    ref={ref}
    className={cn('text-lg font-semibold leading-snug text-[var(--ink-primary)] truncate', className)}
    {...props}
  />
));
DialogTitle.displayName = 'DialogTitle';

export const DialogDescription = React.forwardRef<
  React.ComponentRef<typeof RadixDialog.Description>,
  React.ComponentPropsWithoutRef<typeof RadixDialog.Description>
>(({ className, ...props }, ref) => (
  <RadixDialog.Description
    ref={ref}
    className={cn('text-xs text-[var(--ink-muted)] mt-0.5', className)}
    {...props}
  />
));
DialogDescription.displayName = 'DialogDescription';

/** Atlas close button (coarse-pointer 44px target). Shared by Dialog and Drawer headers. */
export const DialogCloseButton = React.forwardRef<
  React.ComponentRef<typeof RadixDialog.Close>,
  React.ComponentPropsWithoutRef<typeof RadixDialog.Close>
>(({ className, 'aria-label': ariaLabel = 'Close', ...props }, ref) => (
  <RadixDialog.Close
    ref={ref}
    aria-label={ariaLabel}
    className={cn(
      'h-11 w-11 sm:h-9 sm:w-9 coarse:h-11 coarse:w-11 -me-1.5 inline-flex items-center justify-center rounded-[var(--radius-control)] text-[var(--ink-muted)] atlas-interactive shrink-0 cursor-pointer',
      className
    )}
    {...props}
  >
    <X className="h-4 w-4" />
  </RadixDialog.Close>
));
DialogCloseButton.displayName = 'DialogCloseButton';

export function DialogBody({
  className,
  hasFooter = false,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & { hasFooter?: boolean }) {
  return (
    <div
      className={cn(
        'flex-1 min-h-0 p-4 sm:p-6 overflow-y-auto atlas-scroll',
        !hasFooter && 'pb-[calc(1.25rem+var(--safe-bottom))]',
        className
      )}
      {...props}
    />
  );
}

export function DialogFooter({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'px-4 sm:px-6 py-3 pb-[calc(0.75rem+var(--safe-bottom))] sm:pb-3 border-t border-[var(--border-subtle)] bg-[var(--surface-elevated)] flex items-center justify-end gap-2 shrink-0',
        className
      )}
      {...props}
    />
  );
}

export interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  footer?: React.ReactNode;
  size?: DialogSize;
  maxWidthClass?: string;
  sheetOnMobile?: boolean;
  children: React.ReactNode;
}

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  footer,
  size = 'md',
  maxWidthClass,
  sheetOnMobile = true,
  children,
}: DialogProps) {
  return (
    <DialogRoot open={open} onOpenChange={onOpenChange}>
      <DialogContent
        size={size}
        sheetOnMobile={sheetOnMobile}
        widthClass={maxWidthClass}
        {...(!description ? { 'aria-describedby': undefined } : {})}
      >
        <DialogHeader>
          <div className="min-w-0">
            <DialogTitle>{title}</DialogTitle>
            {description && <DialogDescription>{description}</DialogDescription>}
          </div>
          <DialogCloseButton />
        </DialogHeader>
        <DialogBody hasFooter={Boolean(footer)}>{children}</DialogBody>
        {footer && <DialogFooter>{footer}</DialogFooter>}
      </DialogContent>
    </DialogRoot>
  );
}
