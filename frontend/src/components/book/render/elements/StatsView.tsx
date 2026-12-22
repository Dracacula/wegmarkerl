import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { ELEMENT_LIMITS } from '../../config/stage';
import type { StatsElement } from '../../domain/chapterDocument';
import { computeTripStats } from '../../domain/tripStats';
import { canEditInPlace, patcherFor, type ElementViewProps } from './viewTypes';
import { pageType } from '../../config/pageType';
import { ELEMENT_DEFAULTS } from '../../config/elementStyles';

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
  const isEditorial = element.style === 'editorial';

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
        isEditorial
          ? 'bg-[var(--book-linen)] text-[#F6F1E7] border-white/15 shadow-sm'
          : 'bg-[var(--book-paper-warm)] text-[var(--book-ink)] border-[var(--book-rule-strong)]'
      )}
      style={{
        padding: 'calc(2.0 * var(--ju)) calc(2.4 * var(--ju))',
      }}
    >
      <div
        className={cn(
          'flex items-center justify-between gap-2 border-b pb-[calc(1.0*var(--ju))]',
          isEditorial ? 'border-white/15' : 'border-[var(--book-rule)]'
        )}
      >
        {editable ? (
          <input
            type="text"
            value={element.title ?? ''}
            onChange={(e) => patch({ title: e.target.value })}
            onPointerDown={(e) => e.stopPropagation()}
            placeholder={t('book.elements.widgets.statsDefaultTitle')}
            maxLength={ELEMENT_LIMITS.titleChars}
            className={cn(
              'bg-transparent border-0 outline-none uppercase font-semibold tracking-[0.14em] w-full',
              isEditorial
                ? 'text-[#E7D4A8] placeholder:text-white/45'
                : 'text-[var(--book-ink-3)] placeholder:text-[var(--book-ink-3)]/60'
            )}
            style={{ fontSize: pageType(1.7) }}
          />
        ) : (
          <span
            className={cn(
              'uppercase font-semibold tracking-[0.16em] truncate',
              isEditorial ? 'text-[#E7D4A8]' : 'text-[var(--book-ink-3)]'
            )}
            style={{ fontSize: pageType(1.7) }}
          >
            {element.title?.trim() || t('book.elements.widgets.statsDefaultTitle')}
          </span>
        )}
        <span
          className={cn(
            'font-numeric tabular-nums uppercase tracking-[0.1em] shrink-0',
            isEditorial ? 'text-white/60' : 'text-[var(--book-ink-3)]'
          )}
          style={{ fontSize: pageType(1.55) }}
        >
          {trip.startDate ? trip.startDate.slice(0, 4) : ''}
        </span>
      </div>

      <div
        className="grid grid-cols-4 items-end flex-1"
        style={{
          gap: 'calc(1.4 * var(--ju))',
          paddingTop: 'calc(1.2 * var(--ju))',
        }}
      >
        {metrics.map((m, idx) => (
          <div
            key={m.label}
            className={cn(
              'min-w-0 flex flex-col justify-end',
              idx > 0 &&
                (isEditorial
                  ? 'border-l border-white/12 pl-[calc(1.2*var(--ju))]'
                  : 'border-l border-[var(--book-rule)] pl-[calc(1.2*var(--ju))]')
            )}
          >
            <div className="flex items-baseline gap-[calc(0.4*var(--ju))] min-w-0">
              <span
                className="font-serif font-semibold font-numeric tabular-nums leading-none tracking-tight truncate"
                style={{ fontSize: 'calc(4.2 * var(--ju))' }}
              >
                {m.value}
              </span>
              {m.unitLabel && (
                <span
                  className={cn(
                    'font-medium uppercase tracking-wider shrink-0',
                    isEditorial ? 'text-[#E7D4A8]' : 'text-[var(--book-green-ink)]'
                  )}
                  style={{ fontSize: pageType(1.6) }}
                >
                  {m.unitLabel}
                </span>
              )}
            </div>
            <span
              className={cn(
                'uppercase tracking-[0.1em] truncate mt-[calc(0.5*var(--ju))]',
                isEditorial ? 'text-white/70' : 'text-[var(--book-ink-3)]'
              )}
              style={{ fontSize: pageType(1.5) }}
            >
              {m.label}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
