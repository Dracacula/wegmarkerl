import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { observeSize } from '@/lib/observeSize';
import { lineClamp } from './lineClamp';
import { fitLines, sameFit, type Fit } from './overflow/fit';
import { MoreFrame, type MoreLine } from './overflow/MoreFrame';
import type { ScrolledReadAll } from './overflow/ReadTrigger';
import { isBlankLine } from './overflow/isBlankLine';
import { useFontEpoch } from './useFontEpoch';

/** How much of the font size the letters fill: the rest of a line height is empty and may hang out of the box unseen. */
const GLYPH_EM = 1.3;

export interface TextOverflow {
  more: MoreLine;
  scrolls: boolean;
  readAll?: ScrolledReadAll;
}

interface ClampedTextProps {
  className?: string;
  textClassName?: string;
  textStyle?: CSSProperties;
  onCut?(cut: boolean, hasRoom: boolean): void;
  /** Counts the lines that are left, and lets them scroll when asked to. Without it the text just ends with "…". */
  overflow?: TextOverflow;
  children: ReactNode;
}

/** Shows whole lines only and ends a text that does not fit with "…". Layout sizes, so the page's scale plays no part. */
export function ClampedText({ className, textClassName, textStyle, onCut, overflow, children }: ClampedTextProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<{ fit: Fit | null; line: number; room: number }>({ fit: null, line: 0, room: 0 });
  const counts = overflow !== undefined;

  const measure = useCallback(() => {
    const box = boxRef.current;
    const text = textRef.current;
    if (!box || !text || box.clientWidth === 0) return;
    const style = getComputedStyle(text);
    const line = parseFloat(style.lineHeight);
    if (!(line > 0)) return;
    const glyphs = parseFloat(style.fontSize) * GLYPH_EM;
    const slack = glyphs > 0 ? Math.max(1, (line - glyphs) / 2) : 1;
    const room = box.clientHeight;
    const fit = fitLines({
      total: Math.round(text.scrollHeight / line),
      fitting: Math.floor((room + slack) / line),
      line,
      more: counts,
      isBlank: (nth) => isBlankLine(text, nth, line),
    });
    const next = fit ? { fit, line, room } : { fit, line: 0, room: 0 };
    setState((now) => (sameFit(now.fit, next.fit) && now.line === next.line && now.room === next.room ? now : next));
    onCut?.(fit !== null, fit === null || fit.shown > 0);
  }, [counts, onCut]);

  // A clamped box keeps its height when a late font changes what fits, so size alone does not tell.
  useFontEpoch();
  useLayoutEffect(measure);
  useLayoutEffect(() => {
    const stops = [boxRef.current, textRef.current].map((node) => node && observeSize(node, measure));
    return () => stops.forEach((stop) => stop?.());
  }, [measure]);
  const { fit, line, room } = state;
  const cut = fit !== null;

  const noRoom = cut && fit.shown === 0;
  const live = cut && !noRoom && overflow?.scrolls === true;
  const text = (
    <div
      ref={textRef}
      data-clamp-text=""
      className={cn(textClassName, noRoom && 'sr-only')}
      style={cut && !noRoom && !live ? { ...textStyle, ...lineClamp(fit.shown) } : textStyle}
    >
      {children}
    </div>
  );
  return (
    <div ref={boxRef} data-clamp-box="" className={cn('h-full w-full overflow-hidden', className)}>
      {overflow ? (
        <MoreFrame
          fit={noRoom ? null : fit}
          scrolls={overflow.scrolls}
          readAll={overflow.readAll}
          more={{ ...overflow.more, style: { ...overflow.more.style, ...(line > 0 ? { height: line, lineHeight: `${line}px` } : {}) } }}
        >
          {text}
        </MoreFrame>
      ) : (
        text
      )}
      {noRoom && (
        <div aria-hidden="true" data-testid="book-text-no-room" className="h-full" style={{ lineHeight: `${room}px` }}>
          …
        </div>
      )}
    </div>
  );
}
