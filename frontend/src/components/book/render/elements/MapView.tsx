import { useLayoutEffect, useMemo, useRef } from 'react';
import { cn } from '@/lib/utils';
import type { MapElement } from '../../domain/chapterDocument';
import { tripForDay } from '../../domain/dayScope';
import { drawJournalMapPlate } from '../mapPlate';
import { useCountriesDataset } from '../useCountriesDataset';
import { useIsDark } from '../useIsDark';
import { TapeStrip } from './TapeStrip';
import type { ElementViewProps } from './viewTypes';
import { ELEMENT_DEFAULTS } from '../../config/elementStyles';

export function MapView({ element, trip }: ElementViewProps<MapElement>) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dataset = useCountriesDataset();
  const isDark = useIsDark();
  const scoped = useMemo(() => tripForDay(trip, element.dayId), [trip, element.dayId]);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !dataset) return;
    let drawn = '';
    const draw = () => {
      const size = `${canvas.clientWidth}x${canvas.clientHeight}`;
      if (size === drawn) return;
      drawn = size;
      drawJournalMapPlate(canvas, { dataset, trip: scoped, isDark });
    };
    draw();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(draw) : null;
    observer?.observe(canvas);
    return () => observer?.disconnect();
  }, [dataset, isDark, scoped]);

  const style = element.style ?? ELEMENT_DEFAULTS.map.style;
  const taped = style === 'taped';
  const framed = style === 'framed';

  return (
    <div className="relative h-full w-full" data-map-style={style} data-map-day={element.dayId ?? undefined}>
      <div
        className={cn(
          'h-full w-full overflow-hidden bg-[var(--book-plate-land)]',
          taped &&
            'rounded-[calc(0.9*var(--ju))] border border-[var(--book-rule)] bg-[var(--book-print)] p-[calc(1.2*var(--ju))] shadow-[var(--book-shadow-photo)]',
          framed &&
            'rounded-[2px] border-2 border-[var(--book-brass)]/75 bg-[var(--book-print)] p-[calc(1.8*var(--ju))] shadow-[var(--book-shadow-photo)] ring-1 ring-inset ring-[var(--book-rule-strong)]',
          style === 'clean' && 'rounded-[calc(0.9*var(--ju))] border border-[var(--book-rule)]'
        )}
      >
        <canvas ref={canvasRef} className="block h-full w-full rounded-[calc(0.4*var(--ju))]" />
      </div>
      {taped && (
        <>
          <TapeStrip className="left-[12%] h-[8%] w-[19%] -rotate-6" />
          <TapeStrip className="right-[12%] h-[8%] w-[19%] rotate-5" />
        </>
      )}
    </div>
  );
}
