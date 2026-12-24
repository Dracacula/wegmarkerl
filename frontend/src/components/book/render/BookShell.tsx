import { useLayoutEffect, type CSSProperties, type HTMLAttributes, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { BOARD_RADIUS, BOOK_FRAME, BOOK_SCALE_VAR, LANDSCAPE_PHONE } from '../config/shell';
import type { BookMode } from '../domain/stageScale';
import { BookCase } from './BookCase';
import { BookLeaf } from './BookLeaf';
import { LeafSlips } from './LeafSlips';
import { TurnCurl } from './TurnCurl';
import { useOwnTouch } from './useOwnTouch';
import { useShellLayout } from './useShellLayout';

interface BookShellProps {
  mode: BookMode;
  left: ReactNode;
  right: ReactNode;
  stack: { left: number; right: number };
  pageLabel: string;
  canPrev: boolean;
  canNext: boolean;
  onPrev(): void;
  onNext(): void;
  closed: boolean;
  fixtures: ReactNode;
  markers?: ReactNode;
  leftOverlay?: ReactNode;
  rightOverlay?: ReactNode;
  leftVoid?: boolean;
  hasSelection?: boolean;
  gesture?: HTMLAttributes<HTMLElement>;
  designing?: boolean;
  turning?: boolean;
  tray?: ReactNode;
  landscapePhone?: boolean;
  footSpace?: number;
  header?: ReactNode;
  /** Told the scale the pages are drawn at, for content that is split by its size on the screen. */
  onScale?(scale: number): void;
  /** Between the header and the book, in screen pixels. */
  notice?: ReactNode;
  /** Lies over the book in screen pixels, outside its scale. */
  card?: ReactNode;
  leftFlag?: ReactNode;
  rightFlag?: ReactNode;
  leftSlip?: ReactNode;
  rightSlip?: ReactNode;
}

type BookOnFrameProps = Pick<
  BookShellProps,
  'mode' | 'left' | 'right' | 'stack' | 'canPrev' | 'canNext' | 'onPrev' | 'onNext' | 'closed' | 'fixtures' | 'markers' | 'leftOverlay' | 'rightOverlay' | 'leftFlag' | 'rightFlag' | 'leftSlip' | 'rightSlip'
> & { leftVoid: boolean; design: boolean; covered: boolean };

function BookOnFrame({ mode, left, right, stack, canPrev, canNext, onPrev, onNext, closed, fixtures, markers, leftOverlay, rightOverlay, leftFlag, rightFlag, leftSlip, rightSlip, leftVoid, design, covered }: BookOnFrameProps) {
  const { t } = useTranslation();
  const spread = mode === 'spread';
  const prevCurl = canPrev && <TurnCurl side="prev" label={t(spread ? 'book.nav.prevPages' : 'book.nav.prevPage')} onClick={onPrev} covered={covered} />;
  const nextCurl = canNext && <TurnCurl side="next" label={t(spread ? 'book.nav.nextPages' : 'book.nav.nextPage')} onClick={onNext} covered={covered} />;
  const prevOnRight = !left && !leftVoid;

  return (
    <>
      <BookCase leftVoid={leftVoid} closed={closed} leftStack={stack.left} />
      {left && (
        <BookLeaf side="left" stack={stack.left} shaded slips={<LeafSlips side="left" flag={leftFlag} slip={leftSlip} design={design} spread={spread} />} curls={prevCurl} overlay={leftOverlay}>
          {left}
        </BookLeaf>
      )}
      {right && (
        <BookLeaf
          side="right"
          stack={stack.right}
          shaded={!closed}
          slips={<LeafSlips side="right" flag={rightFlag} slip={rightSlip} design={design} spread={spread} />}
          curls={
            <>
              {prevOnRight && prevCurl}
              {nextCurl}
            </>
          }
          overlay={rightOverlay}
        >
          {right}
        </BookLeaf>
      )}
      {markers}
      {fixtures}
    </>
  );
}

export function BookShell(props: BookShellProps) {
  const { mode, left, right, pageLabel, gesture, hasSelection = false, turning = false, designing, leftVoid = false, tray, landscapePhone = false, footSpace = 0, header, notice, card, leftFlag, rightFlag, rightSlip } = props;
  const { i18n } = useTranslation();
  const design = leftFlag != null || rightFlag != null;
  const sideTray = landscapePhone && tray != null;
  const layout = useShellLayout({
    mode,
    landscapePhone,
    design,
    leaves: (left || leftVoid ? 1 : 0) + (right ? 1 : 0),
    footSpace,
    hasHeader: header != null,
    hasTrayBelow: tray != null && !sideTray,
    hasSlipAbove: mode === 'single' && rightSlip != null,
  });
  const { scale, frameW, frameH, trayRoom } = layout;
  const { onScale } = props;
  useOwnTouch(layout.deskRef, tray != null, sideTray);
  useLayoutEffect(() => onScale?.(scale), [onScale, scale]);

  const shell = (
    <section
      ref={layout.deskRef}
      data-testid="book"
      data-book-root=""
      lang={i18n.language}
      data-book-mode={mode}
      data-turning={turning ? 'true' : undefined}
      data-design={designing ? 'true' : undefined}
      tabIndex={-1}
      className="relative outline-none flex min-h-0 min-w-0 flex-1 flex-col overflow-clip hyphens-auto [&_input]:hyphens-manual [&_textarea]:hyphens-manual [&_[contenteditable]]:hyphens-manual text-[var(--book-desk-ink)] data-[turning=true]:select-none data-[carrying=true]:select-none"
      style={{ background: 'var(--book-weave), var(--book-desk)', touchAction: tray != null ? 'none' : 'pan-y' }}
      {...gesture}
    >
      <p role="status" data-testid="book-position" className="sr-only">
        {pageLabel}
      </p>
      {header != null && (
        <div ref={layout.headerRef} className="shrink-0">
          {header}
        </div>
      )}

      <div className="relative flex min-h-0 flex-1 flex-col items-center justify-center">
        {notice}
        <div className="relative shrink-0" onPointerDownCapture={layout.onPress} style={{ width: frameW * scale, height: frameH * scale, marginTop: layout.bandSpace, marginBottom: footSpace }}>
          <div
            className="absolute left-1/2 top-0"
            style={{ width: frameW, height: frameH, transform: `translateX(-50%) scale(${scale})`, transformOrigin: 'top center', [BOOK_SCALE_VAR]: scale } as CSSProperties}
          >
            <div
              data-testid="book-frame"
              data-book-frame=""
              className="relative flex"
              style={{ width: frameW, height: frameH, padding: BOOK_FRAME.margin, borderRadius: BOARD_RADIUS.open }}
            >
              <BookOnFrame {...props} leftVoid={leftVoid} design={design} covered={hasSelection || turning} />
            </div>
          </div>
          {card}
        </div>
      </div>

      {tray && !sideTray && (
        <div className="relative z-[5] flex shrink-0 flex-col" style={{ height: trayRoom || undefined, justifyContent: layout.trayHeight < trayRoom ? 'flex-end' : 'flex-start' }}>
          <div ref={layout.trayRef} className="shrink-0">
            {tray}
          </div>
        </div>
      )}
    </section>
  );

  if (!sideTray) return shell;
  return (
    <div className="flex min-h-0 min-w-0 flex-1">
      {shell}
      <div data-testid="tray-dock" data-book-tray="" className="relative z-[5] shrink-0" style={{ width: LANDSCAPE_PHONE.trayW }}>
        {tray}
      </div>
    </div>
  );
}
