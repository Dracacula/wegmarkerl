import type { ReactNode } from 'react';
import { DialogContent, DialogDescription, DialogRoot, DialogTitle, PopoverContent, PopoverRoot, PopoverTrigger } from '@/components/ui';
import { SHARE_SURFACE } from '../config/sharing';

const PAPER = { background: 'var(--book-pop)', color: 'var(--book-ink)', boxShadow: 'var(--book-shadow-pop)', fontFamily: 'var(--font-sans)' } as const;
const TITLE = 'm-0 whitespace-normal text-[21px] font-medium leading-[1.15] tracking-[-0.01em] text-[var(--book-ink)]';

interface HeadingProps {
  title: string;
  subtitle?: string;
  /** The title is the dialog's own name inside a sheet. */
  inSheet: boolean;
}

function Heading({ title, subtitle, inSheet }: HeadingProps) {
  return (
    <header className="mb-3.5">
      {inSheet ? (
        <DialogTitle className={TITLE} style={{ fontFamily: 'var(--font-serif)' }}>
          {title}
        </DialogTitle>
      ) : (
        <h2 className={TITLE} style={{ fontFamily: 'var(--font-serif)' }}>
          {title}
        </h2>
      )}
      {subtitle &&
        (inSheet ? (
          <DialogDescription className="mt-0.5 text-[13px] leading-snug text-[var(--book-ink-3)]">{subtitle}</DialogDescription>
        ) : (
          <p className="m-0 mt-0.5 text-[13px] leading-snug text-[var(--book-ink-3)]">{subtitle}</p>
        ))}
    </header>
  );
}

interface SurfaceProps {
  title: string;
  subtitle?: string;
  testId: string;
  children: ReactNode;
  /** Lets the surface's content take an Escape press for itself (an open question) instead of closing everything. */
  onEscapeKeyDown?(event: KeyboardEvent): void;
}

interface PopoverProps extends SurfaceProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  trigger: ReactNode;
  /** Distance from the trigger, so a popover opened in design mode starts below the page flags. */
  sideOffset: number;
}

/** Hangs from its own header button. Focus stays inside while it is open and returns to the button on close. */
export function ChapterPopover({ open, onOpenChange, trigger, sideOffset, title, subtitle, testId, onEscapeKeyDown, children }: PopoverProps) {
  return (
    <PopoverRoot open={open} onOpenChange={onOpenChange} modal>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={sideOffset}
        data-testid={testId}
        aria-label={title}
        onEscapeKeyDown={onEscapeKeyDown}
        className="max-h-[min(var(--radix-popover-content-available-height),640px)] max-w-[calc(100vw-24px)] rounded-2xl p-[18px]"
        style={{ ...PAPER, width: SHARE_SURFACE.popoverWidth }}
      >
        <Heading title={title} subtitle={subtitle} inSheet={false} />
        {children}
      </PopoverContent>
    </PopoverRoot>
  );
}

interface SheetProps extends SurfaceProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  className?: string;
  /** Where focus goes when the sheet closes, when the opener is not a Radix trigger. */
  onCloseAutoFocus?(event: Event): void;
}

/** The phone's form of the same card: a bottom sheet. */
export function ChapterSheet({ open, onOpenChange, title, subtitle, testId, onEscapeKeyDown, onCloseAutoFocus, className = '', children }: SheetProps) {
  return (
    <DialogRoot open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-testid={testId}
        onEscapeKeyDown={onEscapeKeyDown}
        onCloseAutoFocus={onCloseAutoFocus}
        {...(subtitle ? {} : { 'aria-describedby': undefined })}
        widthClass="sm:max-w-[420px]"
        className={`gap-0 overflow-y-auto overscroll-contain p-[18px] pb-[calc(18px+var(--safe-bottom))] ${className}`}
        style={PAPER}
      >
        <span aria-hidden="true" className="mx-auto mb-3 block h-1 w-10 shrink-0 rounded-full bg-[var(--book-rule-strong)]" />
        <Heading title={title} subtitle={subtitle} inSheet />
        {children}
      </DialogContent>
    </DialogRoot>
  );
}
