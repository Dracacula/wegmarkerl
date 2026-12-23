import React from 'react';
import * as RadixDropdownMenu from '@radix-ui/react-dropdown-menu';
import { cva } from 'class-variance-authority';
import { Link } from 'react-router-dom';
import { BackLayer } from '@/lib/backLayers';
import { cn } from '@/lib/utils';

export const DropdownMenu = RadixDropdownMenu.Root;
export const DropdownMenuTrigger = RadixDropdownMenu.Trigger;
export const DropdownMenuGroup = RadixDropdownMenu.Group;
export const DropdownMenuPortal = RadixDropdownMenu.Portal;

export const DropdownMenuContent = React.forwardRef<
  React.ComponentRef<typeof RadixDropdownMenu.Content>,
  React.ComponentPropsWithoutRef<typeof RadixDropdownMenu.Content>
>(({ className, align = 'end', sideOffset = 6, collisionPadding = 12, children, ...props }, ref) => (
  <RadixDropdownMenu.Portal>
    <RadixDropdownMenu.Content
      ref={ref}
      align={align}
      sideOffset={sideOffset}
      collisionPadding={collisionPadding}
      className={cn(
        'z-[60] min-w-[220px] max-w-[calc(100vw-1.5rem)] p-1 atlas-popover atlas-pop-anim',
        className
      )}
      {...props}
    >
      {children}
      <BackLayer />
    </RadixDropdownMenu.Content>
  </RadixDropdownMenu.Portal>
));
DropdownMenuContent.displayName = 'DropdownMenuContent';

export type MenuItemTone = 'default' | 'danger' | 'primary';

export const dropdownMenuItemVariants = cva(
  'w-full min-h-11 sm:min-h-9 coarse:min-h-11 px-2.5 flex items-center gap-2 rounded-[var(--radius-control)] text-sm sm:text-[13px] coarse:text-sm outline-none select-none cursor-pointer data-[highlighted]:bg-[var(--surface-hover)] data-[disabled]:opacity-50 data-[disabled]:cursor-not-allowed',
  {
    variants: {
      tone: {
        default: 'text-[var(--ink-primary)]',
        danger: 'text-[var(--danger-ink)]',
        primary: 'text-[var(--route-ink)] font-semibold',
      } satisfies Record<MenuItemTone, string>,
    },
    defaultVariants: {
      tone: 'default',
    },
  }
);

export interface DropdownMenuItemProps
  extends React.ComponentPropsWithoutRef<typeof RadixDropdownMenu.Item> {
  tone?: MenuItemTone;
}

export const DropdownMenuItem = React.forwardRef<
  React.ComponentRef<typeof RadixDropdownMenu.Item>,
  DropdownMenuItemProps
>(({ className, tone = 'default', ...props }, ref) => (
  <RadixDropdownMenu.Item
    ref={ref}
    className={cn(dropdownMenuItemVariants({ tone }), className)}
    {...props}
  />
));
DropdownMenuItem.displayName = 'DropdownMenuItem';

export const DropdownMenuSeparator = React.forwardRef<
  React.ComponentRef<typeof RadixDropdownMenu.Separator>,
  React.ComponentPropsWithoutRef<typeof RadixDropdownMenu.Separator>
>(({ className, ...props }, ref) => (
  <RadixDropdownMenu.Separator
    ref={ref}
    className={cn('my-1 h-px bg-[var(--border-subtle)]', className)}
    {...props}
  />
));
DropdownMenuSeparator.displayName = 'DropdownMenuSeparator';

export const DropdownMenuLabel = React.forwardRef<
  React.ComponentRef<typeof RadixDropdownMenu.Label>,
  React.ComponentPropsWithoutRef<typeof RadixDropdownMenu.Label>
>(({ className, ...props }, ref) => (
  <RadixDropdownMenu.Label
    ref={ref}
    className={cn('px-2.5 py-1.5 text-xs text-[var(--ink-muted)] truncate', className)}
    {...props}
  />
));
DropdownMenuLabel.displayName = 'DropdownMenuLabel';

export function Menu({
  open,
  onOpenChange,
  trigger,
  align = 'end',
  className,
  children,
}: {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger: React.ReactNode;
  align?: 'start' | 'center' | 'end';
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent align={align} className={className}>
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function MenuItem({
  onSelect,
  tone = 'default',
  disabled = false,
  className,
  children,
}: {
  onSelect?: () => void;
  tone?: MenuItemTone;
  disabled?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <DropdownMenuItem tone={tone} disabled={disabled} onSelect={onSelect} className={className}>
      {children}
    </DropdownMenuItem>
  );
}

export function MenuLink({
  to,
  href,
  download,
  onSelect,
  className,
  children,
}: {
  to?: string;
  href?: string;
  download?: boolean;
  onSelect?: () => void;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <DropdownMenuItem asChild onSelect={onSelect} className={className}>
      {to ? (
        <Link to={to}>{children}</Link>
      ) : (
        <a href={href} download={download}>
          {children}
        </a>
      )}
    </DropdownMenuItem>
  );
}

export function MenuSeparator() {
  return <DropdownMenuSeparator />;
}

export function MenuLabel({ children }: { children: React.ReactNode }) {
  return <DropdownMenuLabel>{children}</DropdownMenuLabel>;
}
