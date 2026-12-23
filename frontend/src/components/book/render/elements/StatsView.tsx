import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { ELEMENT_LIMITS } from '../../config/stage';
import type { StatsElement } from '../../domain/chapterDocument';
import { computeTripStats } from '../../domain/tripStats';
import { canEditInPlace, patcherFor, type ElementViewProps } from './viewTypes';
import { ElementInput } from './ElementInput';
import { pageType } from '../../config/pageType';
import { ELEMENT_DEFAULTS } from '../../config/elementStyles';

const STATS_TONE = {
  editorial: {
    card: 'bg-[var(--book-linen)] text-[#F6F1E7] border-white/15 shadow-sm',
    headerRule: 'border-white/15',
    titleField: 'text-[#E7D4A8] placeholder:text-white/45',
    kicker: 'text-[#E7D4A8]',
    year: 'text-white/60',
    columnRule: 'border-l border-white/12 pl-[calc(1.2*var(--ju))]',
    unit: 'text-[#E7D4A8]',
    label: 'text-white/70',
  },
  ledger: {
    card: 'bg-[var(--book-paper-warm)] text-[var(--book-ink)] border-[var(--book-rule-strong)]',
    headerRule: 'border-[var(--book-rule)]',
    titleField: 'text-[var(--book-ink-3)] placeholder:text-[var(--book-ink-3)]/60',
    kicker: 'text-[var(--book-ink-3)]',
    year: 'text-[var(--book-ink-3)]',
    columnRule: 'border-l border-[var(--book-rule)] pl-[calc(1.2*var(--ju))]',
    unit: 'text-[var(--book-green-ink)]',
    label: 'text-[var(--book-ink-3)]',
  },
} as const;

type StatsTone = (typeof STATS_TONE)[keyof typeof STATS_TONE];

function StatsHeader({ element, year, editable, patch, tone }: { element: StatsElement; year: string; editable: boolean; patch(patch: Partial<StatsElement>): void; tone: StatsTone }) {
  const { t } = useTranslation();
  return (
    <div
      className={cn(
        'flex items-center justify-between gap-2 border-b pb-[calc(1.0*var(--ju))]',
        tone.headerRule
      )}
    >
      {editable ? (
        <ElementInput
          value={element.title}
          onValue={(title) => patch({ title })}
          placeholder={t('book.elements.widgets.statsDefaultTitle')}
          maxLength={ELEMENT_LIMITS.titleChars}
          className={cn(
            'uppercase font-semibold tracking-[0.14em] w-full',
            tone.titleField
          )}
          style={{ fontSize: pageType(1.7) }}
        />
      ) : (
        <span
          className={cn(
            'uppercase font-semibold tracking-[0.16em] truncate',
            tone.kicker
          )}
          style={{ fontSize: pageType(1.7) }}
        >
          {element.title?.trim() || t('book.elements.widgets.statsDefaultTitle')}
        </span>
      )}
      <span
        className={cn(
          'font-numeric tabular-nums uppercase tracking-[0.1em] shrink-0',
          tone.year
        )}
        style={{ fontSize: pageType(1.55) }}
      >
        {year}
      </span>
    </div>
  );
}

function StatsMetric({ value, unitLabel, label, ruled, tone }: { value: string; unitLabel: string; label: string; ruled: boolean; tone: StatsTone }) {
  return (
    <div
      className={cn(
        'min-w-0 flex flex-col justify-end',
        ruled && tone.columnRule
      )}
    >
      <div className="flex items-baseline gap-[calc(0.4*var(--ju))] min-w-0">
        <span
          className="font-serif font-semibold font-numeric tabular-nums leading-none tracking-tight truncate"
          style={{ fontSize: 'calc(4.2 * var(--ju))' }}
        >
          {value}
        </span>
        {unitLabel && (
          <span
            className={cn(
              'font-medium uppercase tracking-wider shrink-0',
              tone.unit
            )}
            style={{ fontSize: pageType(1.6) }}
          >
            {unitLabel}
          </span>
        )}
      </div>
      <span
        className={cn(
          'uppercase tracking-[0.1em] truncate mt-[calc(0.5*var(--ju))]',
          tone.label
        )}
        style={{ fontSize: pageType(1.5) }}
      >
        {label}
      </span>
    </div>
  );
}

export function StatsView(props: ElementViewProps<StatsElement>) {
  const { element, trip, onPatch } = props;
  const editable = canEditInPlace(props);
  const patch = patcherFor<StatsElement>('stats', onPatch);
  const { t } = useTranslation();
  const stats = useMemo(() => computeTripStats(trip), [trip]);
  const unit = element.distanceUnit ?? ELEMENT_DEFAULTS.stats.distanceUnit;
  const distanceValue =
    unit === 'mi'
      ? Math.max(0, Math.round(stats.distanceMeters / 1609.344))
      : Math.max(0, Math.round(stats.distanceMeters / 1000));
  const tone = STATS_TONE[element.style === 'editorial' ? 'editorial' : 'ledger'];

  const metrics = [
    {
      value: distanceValue > 0 ? distanceValue.toLocaleString() : '—',
      unitLabel: distanceValue > 0 ? unit : '',
      label: t('book.elements.widgets.statsDistance'),
    },
    {
      value: String(stats.stopsCount),
      unitLabel: '',
      label: t('book.elements.widgets.statsStops'),
    },
    {
      value: String(stats.daysCount),
      unitLabel: '',
      label: t('book.elements.widgets.statsDays'),
    },
    {
      value: String(stats.countriesCount),
      unitLabel: '',
      label: t('book.elements.widgets.statsCountries'),
    },
  ];

  return (
    <div
      data-widget-kind="stats"
      className={cn(
        'w-full h-full flex flex-col justify-between overflow-hidden rounded-[calc(1.2*var(--ju))] border',
        tone.card
      )}
      style={{
        padding: 'calc(2.0 * var(--ju)) calc(2.4 * var(--ju))',
      }}
    >
      <StatsHeader element={element} year={trip.startDate ? trip.startDate.slice(0, 4) : ''} editable={editable} patch={patch} tone={tone} />

      <div
        className="grid grid-cols-4 items-end flex-1"
        style={{
          gap: 'calc(1.4 * var(--ju))',
          paddingTop: 'calc(1.2 * var(--ju))',
        }}
      >
        {metrics.map((metric, idx) => (
          <StatsMetric key={metric.label} {...metric} ruled={idx > 0} tone={tone} />
        ))}
      </div>
    </div>
  );
}
