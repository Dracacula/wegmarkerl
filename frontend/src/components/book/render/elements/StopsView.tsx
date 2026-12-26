import { memo, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { MapPin } from 'lucide-react';
import type { StopsElement } from '../../domain/chapterDocument';
import { stopsForScope } from '../../domain/dayScope';
import { PAGE_CHROME } from '../../config/pageChrome';
import { PAGE_H, PAGE_W } from '../../config/stage';
import { useBookActions } from '../BookActionsContext';
import { useIsUpcoming } from '../useIsUpcoming';
import type { ElementViewProps } from './viewTypes';
import { FittedRows } from '../overflow/FittedRows';
import { useReadingOverflow } from '../overflow/useReadingOverflow';
import { cn } from '@/lib/utils';
import type { JournalStopDto } from '@/lib/types';
import { pageType } from '../../config/pageType';
import { ELEMENT_DEFAULTS } from '../../config/elementStyles';

function StopMarker({ timeline, pencil, accent, number }: { timeline: boolean; pencil: boolean; accent: string; number: number }) {
  if (timeline) {
    return (
      <span
        className="relative z-[1] flex shrink-0 items-center justify-center rounded-full font-numeric font-bold"
        style={{
          width: 'calc(2.9 * var(--ju))',
          height: 'calc(2.9 * var(--ju))',
          fontSize: pageType(1.45),
          background: pencil ? 'var(--book-paper)' : 'var(--book-green)',
          color: pencil ? 'var(--book-ink-3)' : 'var(--book-on-green)',
          boxShadow: pencil ? `0 0 0 1.5px ${accent}` : undefined,
        }}
      >
        {number}
      </span>
    );
  }
  return (
    <span
      className="relative z-[1] flex shrink-0 items-center justify-center rounded-full"
      style={{
        width: 'calc(2.1 * var(--ju))',
        height: 'calc(2.1 * var(--ju))',
        background: 'var(--book-paper)',
        boxShadow: `0 0 0 ${pencil ? '1.5px' : `${PAGE_CHROME.stopRingSpreadPx}px`} ${accent}`,
      }}
    >
      <MapPin className="h-[60%] w-[60%]" style={{ color: accent }} />
    </span>
  );
}

function ConnectingLine({ timeline, pencil, accent }: { timeline: boolean; pencil: boolean; accent: string }) {
  return (
    <span
      aria-hidden="true"
      className="absolute"
      style={{
        top: 'calc(1.4 * var(--ju))',
        bottom: 'calc(1.4 * var(--ju))',
        left: `calc(${timeline ? '1.45' : '1.0'} * var(--ju) + ${PAGE_CHROME.stopRingSpreadPx}px)`,
        borderLeft: `1.5px ${pencil ? 'dotted' : timeline ? 'solid' : 'dotted'} ${accent}`,
        opacity: timeline && !pencil ? 0.55 : 1,
      }}
    />
  );
}

const accentOf = (pencil: boolean) => (pencil ? 'var(--book-pencil)' : 'var(--book-green)');

export interface StopsLook {
  /** Still to come, so it is drawn in pencil. */
  pencil: boolean;
  timeline: boolean;
  lines: boolean;
}

export function StopsHeading({ heading, count }: { heading: string; count: number }) {
  return (
    <div className="mb-[calc(1.0*var(--ju))] flex shrink-0 items-center justify-between border-b border-[var(--book-rule)] pb-[calc(0.6*var(--ju))]">
      <span
        className="truncate font-semibold uppercase tracking-[0.16em] text-[var(--book-ink-3)]"
        style={{ fontSize: pageType(1.65) }}
      >
        {heading}
      </span>
      <span className="font-numeric tabular-nums text-[var(--book-ink-3)]" style={{ fontSize: pageType(1.55) }}>
        {count}
      </span>
    </div>
  );
}

interface StopRowsProps {
  stops: readonly JournalStopDto[];
  look: StopsLook;
  isHidden?(index: number): boolean;
  /** Long titles go on in the next line instead of ending with "…". */
  whole?: boolean;
}

interface StopRowProps {
  stop: JournalStopDto;
  number: number;
  pencil: boolean;
  timeline: boolean;
  hidden: boolean;
  whole: boolean;
}

const StopRow = memo(function StopRow({ stop, number, pencil, timeline, hidden, whole }: StopRowProps) {
  return (
    <li data-fit-row="" className={cn('relative flex items-center', hidden && 'invisible')} style={{ gap: 'calc(1.4 * var(--ju))' }}>
      <StopMarker timeline={timeline} pencil={pencil} accent={accentOf(pencil)} number={number} />
      <div className="flex min-w-0 flex-1 items-baseline justify-between gap-2">
        <span
          className={cn('font-serif font-medium', whole ? 'min-w-0 [overflow-wrap:anywhere]' : 'truncate')}
          style={{ fontSize: pageType(2.25), color: pencil ? 'var(--book-ink-3)' : 'var(--book-ink)' }}
        >
          {stop.title}
        </span>
        {stop.startTime && (
          <time className="shrink-0 font-numeric tabular-nums text-[var(--book-ink-3)]" style={{ fontSize: pageType(1.65) }}>
            {stop.startTime.slice(0, 5)}
          </time>
        )}
      </div>
    </li>
  );
});

export function StopRows({ stops, look: { pencil, timeline, lines }, isHidden, whole = false }: StopRowsProps) {
  return (
    <ol
      className="relative"
      style={{ display: 'flex', flexDirection: 'column', padding: `${PAGE_CHROME.stopRingSpreadPx}px`, gap: timeline ? 'calc(1.1 * var(--ju))' : 'calc(0.95 * var(--ju))' }}
    >
      {lines && stops.length > 1 && <ConnectingLine timeline={timeline} pencil={pencil} accent={accentOf(pencil)} />}
      {stops.map((stop, idx) => (
        <StopRow
          key={stop.stopId ?? `${stop.title}-${idx}`}
          stop={stop}
          number={idx + 1}
          pencil={pencil}
          timeline={timeline}
          hidden={isHidden?.(idx) ?? false}
          whole={whole}
        />
      ))}
    </ol>
  );
}

/** More rows than this cannot fit into a box of that height. */
const rowsThatMayFit = (heightPercent: number): number =>
  Math.max(1, Math.ceil(((heightPercent * PAGE_H) / PAGE_W - PAGE_CHROME.stopsHeadMin) / PAGE_CHROME.stopPitchMin));

const MORE_STYLE = { paddingInlineStart: 'calc(3.5 * var(--ju))' };

export function StopsView({ element, trip, today, mode }: ElementViewProps<StopsElement>) {
  const { t } = useTranslation();
  const pencil = useIsUpcoming(trip, today, element.dayId, element.dayNumber);
  const stops = useMemo(
    () => stopsForScope(trip, element.scope, element.dayId, element.dayNumber),
    [trip, element.scope, element.dayId, element.dayNumber]
  );
  const layout = element.layout ?? ELEMENT_DEFAULTS.stops.layout;
  const heading = pencil
    ? t('book.page.planned')
    : element.scope === 'day' && element.dayNumber
      ? t('book.elements.dayStopsHeading', { day: element.dayNumber })
      : t('book.elements.stopsLabel');
  const timeline = layout === 'timeline';
  const lines = element.showConnectingLines !== false;
  const look = useMemo<StopsLook>(() => ({ pencil, timeline, lines }), [pencil, timeline, lines]);

  const openElement = useBookActions()?.openElement;
  const overflow = useReadingOverflow({
    element,
    mode,
    name: t('book.elements.readAll'),
    open: openElement && ((origin) => openElement({ type: 'stops', element, name: heading, stops, look }, origin)),
  });
  const { scrolls } = overflow.box;
  const rows = useCallback(
    (isHidden: (index: number) => boolean) => <StopRows stops={scrolls ? stops : stops.slice(0, rowsThatMayFit(element.h))} look={look} isHidden={isHidden} />,
    [scrolls, stops, element.h, look]
  );

  return (
    <>
      {overflow.behind}
      <div
        data-testid={`book-stops-${element.id}`}
        data-stops-layout={layout}
        data-pencil={pencil ? 'true' : 'false'}
        className="flex h-full w-full flex-col overflow-hidden"
      >
        <StopsHeading heading={heading} count={stops.length} />
        {stops.length === 0 ? (
          <div className="font-serif italic text-[var(--book-ink-3)]" style={{ fontSize: pageType(2.1) }}>
            {t('book.elements.noStopsForScope')}
          </div>
        ) : (
          <FittedRows {...overflow.box} total={stops.length} more={{ label: (count) => t('book.elements.moreStops', { count }), style: MORE_STYLE }}>
            {rows}
          </FittedRows>
        )}
      </div>
      {overflow.above}
    </>
  );
}
