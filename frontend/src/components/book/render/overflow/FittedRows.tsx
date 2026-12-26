import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { observeSize } from '@/lib/observeSize';
import { useFontEpoch } from '../useFontEpoch';
import { fitRows, sameFit, type Fit } from './fit';
import { MoreFrame, type MoreLine } from './MoreFrame';
import type { ScrolledReadAll } from './ReadTrigger';

interface FittedRowsProps {
  total: number;
  scrolls: boolean;
  more: MoreLine;
  readAll?: ScrolledReadAll;
  onOverflow(overflows: boolean, hasRoom: boolean): void;
  /** Rows carry `data-fit-row` and share one parent. They are measured whenever this function changes, so keep it stable where it can be. */
  children(isHidden: (index: number) => boolean): ReactNode;
}

const px = (value: string): number => parseFloat(value) || 0;

/** Fills its box with as many whole rows as fit. Layout sizes, so the page's scale plays no part. */
export function FittedRows({ total, scrolls, more, readAll, onOverflow, children }: FittedRowsProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<Fit | null>(null);

  const measure = useCallback(() => {
    const box = boxRef.current;
    const line = moreRef.current;
    if (!box || !line || box.clientHeight === 0) return;
    const rows = [...box.querySelectorAll<HTMLElement>('[data-fit-row]')];
    const list = rows[0]?.parentElement;
    const style = list ? getComputedStyle(list) : undefined;
    const next = fitRows({
      bottoms: rows.map((row) => row.offsetTop + row.offsetHeight),
      total,
      gap: px(style?.rowGap ?? ''),
      pad: px(style?.paddingBottom ?? ''),
      more: line.offsetHeight,
      room: box.clientHeight,
    });
    setFit((now) => (sameFit(now, next) ? now : next));
    onOverflow(next !== null, next === null || next.shown > 0);
  }, [total, onOverflow]);

  // Late fonts change the height of a row and not of the box.
  const fonts = useFontEpoch();
  useLayoutEffect(measure, [measure, children, fonts]);
  useLayoutEffect(() => (boxRef.current ? observeSize(boxRef.current, measure) : undefined), [measure]);

  const live = fit !== null && fit.shown > 0 && scrolls;
  return (
    <div ref={boxRef} data-fit-box="" className="min-h-0 flex-1 overflow-hidden">
      <MoreFrame fit={fit} scrolls={live} more={more} moreRef={moreRef} readAll={readAll}>
        {children((index) => fit !== null && !live && index >= fit.shown)}
      </MoreFrame>
    </div>
  );
}
