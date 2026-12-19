import type { CSSProperties, HTMLAttributes, ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  FOCUS,
  BOOK_CHROME,
  BOOK_FRAME,
  BOOK_FRAME_STYLE,
  BOOK_SCALE_VAR,
  CORNER_CURL_PX,
  CORNER_CURL_STYLE,
  EDGE_STRIP_W,
  PAGE_FLAG,
  SLIPS,
  STRIP_GAP,
  TURN_BUTTON,
} from '../config/shell';
import { SAMPLES } from '../config/frontMatter';
import { OPT_IN } from '../config/sharing';
import { PAGE_H, PAGE_W } from '../config/stage';
import { computeBookScale, type BookMode } from '../domain/stageScale';
import { useBoxHeight } from './useBoxHeight';
import { useDeskViewport } from './useDeskViewport';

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
  /** A running page turn or fade lies over the leaf whose side it belongs to. */
  leftOverlay?: ReactNode;
  rightOverlay?: ReactNode;
  /** The cover board is swinging: the left half is empty desk, with no leaf, no case half and no stack. */
  leftVoid?: boolean;
  /** Pointer handlers that turn the page by dragging empty paper. */
  gesture?: HTMLAttributes<HTMLElement>;
  /** A drag is turning the page: it must not select text. */
  turning?: boolean;
  /** Sits under the book and takes its room from it: the design tray. */
  tray?: ReactNode;
  header?: ReactNode;
  /** A question for the reader on the desk under the header: the book gives its height up while it shows. */
  banner?: ReactNode;
  strip?: ReactNode;
  bottomBar?: ReactNode;
  leftFlag?: ReactNode;
  rightFlag?: ReactNode;
  leftSlip?: ReactNode;
  rightSlip?: ReactNode;
  /** The cover's material samples: beside the closed book where the desk is wide, else in a footer that takes its room from the book. */
  samples?: (placement: 'beside' | 'footer') => ReactNode;
}

function stackShadow(side: 'left' | 'right', steps: number): string {
  const sign = side === 'left' ? -1 : 1;
  return Array.from({ length: steps }, (_, i) => {
    const k = i + 1;
    const colour = k % 2 === 1 ? 'var(--book-paper-edge)' : 'var(--book-deck)';
    return `${sign * k}px ${Math.floor(k / 2)}px 0 ${colour}`;
  }).join(', ');
}

function FlagSlot({ side, children }: { side: 'left' | 'right'; children: ReactNode }) {
  return (
    <div
      className="absolute z-[2]"
      style={{
        bottom: `calc(100% - ${PAGE_FLAG.overlap}px)`,
        [side]: PAGE_FLAG.inset,
        maxWidth: `calc(${PAGE_W - 2 * PAGE_FLAG.inset}px * var(${BOOK_SCALE_VAR}, 1))`,
        transformOrigin: `${side} bottom`,
        transform: `scale(calc(1 / var(${BOOK_SCALE_VAR}, 1)))`,
      }}
    >
      {children}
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

function TurnButton({ side, label, onClick }: { side: 'prev' | 'next'; label: string; onClick(): void }) {
  const place = TURN_BUTTON[side];
  return (
    <div
      className="pointer-events-none absolute z-[6] focus-within:pointer-events-auto group-hover/leaf:pointer-events-auto coarse:pointer-events-none!"
      style={{ ...place, transformOrigin: `${side === 'prev' ? 'left' : 'right'} bottom`, transform: `scale(calc(1 / var(${BOOK_SCALE_VAR}, 1)))` }}
    >
      <button
        type="button"
        data-testid={`book-turn-${side}`}
        data-turn-through="true"
        aria-label={label}
        title={label}
        onClick={onClick}
        className={`grid place-items-center rounded-full border-0 bg-[var(--book-pop)] p-0 text-[var(--book-ink)] opacity-0 shadow-[0_0_0_1px_var(--book-desk-line),0_2px_6px_rgb(40_30_10/.25)] transition-opacity focus-visible:opacity-100 group-hover/leaf:opacity-100 motion-reduce:transition-none ${FOCUS}`}
        style={{ width: TURN_BUTTON.size, height: TURN_BUTTON.size }}
      >
        {side === 'prev' ? <ChevronLeft aria-hidden="true" width={20} height={20} /> : <ChevronRight aria-hidden="true" width={20} height={20} />}
      </button>
    </div>
  );
}

function Edge({ side, label, onClick }: { side: 'prev' | 'next'; label: string; onClick(): void }) {
  return (
    <button
      type="button"
      tabIndex={-1}
      data-testid={`book-edge-${side}`}
      aria-label={label}
      onClick={onClick}
      className={`absolute top-0 z-[5] h-full cursor-pointer border-0 bg-transparent p-0 ${FOCUS}`}
      style={{ width: EDGE_STRIP_W, ...(side === 'prev' ? { left: 0 } : { right: 0 }) }}
    />
  );
}

function CornerCurl() {
  const box: CSSProperties = { position: 'absolute', inset: 0 };
  return (
    <span aria-hidden="true" className="pointer-events-none absolute bottom-0 right-0 z-[3]" style={{ width: CORNER_CURL_PX, height: CORNER_CURL_PX }}>
      <span style={{ ...box, clipPath: 'polygon(100% 0, 100% 100%, 0 100%)', background: CORNER_CURL_STYLE.under }} />
      <span style={{ ...box, filter: CORNER_CURL_STYLE.shadow }}>
        <span style={{ ...box, clipPath: 'polygon(0 0, 100% 0, 0 100%)', background: CORNER_CURL_STYLE.fold }} />
      </span>
    </span>
  );
}

export function BookShell(props: BookShellProps) {
  const { mode, left, right, stack, pageLabel, canPrev, canNext, onPrev, onNext, closed, fixtures, leftOverlay, rightOverlay, gesture, turning, leftVoid, tray, header, banner, strip, bottomBar, leftFlag, rightFlag, leftSlip, rightSlip, samples } = props;
  const { t, i18n } = useTranslation();
  const { ref, viewport } = useDeskViewport();
  const headerBox = useBoxHeight(header != null);
  const bannerBox = useBoxHeight(banner != null);
  const trayBox = useBoxHeight(tray != null);
  const stripBox = useBoxHeight(strip != null);
  const barBox = useBoxHeight(bottomBar != null);
  const beside = samples !== undefined && mode === 'spread' && viewport.w >= SAMPLES.besideMinWidth;
  const footer = samples !== undefined && !beside ? samples('footer') : null;
  const footerBox = useBoxHeight(footer != null);
  const chrome = BOOK_CHROME[mode];
  const bandSpace = (leftFlag != null || rightFlag != null ? PAGE_FLAG.designTopSpace : 0) + (mode === 'single' && rightSlip != null ? SLIPS.singleSpace : 0);
  const design = leftFlag != null || rightFlag != null;
  const pad = BOOK_FRAME[mode];
  const scale = computeBookScale(viewport, mode, {
    ...chrome,
    frameH: pad.top + pad.bottom,
    top: chrome.top + bandSpace + headerBox.height + bannerBox.height,
    bottom: chrome.bottom + trayBox.height + stripBox.height + barBox.height + footerBox.height,
  });

  const leaves = (left || leftVoid ? 1 : 0) + (right ? 1 : 0);
  const frameW = leaves * PAGE_W + pad.left + pad.right;
  const frameH = PAGE_H + pad.top + pad.bottom;
  const prevLabel = t(mode === 'spread' ? 'book.nav.prevPages' : 'book.nav.prevPage');
  const nextLabel = t(mode === 'spread' ? 'book.nav.nextPages' : 'book.nav.nextPage');

  return (
    <section
      ref={ref}
      data-testid="book"
      lang={i18n.language}
      data-book-mode={mode}
      data-turning={turning ? 'true' : undefined}
      tabIndex={-1}
      className="relative outline-none flex min-h-0 flex-1 flex-col overflow-clip hyphens-auto [&_input]:hyphens-manual [&_textarea]:hyphens-manual [&_[contenteditable]]:hyphens-manual text-[var(--book-desk-ink)] data-[turning=true]:select-none data-[carrying=true]:select-none"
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
        <div className="relative shrink-0" style={{ width: frameW * scale, height: frameH * scale, marginTop: bandSpace }}>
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
                padding: `${pad.top}px ${pad.right}px ${pad.bottom}px ${pad.left}px`,
                borderRadius: BOOK_FRAME.radius,
              }}
            >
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
                  borderRadius: leftVoid ? BOOK_FRAME.halfRadius : BOOK_FRAME.radius,
                  background: BOOK_FRAME_STYLE.background,
                  boxShadow: BOOK_FRAME_STYLE.shadow,
                }}
              />
              {leftVoid && <div data-testid="book-left-void" aria-hidden="true" style={{ width: PAGE_W, flex: 'none' }} />}
              {left && (
                <div data-testid="book-leaf-left" className="group/leaf relative" style={{ borderRadius: '3px 0 0 3px', boxShadow: stackShadow('left', stack.left) }}>
                  {leftFlag && <FlagSlot side="left">{leftFlag}</FlagSlot>}
                  {leftSlip && <SlipSlot side="left" design={design} spread={mode === 'spread'}>{leftSlip}</SlipSlot>}
                  {left}
                  <span aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ borderRadius: 'inherit', background: BOOK_FRAME_STYLE.leftShade }} />
                  {canPrev && <Edge side="prev" label={prevLabel} onClick={onPrev} />}
                  {canPrev && <TurnButton side="prev" label={prevLabel} onClick={onPrev} />}
                  {leftOverlay}
                </div>
              )}
              {right && (
                <div data-testid="book-leaf-right" className="group/leaf relative" style={{ borderRadius: '0 3px 3px 0', boxShadow: stackShadow('right', stack.right) }}>
                  {rightFlag && <FlagSlot side="right">{rightFlag}</FlagSlot>}
                  {rightSlip && <SlipSlot side="right" design={design} spread={mode === 'spread'}>{rightSlip}</SlipSlot>}
                  {right}
                  {!closed && (
                    <span aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ borderRadius: 'inherit', background: BOOK_FRAME_STYLE.rightShade }} />
                  )}
                  {canNext && <CornerCurl />}
                  {!left && !leftVoid && canPrev && <Edge side="prev" label={prevLabel} onClick={onPrev} />}
                  {!left && !leftVoid && canPrev && <TurnButton side="prev" label={prevLabel} onClick={onPrev} />}
                  {canNext && <Edge side="next" label={nextLabel} onClick={onNext} />}
                  {canNext && <TurnButton side="next" label={nextLabel} onClick={onNext} />}
                  {rightOverlay}
                </div>
              )}
              {fixtures}
            </div>
          </div>
        </div>

        {strip && (
          <div ref={stripBox.ref} className="w-full shrink-0" style={{ marginTop: STRIP_GAP }}>
            {strip}
          </div>
        )}
      </div>

      {beside && (
        <div className="pointer-events-none absolute left-0 right-0 z-[4]" style={{ top: 0, bottom: trayBox.height + footerBox.height }}>
          <div className="pointer-events-auto absolute top-1/2" style={{ left: `calc(50% + ${(frameW * scale) / 2 + SAMPLES.gapFromBook}px)`, transform: 'translateY(-50%)' }}>
            {samples?.('beside')}
          </div>
        </div>
      )}
      {footer && (
        <div ref={footerBox.ref} className="relative z-[5] shrink-0">
          {footer}
        </div>
      )}
      {bottomBar && (
        <div ref={barBox.ref} className="relative z-[5] shrink-0">
          {bottomBar}
        </div>
      )}
      {tray && (
        <div ref={trayBox.ref} className="relative z-[5] shrink-0">
          {tray}
        </div>
      )}
    </section>
  );
}
