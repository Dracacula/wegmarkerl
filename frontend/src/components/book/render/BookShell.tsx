import type { CSSProperties, HTMLAttributes, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BOOK_CHROME,
  BOARD_RADIUS,
  BOOK_FRAME,
  BOOK_FRAME_STYLE,
  BOOK_SCALE_VAR,
  LANDSCAPE_PHONE,
  PAGE_FLAG,
  SLIPS,
} from '../config/shell';
import { OPT_IN } from '../config/sharing';
import { PAGE_H, PAGE_W } from '../config/stage';
import { computeBookScale, type BookMode } from '../domain/stageScale';
import { TurnCurl } from './TurnCurl';
import { useBoxHeight } from './useBoxHeight';
import { useDeskViewport } from './useDeskViewport';
import { useTrayRoom } from './useTrayRoom';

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
  /** The cover board is not paper: no gutter shading over it. */
  closed: boolean;
  /** Fore-edge tabs and the ribbon sit on the book frame. */
  fixtures: ReactNode;
  /** Lies first in the frame, under the case and both leaves. */
  behindCase?: ReactNode;
  /** Ribbons, tabs and sticky notes: they lie over both leaves, under the page curls. */
  markers?: ReactNode;
  /** A running page turn or fade lies over the leaf whose side it belongs to. */
  leftOverlay?: ReactNode;
  rightOverlay?: ReactNode;
  /** The cover board is swinging: the left half is empty desk, with no leaf, no case half and no stack. */
  leftVoid?: boolean;
  /** An element or marker is selected: the page curls give its handles the press. */
  hasSelection?: boolean;
  /** Pointer handlers that turn the page by dragging a curl, or empty paper by finger. */
  gesture?: HTMLAttributes<HTMLElement>;
  /** The book is being designed: only the field being typed in selects text. */
  designing?: boolean;
  /** A drag is turning the page: it must not select text. */
  turning?: boolean;
  /** Sits under the book and takes its room from it: the design tray. On a landscape phone it docks to the right edge instead. */
  tray?: ReactNode;
  /** A phone held sideways: the spread is fitted to the height with almost no air around it. */
  landscapePhone?: boolean;
  /** Room under the page that a fixture hangs into (the phone ribbon's tail), so it stays on the desk. */
  footSpace?: number;
  header?: ReactNode;
  /** A question for the reader on the desk under the header: the book gives its height up while it shows. */
  banner?: ReactNode;
  leftFlag?: ReactNode;
  rightFlag?: ReactNode;
  leftSlip?: ReactNode;
  rightSlip?: ReactNode;
}

function stackShadow(side: 'left' | 'right', steps: number): string {
  const sign = side === 'left' ? -1 : 1;
  return Array.from({ length: steps }, (_, i) => {
    const k = i + 1;
    const colour = k % 2 === 1 ? 'var(--book-paper-edge)' : 'var(--book-deck)';
    return `${sign * k}px ${Math.floor(k / 2)}px 0 ${colour}`;
  }).join(', ');
}

/** A designed page's flag and slips share one row, so a shrinking book truncates the flag instead of stacking them. */
function FlagBand({ side, flag, slip }: { side: 'left' | 'right'; flag: ReactNode; slip?: ReactNode }) {
  const flagBox = (
    <div key="flag" className="min-w-0" style={{ [side === 'left' ? 'marginRight' : 'marginLeft']: 'auto' }}>
      {flag}
    </div>
  );
  const slipBox = slip && (
    <div key="slip" data-testid={`book-slip-${side}`} data-align={side === 'left' ? 'end' : 'start'} className="flex flex-none items-end gap-2" style={{ transformOrigin: `${side === 'left' ? 'right' : 'left'} bottom`, transform: `rotate(${SLIPS.tilt[side]}deg)` }}>
      {slip}
    </div>
  );
  return (
    <div
      data-testid={`book-band-${side}`}
      className="absolute z-[2] flex items-end"
      style={{
        bottom: `calc(100% - ${PAGE_FLAG.overlap}px)`,
        [side]: PAGE_FLAG.inset,
        width: `calc(${PAGE_W - 2 * PAGE_FLAG.inset}px * var(${BOOK_SCALE_VAR}, 1))`,
        columnGap: PAGE_FLAG.slipGap,
        transformOrigin: `${side} bottom`,
        transform: `scale(calc(1 / var(${BOOK_SCALE_VAR}, 1)))`,
      }}
    >
      {side === 'left' ? [flagBox, slipBox] : [slipBox, flagBox]}
    </div>
  );
}

function SlipSlot({ side, design, spread, children }: { side: 'left' | 'right'; design: boolean; spread: boolean; children: ReactNode }) {
  const align = design && spread && side === 'left' ? 'end' : 'start';
  const inset = design ? SLIPS.inset.design : spread ? SLIPS.inset.read[side] : SLIPS.inset.read.left;
  return (
    <div
      data-testid={`book-slip-${side}`}
      data-align={align}
      className="absolute z-[2] flex items-end gap-2"
      style={{
        bottom: `calc(100% - ${SLIPS.tuck}px)`,
        [align === 'end' ? 'right' : 'left']: inset,
        maxWidth: `calc(${PAGE_W - inset - PAGE_FLAG.inset}px * var(${BOOK_SCALE_VAR}, 1))`,
        transformOrigin: `${align === 'end' ? 'right' : 'left'} bottom`,
        transform: `scale(calc(1 / var(${BOOK_SCALE_VAR}, 1))) rotate(${SLIPS.tilt[side]}deg)`,
      }}
    >
      {children}
    </div>
  );
}

export function BookShell(props: BookShellProps) {
  const { mode, left, right, stack, pageLabel, canPrev, canNext, onPrev, onNext, closed, fixtures, markers, behindCase, leftOverlay, rightOverlay, gesture, hasSelection = false, turning, designing, leftVoid, tray, landscapePhone = false, footSpace = 0, header, banner, leftFlag, rightFlag, leftSlip, rightSlip } = props;
  const { t, i18n } = useTranslation();
  const { ref, viewport } = useDeskViewport();
  const headerBox = useBoxHeight(header != null);
  const bannerBox = useBoxHeight(banner != null);
  const sideTray = landscapePhone && tray != null;
  const trayBox = useBoxHeight(tray != null && !sideTray);
  const { room: trayRoom, onPress } = useTrayRoom(trayBox.height);
  const bandSpace = (leftFlag != null || rightFlag != null ? PAGE_FLAG.designTopSpace : 0) + (mode === 'single' && rightSlip != null ? SLIPS.singleSpace : 0);
  const design = leftFlag != null || rightFlag != null;
  const chrome = landscapePhone ? LANDSCAPE_PHONE.chrome[design ? 'design' : 'read'] : BOOK_CHROME[mode];
  const pad = BOOK_FRAME.margin;
  const scale = computeBookScale(viewport, mode, {
    ...chrome,
    frameH: 2 * pad,
    top: chrome.top + bandSpace + headerBox.height + bannerBox.height,
    bottom: chrome.bottom + footSpace + trayRoom,
  });

  const leaves = (left || leftVoid ? 1 : 0) + (right ? 1 : 0);
  const frameW = leaves * PAGE_W + 2 * pad;
  const frameH = PAGE_H + 2 * pad;
  const prevLabel = t(mode === 'spread' ? 'book.nav.prevPages' : 'book.nav.prevPage');
  const nextLabel = t(mode === 'spread' ? 'book.nav.nextPages' : 'book.nav.nextPage');
  const covered = hasSelection || turning === true;

  const shell = (
    <section
      ref={ref}
      data-testid="book"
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
        <div ref={headerBox.ref} className="shrink-0">
          {header}
        </div>
      )}

      {banner != null && (
        <div ref={bannerBox.ref} className="flex shrink-0 justify-center px-3" style={{ paddingTop: OPT_IN.gapBelowHeader }}>
          {banner}
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col items-center justify-center">
        <div className="relative shrink-0" onPointerDownCapture={onPress} style={{ width: frameW * scale, height: frameH * scale, marginTop: bandSpace, marginBottom: footSpace }}>
          <div
            className="absolute left-1/2 top-0"
            style={{ width: frameW, height: frameH, transform: `translateX(-50%) scale(${scale})`, transformOrigin: 'top center', [BOOK_SCALE_VAR]: scale } as CSSProperties}
          >
            <div
              data-testid="book-frame"
              className="relative flex"
              style={{
                width: frameW,
                height: frameH,
                padding: pad,
                borderRadius: BOARD_RADIUS.open,
              }}
            >
              {behindCase}
              {leftVoid && (
                <span
                  aria-hidden="true"
                  data-turn-edges=""
                  className="pointer-events-none absolute left-0"
                  style={{ top: 0, bottom: 0, width: PAGE_W + pad, borderRadius: `${BOARD_RADIUS.open} 0 0 ${BOARD_RADIUS.open}`, boxShadow: BOOK_FRAME_STYLE.drop, opacity: 0 }}
                />
              )}
              <span
                aria-hidden="true"
                data-testid="book-case"
                data-half={leftVoid ? 'right' : undefined}
                className="pointer-events-none absolute"
                style={{
                  top: 0,
                  bottom: 0,
                  right: 0,
                  left: leftVoid ? PAGE_W : 0,
                  borderRadius: leftVoid || closed ? BOARD_RADIUS.single : BOARD_RADIUS.open,
                  background: BOOK_FRAME_STYLE.background,
                  boxShadow: `${BOOK_FRAME_STYLE.edge}, ${BOOK_FRAME_STYLE.drop}`,
                }}
              />
              {leftVoid && (
                <div data-testid="book-left-void" data-turn-edges="" aria-hidden="true" style={{ width: PAGE_W, flex: 'none', borderRadius: '3px 0 0 3px', boxShadow: stackShadow('left', stack.left), opacity: 0 }} />
              )}
              {left && (
                <div data-testid="book-leaf-left" className="relative" style={{ borderRadius: '3px 0 0 3px', boxShadow: stackShadow('left', stack.left) }}>
                  {leftFlag ? (
                    <FlagBand side="left" flag={leftFlag} slip={leftSlip} />
                  ) : (
                    leftSlip && <SlipSlot side="left" design={design} spread={mode === 'spread'}>{leftSlip}</SlipSlot>
                  )}
                  {left}
                  <span aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ borderRadius: 'inherit', background: BOOK_FRAME_STYLE.leftShade }} />
                  {canPrev && <TurnCurl side="prev" label={prevLabel} onClick={onPrev} covered={covered} />}
                  {leftOverlay}
                </div>
              )}
              {right && (
                <div data-testid="book-leaf-right" className="relative" style={{ borderRadius: '0 3px 3px 0', boxShadow: stackShadow('right', stack.right) }}>
                  {rightFlag ? (
                    <FlagBand side="right" flag={rightFlag} slip={rightSlip} />
                  ) : (
                    rightSlip && <SlipSlot side="right" design={design} spread={mode === 'spread'}>{rightSlip}</SlipSlot>
                  )}
                  {right}
                  {!closed && (
                    <span aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ borderRadius: 'inherit', background: BOOK_FRAME_STYLE.rightShade }} />
                  )}
                  {!left && !leftVoid && canPrev && <TurnCurl side="prev" label={prevLabel} onClick={onPrev} covered={covered} />}
                  {canNext && <TurnCurl side="next" label={nextLabel} onClick={onNext} covered={covered} />}
                  {rightOverlay}
                </div>
              )}
              {markers}
              {fixtures}
            </div>
          </div>
        </div>
      </div>

      {tray && !sideTray && (
        <div className="relative z-[5] flex shrink-0 flex-col" style={{ height: trayRoom || undefined, justifyContent: trayBox.height < trayRoom ? 'flex-end' : 'flex-start' }}>
          <div ref={trayBox.ref} className="shrink-0">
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
      <div data-testid="tray-dock" className="relative z-[5] shrink-0" style={{ width: LANDSCAPE_PHONE.trayW }}>
        {tray}
      </div>
    </div>
  );
}
