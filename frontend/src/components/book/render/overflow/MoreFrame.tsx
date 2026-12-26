import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type Ref } from 'react';
import { cn } from '@/lib/utils';
import { pageType } from '../../config/pageType';
import { scrollByKey } from '../scrollKeys';
import { leftBelow, type Fit } from './fit';
import { ReadTriggerInside, type ScrolledReadAll } from './ReadTrigger';

const MORE_SIZE = pageType(1.75);
const AT_REST = { left: 0, scrolled: false, end: false };

export interface MoreLine {
  label(count: number): string;
  style?: CSSProperties;
}

interface MoreFrameProps {
  fit: Fit | null;
  scrolls: boolean;
  more: MoreLine;
  moreRef?: Ref<HTMLDivElement>;
  readAll?: ScrolledReadAll;
  children: ReactNode;
}

/** Shows whole rows and counts the rest below them. A scrolling one looks the same at rest and counts down on the way. */
export function MoreFrame({ fit, scrolls, more, moreRef, readAll, children }: MoreFrameProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(AT_REST);
  const live = fit !== null && scrolls;

  const sync = useCallback(() => {
    const el = scrollerRef.current;
    if (!el || !fit) return setAt(AT_REST);
    const top = el.scrollTop;
    const end = live && top > 0 && top >= el.scrollHeight - el.clientHeight - 1;
    const next = { left: end ? 0 : leftBelow(fit, top), scrolled: live && top > 0, end };
    setAt((now) => (now.left === next.left && now.scrolled === next.scrolled && now.end === next.end ? now : next));
  }, [fit, live]);
  useLayoutEffect(sync, [sync]);
  useLayoutEffect(() => {
    const el = scrollerRef.current;
    if (live || !el) return;
    if (el.scrollTop > 0) el.scrollTop = 0;
  }, [live]);

  // The leaving line keeps its last number while it fades.
  const lastLeft = useRef(0);
  if (at.left > 0) lastLeft.current = at.left;
  const counts = fit !== null && fit.zone > 0;

  return (
    <div className="relative w-full" style={fit ? { height: fit.clip + fit.zone } : undefined}>
      <div
        ref={scrollerRef}
        data-fit-scroll={live ? 'live' : 'still'}
        data-scrolled={at.scrolled || undefined}
        data-end={at.end || undefined}
        className={cn(fit && 'overflow-hidden', live && 'book-fit-live pointer-events-auto h-full overflow-y-auto')}
        style={live ? ({ '--fit-more': `${fit.zone}px` } as CSSProperties) : fit ? { height: fit.clip } : undefined}
        onScroll={sync}
        onKeyDown={live ? (event) => event.key !== ' ' && scrollByKey(event, event.currentTarget, fit.bottoms[0]) : undefined}
      >
        <div className="relative">
          {children}
          {live && readAll && <ReadTriggerInside {...readAll} />}
        </div>
      </div>
      <div
        ref={moreRef}
        data-fit-more=""
        aria-hidden={!counts || at.left === 0 || undefined}
        className={cn(
          'pointer-events-none absolute inset-x-0 bottom-0 truncate italic text-[var(--book-ink-3)] transition-opacity duration-150 motion-reduce:transition-none',
          !counts ? 'invisible' : at.left === 0 && 'opacity-0'
        )}
        style={{ fontSize: MORE_SIZE, ...more.style }}
      >
        {counts ? more.label(at.left || lastLeft.current) : '\u00a0'}
      </div>
    </div>
  );
}
