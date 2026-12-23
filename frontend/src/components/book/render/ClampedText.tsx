import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { lineClamp } from './lineClamp';
import { observeSize } from './observeSize';

/** How much of the font size the letters fill: the rest of a line height is empty and may hang out of the box unseen. */
const GLYPH_EM = 1.3;

const onFonts = new Set<() => void>();
const fontsLoaded = () => onFonts.forEach((measure) => measure());

/** A clamped box keeps its height when a late font changes what fits, so size alone does not tell. */
function watchFonts(measure: () => void): () => void {
  if (onFonts.size === 0) document.fonts?.addEventListener('loadingdone', fontsLoaded);
  onFonts.add(measure);
  return () => {
    onFonts.delete(measure);
    if (onFonts.size === 0) document.fonts?.removeEventListener('loadingdone', fontsLoaded);
  };
}

interface ClampedTextProps {
  className?: string;
  textClassName?: string;
  onCut?(cut: boolean): void;
  children: ReactNode;
}

/** Shows whole lines only and ends a text that does not fit with "…". Layout sizes, so the page's scale plays no part. */
export function ClampedText({ className, textClassName, onCut, children }: ClampedTextProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState({ cut: false, lines: 0, room: 0 });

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
    const fitting = Math.floor((room + slack) / line);
    const cut = Math.round(text.scrollHeight / line) > fitting;
    const next = cut ? { cut, lines: fitting, room } : { cut, lines: 0, room: 0 };
    setFit((now) => (now.cut === next.cut && now.lines === next.lines && now.room === next.room ? now : next));
  }, []);

  useLayoutEffect(measure);
  useLayoutEffect(() => {
    const stops = [boxRef.current, textRef.current].map((node) => node && observeSize(node, measure));
    stops.push(watchFonts(measure));
    return () => stops.forEach((stop) => stop?.());
  }, [measure]);
  useLayoutEffect(() => onCut?.(fit.cut), [fit.cut, onCut]);

  const noRoom = fit.cut && fit.lines === 0;
  return (
    <div ref={boxRef} data-clamp-box="" className={cn('h-full w-full overflow-hidden', className)}>
      <div ref={textRef} data-clamp-text="" className={cn(textClassName, noRoom && 'sr-only')} style={fit.lines > 0 ? lineClamp(fit.lines) : undefined}>
        {children}
      </div>
      {noRoom && (
        <div aria-hidden="true" data-testid="book-text-no-room" className="h-full" style={{ lineHeight: `${fit.room}px` }}>
          …
        </div>
      )}
    </div>
  );
}
