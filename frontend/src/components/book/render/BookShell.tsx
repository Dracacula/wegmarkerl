import type { CSSProperties, HTMLAttributes, ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  FOCUS,
  BOOK_CHROME,
  BOOK_FRAME,
  BOOK_FRAME_STYLE,
  BOOK_BANNER,
  BOOK_SCALE_VAR,
  CORNER_CURL_PX,
  CORNER_CURL_STYLE,
  DESK_BAR_H,
  EDGE_STRIP_W,
  PAGE_FLAG,
  PAGER_GAP,
} from '../config/shell';
import { SAMPLES } from '../config/frontMatter';
import { PAGE_H, PAGE_W } from '../config/stage';
import { TRAY } from '../config/tray';
import { computeBookScale, type BookMode } from '../domain/stageScale';
import { useBoxHeight } from './useBoxHeight';
import { useDeskViewport } from './useDeskViewport';

interface BookShellProps {
  mode: BookMode;
  left: ReactNode;
  right: ReactNode;
  stack: { left: number; right: number };
  title: string;
  subtitle?: string;
  pageLabel: string;
  canPrev: boolean;
  canNext: boolean;
  onPrev(): void;
  onNext(): void;
  /** The cover board is not paper: no gutter shading over it. */
  closed: boolean;
  /** After the page label and arrows: the desktop "Go to today" link. */
  pagerEnd?: ReactNode;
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
  /** Centre of the desk bar: the read and design switch. */
  barCenter?: ReactNode;
  /** Right end of the desk bar: undo, redo and done while designing. */
  barEnd?: ReactNode;
  /** Sits under the book and takes its room from it: the design tray. */
  tray?: ReactNode;
  /** Lies on the desk beside the book, on the left: the quick-add notepad. */
  deskLeft?: ReactNode;
  header?: ReactNode;
  strip?: ReactNode;
  bottomBar?: ReactNode;
  leftFlag?: ReactNode;
  rightFlag?: ReactNode;
  banner?: ReactNode;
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

function RoundButton({ label, disabled, onClick, children }: { label: string; disabled: boolean; onClick(): void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={`grid h-9 w-9 place-items-center rounded-full border-0 bg-[var(--book-pop)] text-[var(--book-desk-ink)] shadow-[0_0_0_1px_var(--book-desk-line),0_1px_2px_rgb(40_30_10/.12)] disabled:opacity-40 ${FOCUS}`}
    >
      {children}
    </button>
  );
}

export function BookShell(props: BookShellProps) {
  const { mode, left, right, stack, title, subtitle, pageLabel, canPrev, canNext, onPrev, onNext, closed, pagerEnd, fixtures, leftOverlay, rightOverlay, gesture, turning, leftVoid, barCenter, barEnd, tray, deskLeft, header, strip, bottomBar, leftFlag, rightFlag, banner, samples } = props;
  const { t, i18n } = useTranslation();
  const { ref, viewport } = useDeskViewport();
  const trayBox = useBoxHeight(tray != null);
  const stripBox = useBoxHeight(strip != null);
  const barBox = useBoxHeight(bottomBar != null);
  const beside = samples !== undefined && mode === 'spread' && viewport.w >= SAMPLES.besideMinWidth;
  const footer = samples !== undefined && !beside ? samples('footer') : null;
  const footerBox = useBoxHeight(footer != null);
  const bannerBox = useBoxHeight(banner != null);
  const chrome = BOOK_CHROME[mode];
  const flagSpace = leftFlag != null || rightFlag != null ? PAGE_FLAG.designTopSpace : 0;
  const scale = computeBookScale(viewport, mode, {
    ...chrome,
    top: chrome.top + flagSpace + (bannerBox.height > 0 ? bannerBox.height + BOOK_BANNER.marginBottom : 0),
    bottom: chrome.bottom + trayBox.height + stripBox.height + barBox.height + footerBox.height,
  });

  const pad = BOOK_FRAME[mode];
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
      className="relative flex min-h-0 flex-1 flex-col overflow-clip hyphens-auto [&_input]:hyphens-manual [&_textarea]:hyphens-manual [&_[contenteditable]]:hyphens-manual text-[var(--book-desk-ink)] data-[turning=true]:select-none data-[carrying=true]:select-none"
      style={{ background: 'var(--book-weave), var(--book-desk)', touchAction: 'pan-y' }}
      {...gesture}
    >
      {header ?? (
        <div className="grid shrink-0 grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 px-6 text-[var(--book-desk-muted)] sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]" style={{ height: DESK_BAR_H }}>
          <div className="flex min-w-0 items-baseline gap-2">
            <b className="min-w-0 truncate text-lg font-semibold text-[var(--book-desk-ink)]" style={{ fontFamily: 'var(--font-serif)' }}>
              {title}
            </b>
            {subtitle && <span className="min-w-0 truncate text-sm">{subtitle}</span>}
          </div>
          <div className="flex justify-center">{barCenter}</div>
          <div className="flex min-w-0 items-center justify-end gap-1">{barEnd}</div>
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col items-center justify-center" style={{ paddingBottom: PAGER_GAP }}>
        {banner && (
          <div ref={bannerBox.ref} className="flex shrink-0 flex-wrap items-center justify-center" style={{ gap: BOOK_BANNER.gap, marginBottom: BOOK_BANNER.marginBottom }}>
            {banner}
          </div>
        )}
        <div className="relative shrink-0" style={{ width: frameW * scale, height: frameH * scale, marginTop: flagSpace }}>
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
                <div data-testid="book-leaf-left" className="relative" style={{ borderRadius: '3px 0 0 3px', boxShadow: stackShadow('left', stack.left) }}>
                  {leftFlag && <FlagSlot side="left">{leftFlag}</FlagSlot>}
                  {left}
                  <span aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ borderRadius: 'inherit', background: BOOK_FRAME_STYLE.leftShade }} />
                  {canPrev && <Edge side="prev" label={prevLabel} onClick={onPrev} />}
                  {leftOverlay}
                </div>
              )}
              {right && (
                <div data-testid="book-leaf-right" className="relative" style={{ borderRadius: '0 3px 3px 0', boxShadow: stackShadow('right', stack.right) }}>
                  {rightFlag && <FlagSlot side="right">{rightFlag}</FlagSlot>}
                  {right}
                  {!closed && (
                    <span aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ borderRadius: 'inherit', background: BOOK_FRAME_STYLE.rightShade }} />
                  )}
                  {canNext && <CornerCurl />}
                  {!left && !leftVoid && canPrev && <Edge side="prev" label={prevLabel} onClick={onPrev} />}
                  {canNext && <Edge side="next" label={nextLabel} onClick={onNext} />}
                  {rightOverlay}
                </div>
              )}
              {fixtures}
            </div>
          </div>
        </div>

        <nav
          aria-label={t('book.nav.label')}
          className="flex shrink-0 items-center justify-center gap-3.5 text-[var(--book-desk-muted)]"
          style={{ marginTop: PAGER_GAP }}
        >
          <RoundButton label={prevLabel} disabled={!canPrev} onClick={onPrev}>
            <ChevronLeft aria-hidden="true" width={18} height={18} />
          </RoundButton>
          <b className="font-numeric text-sm font-semibold tabular-nums text-[var(--book-desk-ink)]" style={{ letterSpacing: '0.02em' }}>
            {pageLabel}
          </b>
          <RoundButton label={nextLabel} disabled={!canNext} onClick={onNext}>
            <ChevronRight aria-hidden="true" width={18} height={18} />
          </RoundButton>
          {pagerEnd}
        </nav>
        {strip && (
          <div ref={stripBox.ref} className="w-full shrink-0" style={{ marginTop: PAGER_GAP / 2 }}>
            {strip}
          </div>
        )}
      </div>

      {deskLeft && (
        <div className="pointer-events-none absolute left-0 right-0 z-[4]" style={{ top: DESK_BAR_H, bottom: trayBox.height }}>
          <div className="pointer-events-auto absolute" style={{ left: TRAY.pad.left, bottom: TRAY.pad.bottom }}>
            {deskLeft}
          </div>
        </div>
      )}
      {beside && (
        <div className="pointer-events-none absolute left-0 right-0 z-[4]" style={{ top: DESK_BAR_H, bottom: trayBox.height + footerBox.height }}>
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
