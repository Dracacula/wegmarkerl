import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { MapPin } from 'lucide-react';
import type { StopsElement } from '../../domain/chapterDocument';
import { stopsForScope } from '../../domain/dayScope';
import { PAGE_CHROME } from '../../config/pageChrome';
import { useIsUpcoming } from '../useIsUpcoming';
import type { ElementViewProps } from './viewTypes';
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

export function StopsView({ element, trip, today }: ElementViewProps<StopsElement>) {
  const { t } = useTranslation();
  const pencil = useIsUpcoming(trip, today, element.dayId, element.dayNumber);
  const stops = useMemo(
    () => stopsForScope(trip, element.scope, element.dayId, element.dayNumber),
    [trip, element.scope, element.dayId, element.dayNumber]
  );
  const layout = element.layout ?? ELEMENT_DEFAULTS.stops.layout;
  const timeline = layout === 'timeline';
  const showLines = element.showConnectingLines !== false;
  const visible = stops.slice(0, PAGE_CHROME.maxStopsListed);
  const overflow = stops.length - visible.length;
  const accent = pencil ? 'var(--book-pencil)' : 'var(--book-green)';
  const textColor = pencil ? 'var(--book-ink-3)' : 'var(--book-ink)';

  const heading = pencil
    ? t('book.page.planned')
    : element.scope === 'day' && element.dayNumber
      ? t('book.elements.dayStopsHeading', { day: element.dayNumber })
      : t('book.elements.stopsLabel');

  return (
    <div
      data-testid={`book-stops-${element.id}`}
      data-stops-layout={layout}
      data-pencil={pencil ? 'true' : 'false'}
      className="flex h-full w-full flex-col overflow-hidden"
    >
      <div className="mb-[calc(1.0*var(--ju))] flex items-center justify-between border-b border-[var(--book-rule)] pb-[calc(0.6*var(--ju))]">
        <span
          className="truncate font-semibold uppercase tracking-[0.16em] text-[var(--book-ink-3)]"
          style={{ fontSize: pageType(1.65) }}
        >
          {heading}
        </span>
        <span className="font-numeric tabular-nums text-[var(--book-ink-3)]" style={{ fontSize: pageType(1.55) }}>
          {stops.length}
        </span>
      </div>

      {visible.length === 0 ? (
        <div className="font-serif italic text-[var(--book-ink-3)]" style={{ fontSize: pageType(2.1) }}>
          {t('book.elements.noStopsForScope')}
        </div>
      ) : (
        <ol
          className="relative min-h-0 overflow-hidden"
          style={{ display: 'flex', flexDirection: 'column', padding: `${PAGE_CHROME.stopRingSpreadPx}px`, gap: timeline ? 'calc(1.1 * var(--ju))' : 'calc(0.95 * var(--ju))' }}
        >
          {showLines && visible.length > 1 && <ConnectingLine timeline={timeline} pencil={pencil} accent={accent} />}
          {visible.map((stop, idx) => (
            <li
              key={stop.stopId ?? `${stop.title}-${idx}`}
              className="relative flex items-center"
              style={{ gap: 'calc(1.4 * var(--ju))' }}
            >
              <StopMarker timeline={timeline} pencil={pencil} accent={accent} number={idx + 1} />
              <div className="flex min-w-0 flex-1 items-baseline justify-between gap-2">
                <span
                  className="truncate font-serif font-medium"
                  style={{ fontSize: pageType(2.25), color: textColor }}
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
          ))}
          {overflow > 0 && (
            <li
              className="italic text-[var(--book-ink-3)]"
              style={{ fontSize: pageType(1.75), paddingInlineStart: 'calc(3.5 * var(--ju))' }}
            >
              +{overflow} {t('book.elements.moreStops', { count: overflow })}
            </li>
          )}
        </ol>
      )}
    </div>
  );
}
