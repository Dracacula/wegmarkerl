import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Bus,
  Car,
  Cloud,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Plane,
  Ship,
  Sun,
  TrainFront,
  Wind,
} from 'lucide-react';
import type { JournalTripDto } from '@/lib/types';
import { cn } from '@/lib/utils';
import { formatVisitDateRange } from '@/components/atlas/atlasMath';
import type {
  QuoteElement,
  StatsElement,
  TicketElement,
  TicketMode,
  WeatherCondition,
  WeatherElement,
} from './journalDocument';

function haversineMetersClient(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function computeTripStats(trip: JournalTripDto): {
  distanceMeters: number;
  stopsCount: number;
  daysCount: number;
  countriesCount: number;
} {
  let distanceMeters =
    typeof trip.totalDistanceMeters === 'number' &&
    Number.isFinite(trip.totalDistanceMeters) &&
    trip.totalDistanceMeters > 0
      ? trip.totalDistanceMeters
      : 0;

  if (distanceMeters === 0 && trip.stops.length > 1) {
    const geoStops = trip.stops.filter(
      (s) => typeof s.latitude === 'number' && typeof s.longitude === 'number'
    );
    for (let i = 0; i < geoStops.length - 1; i++) {
      distanceMeters += haversineMetersClient(
        geoStops[i].latitude!,
        geoStops[i].longitude!,
        geoStops[i + 1].latitude!,
        geoStops[i + 1].longitude!
      );
    }
  }

  let daysCount = trip.days?.length ?? 0;
  if (daysCount === 0 && trip.startDate && trip.endDate) {
    const startMs = Date.parse(`${trip.startDate}T00:00:00Z`);
    const endMs = Date.parse(`${trip.endDate}T00:00:00Z`);
    if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs >= startMs) {
      daysCount = Math.round((endMs - startMs) / 86400000) + 1;
    }
  }

  return {
    distanceMeters: Math.round(distanceMeters),
    stopsCount: trip.stops.length,
    daysCount: Math.max(1, daysCount || 1),
    countriesCount: Math.max(trip.countries.length, 0),
  };
}

export function deriveStationCode(label: string, fallback: string): string {
  const cleaned = label
    .replace(/[^A-Za-zÀ-ÿ\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(
      (w) =>
        w.length > 1 &&
        !['am', 'im', 'in', 'de', 'di', 'of', 'the'].includes(w.toLowerCase())
    );
  if (cleaned.length === 0) return fallback;
  const primary = cleaned[0].normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (primary.length >= 3) return primary.slice(0, 3).toUpperCase();
  return (cleaned.map((w) => w[0]).join('') + fallback)
    .slice(0, 3)
    .toUpperCase();
}

export function buildHydratedTicketDefaults(
  trip: JournalTripDto,
  locale: string
): Partial<TicketElement> {
  const legs = trip.transitLegs ?? [];
  const preferredLeg =
    legs.find((l) => l.carrier || l.lineOrFlightNumber || l.bookingRef) ??
    legs.find((l) => l.mode !== 'Walk') ??
    legs[0];

  const mapMode = (mode?: string): TicketMode => {
    switch (mode) {
      case 'Flight':
        return 'flight';
      case 'Ferry':
        return 'ferry';
      case 'Car':
        return 'drive';
      case 'Transit':
      default:
        return 'train';
    }
  };

  if (preferredLeg) {
    const dateLabel = preferredLeg.date
      ? formatVisitDateRange(preferredLeg.date, preferredLeg.date, locale)
      : formatVisitDateRange(trip.startDate, trip.endDate, locale);
    return {
      mode: mapMode(preferredLeg.mode),
      originCode: deriveStationCode(preferredLeg.fromTitle, 'DEP'),
      originLabel: preferredLeg.fromTitle,
      destinationCode: deriveStationCode(preferredLeg.toTitle, 'ARR'),
      destinationLabel: preferredLeg.toTitle,
      carrier: preferredLeg.carrier ?? 'Express Rail',
      lineNumber: preferredLeg.lineOrFlightNumber ?? 'EC 164',
      dateLabel: dateLabel ?? '',
      timeLabel: preferredLeg.departureTime ?? '09:30',
      bookingRef: preferredLeg.bookingRef ?? 'TR-204',
    };
  }

  const firstStop = trip.stops[0]?.title ?? trip.title;
  const lastStop =
    trip.stops[trip.stops.length - 1]?.title ??
    trip.stops[0]?.title ??
    'Destination';
  return {
    mode: 'train',
    originCode: deriveStationCode(firstStop, 'DEP'),
    originLabel: firstStop,
    destinationCode: deriveStationCode(lastStop, 'ARR'),
    destinationLabel: lastStop,
    carrier: 'Alpine Rail',
    lineNumber: 'RJX 162',
    dateLabel: formatVisitDateRange(trip.startDate, trip.endDate, locale) ?? '',
    timeLabel: trip.stops[0]?.startTime ?? '09:15',
    bookingRef: 'TR-108',
  };
}

export function buildHydratedWeatherDefaults(
  trip: JournalTripDto,
  locale: string,
  dayDate?: string | null,
  dayLocation?: string | null
): Partial<WeatherElement> {
  const locationLabel = dayLocation?.trim() || trip.stops[0]?.title || trip.title;
  const effectiveDate = dayDate ?? trip.startDate;
  const dateLabel = formatVisitDateRange(effectiveDate, effectiveDate, locale) ?? '';
  return {
    condition: 'partly-cloudy',
    tempHighC: 19,
    tempLowC: 11,
    unit: 'C',
    locationLabel,
    dateLabel,
    caption: '',
  };
}

/* ============================================================================
 * 1. Trip Stats Summary Card ("By the Numbers")
 * ========================================================================== */

export function StatsElementView({
  trip,
  element,
  designMode,
  isSelected,
  onChangeField,
}: {
  trip: JournalTripDto | null;
  element: StatsElement;
  designMode: boolean;
  isSelected: boolean;
  onChangeField: (patch: Partial<StatsElement>) => void;
}) {
  const { t } = useTranslation();
  const stats = useMemo(
    () =>
      trip
        ? computeTripStats(trip)
        : { distanceMeters: 0, stopsCount: 0, daysCount: 1, countriesCount: 0 },
    [trip]
  );
  const unit = element.distanceUnit ?? 'km';
  const distanceValue =
    unit === 'mi'
      ? Math.max(0, Math.round(stats.distanceMeters / 1609.344))
      : Math.max(0, Math.round(stats.distanceMeters / 1000));
  const isEditorial = element.style === 'editorial';

  const metrics = [
    {
      value: distanceValue > 0 ? distanceValue.toLocaleString() : '—',
      unitLabel: distanceValue > 0 ? unit : '',
      label: t('atlas.journal.widgets.statsDistance'),
    },
    {
      value: String(stats.stopsCount),
      unitLabel: '',
      label: t('atlas.journal.widgets.statsStops'),
    },
    {
      value: String(stats.daysCount),
      unitLabel: '',
      label: t('atlas.journal.widgets.statsDays'),
    },
    {
      value: String(stats.countriesCount),
      unitLabel: '',
      label: t('atlas.journal.widgets.statsCountries'),
    },
  ];

  return (
    <div
      data-widget-kind="stats"
      className={cn(
        'w-full h-full flex flex-col justify-between overflow-hidden rounded-[calc(1.2*var(--ju,1cqw))] border',
        isEditorial
          ? 'bg-[var(--journal-cover)] text-[#F6F1E7] border-white/15 shadow-sm'
          : 'bg-[var(--journal-paper-warm,var(--journal-paper))] text-[var(--ink-primary)] border-[var(--journal-rule-strong,var(--journal-rule))]'
      )}
      style={{
        padding: 'calc(2.0 * var(--ju, 1cqw)) calc(2.4 * var(--ju, 1cqw))',
      }}
    >
      <div
        className={cn(
          'flex items-center justify-between gap-2 border-b pb-[calc(1.0*var(--ju,1cqw))]',
          isEditorial ? 'border-white/15' : 'border-[var(--journal-rule)]'
        )}
      >
        {designMode && isSelected && !element.locked ? (
          <input
            type="text"
            value={element.title ?? ''}
            onChange={(e) => onChangeField({ title: e.target.value })}
            onPointerDown={(e) => e.stopPropagation()}
            placeholder={t('atlas.journal.widgets.statsDefaultTitle')}
            maxLength={80}
            className={cn(
              'bg-transparent border-0 outline-none uppercase font-semibold tracking-[0.14em] w-full',
              isEditorial
                ? 'text-[#E7D4A8] placeholder:text-white/45'
                : 'text-[var(--ink-muted)] placeholder:text-[var(--ink-muted)]/60'
            )}
            style={{ fontSize: 'calc(1.7 * var(--ju, 1cqw))' }}
          />
        ) : (
          <span
            className={cn(
              'uppercase font-semibold tracking-[0.16em] truncate',
              isEditorial ? 'text-[#E7D4A8]' : 'text-[var(--ink-muted)]'
            )}
            style={{ fontSize: 'calc(1.7 * var(--ju, 1cqw))' }}
          >
            {element.title?.trim() || t('atlas.journal.widgets.statsDefaultTitle')}
          </span>
        )}
        <span
          className={cn(
            'font-numeric tabular-nums uppercase tracking-[0.1em] shrink-0',
            isEditorial ? 'text-white/60' : 'text-[var(--ink-muted)]'
          )}
          style={{ fontSize: 'calc(1.55 * var(--ju, 1cqw))' }}
        >
          {trip?.startDate ? trip.startDate.slice(0, 4) : ''}
        </span>
      </div>

      <div
        className="grid grid-cols-4 items-end flex-1"
        style={{
          gap: 'calc(1.4 * var(--ju, 1cqw))',
          paddingTop: 'calc(1.2 * var(--ju, 1cqw))',
        }}
      >
        {metrics.map((m, idx) => (
          <div
            key={m.label}
            className={cn(
              'min-w-0 flex flex-col justify-end',
              idx > 0 &&
                (isEditorial
                  ? 'border-l border-white/12 pl-[calc(1.2*var(--ju,1cqw))]'
                  : 'border-l border-[var(--journal-rule)] pl-[calc(1.2*var(--ju,1cqw))]')
            )}
          >
            <div className="flex items-baseline gap-[calc(0.4*var(--ju,1cqw))] min-w-0">
              <span
                className="font-serif font-semibold font-numeric tabular-nums leading-none tracking-tight truncate"
                style={{ fontSize: 'calc(4.2 * var(--ju, 1cqw))' }}
              >
                {m.value}
              </span>
              {m.unitLabel && (
                <span
                  className={cn(
                    'font-medium uppercase tracking-wider shrink-0',
                    isEditorial ? 'text-[#E7D4A8]' : 'text-[var(--route-ink)]'
                  )}
                  style={{ fontSize: 'calc(1.6 * var(--ju, 1cqw))' }}
                >
                  {m.unitLabel}
                </span>
              )}
            </div>
            <span
              className={cn(
                'uppercase tracking-[0.1em] truncate mt-[calc(0.5*var(--ju,1cqw))]',
                isEditorial ? 'text-white/70' : 'text-[var(--ink-muted)]'
              )}
              style={{ fontSize: 'calc(1.5 * var(--ju, 1cqw))' }}
            >
              {m.label}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function QuoteElementView({
  element,
  designMode,
  isSelected,
  onChangeField,
}: {
  element: QuoteElement;
  designMode: boolean;
  isSelected: boolean;
  onChangeField: (patch: Partial<QuoteElement>) => void;
}) {
  const { t } = useTranslation();
  const isMinimal = element.style === 'minimal';
  const isRibbon = element.style === 'ribbon';
  const editable = designMode && isSelected && !element.locked;

  return (
    <div
      data-widget-kind="quote"
      data-quote-style={element.style ?? 'serif'}
      className={cn(
        'w-full h-full flex flex-col justify-between overflow-hidden rounded-[calc(1.2*var(--ju,1cqw))]',
        isMinimal
          ? 'bg-transparent border-y border-[var(--journal-rule-strong,var(--journal-rule))]'
          : isRibbon
            ? 'bg-[var(--journal-paper-warm,var(--journal-paper))] border-l-[calc(1.2*var(--ju,1cqw))] border-y border-r border-l-[var(--journal-handle-brass)] border-[var(--journal-rule)] shadow-xs'
            : 'bg-[var(--journal-paper-warm,var(--journal-paper))]/90 border border-[var(--journal-rule-strong,var(--journal-rule))]'
      )}
      style={{
        padding: 'calc(1.8 * var(--ju, 1cqw)) calc(2.4 * var(--ju, 1cqw))',
      }}
    >
      <div className="flex items-center justify-between">
        <span
          aria-hidden="true"
          className="font-serif leading-none text-[var(--journal-handle-brass)] select-none"
          style={{
            fontSize: 'calc(4.8 * var(--ju, 1cqw))',
            marginBottom: 'calc(-1.6 * var(--ju, 1cqw))',
          }}
        >
          “
        </span>
        <span
          className={cn(
            'uppercase tracking-[0.16em] font-medium',
            isRibbon
              ? 'px-[calc(1.4*var(--ju,1cqw))] py-[calc(0.3*var(--ju,1cqw))] rounded-[2px] bg-[var(--journal-handle-brass)]/18 text-[var(--journal-handle-brass)]'
              : 'text-[var(--ink-muted)]'
          )}
          style={{ fontSize: 'calc(1.45 * var(--ju, 1cqw))' }}
        >
          {t('atlas.journal.widgets.quoteKicker')}
        </span>
      </div>

      <div className="flex-1 min-h-0 flex items-center py-[calc(0.6*var(--ju,1cqw))]">
        {editable ? (
          <textarea
            value={element.text}
            onChange={(e) => onChangeField({ text: e.target.value })}
            onPointerDown={(e) => e.stopPropagation()}
            placeholder={t('atlas.journal.widgets.quotePlaceholder')}
            maxLength={420}
            className="w-full h-full bg-transparent border-0 outline-none resize-none font-serif italic text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]/60 leading-snug"
            style={{ fontSize: 'calc(2.85 * var(--ju, 1cqw))' }}
          />
        ) : (
          <p
            className={cn(
              'font-serif italic leading-snug line-clamp-4',
              element.text.trim()
                ? 'text-[var(--ink-primary)]'
                : 'text-[var(--ink-muted)]/70'
            )}
            style={{ fontSize: 'calc(2.85 * var(--ju, 1cqw))' }}
          >
            {element.text.trim() || t('atlas.journal.widgets.quotePlaceholder')}
          </p>
        )}
      </div>

      <div className="flex items-center gap-[calc(1.1*var(--ju,1cqw))] border-t border-[var(--journal-rule)] pt-[calc(0.8*var(--ju,1cqw))]">
        <span
          className="h-px w-[calc(2.4*var(--ju,1cqw))] bg-[var(--journal-handle-brass)] shrink-0"
          aria-hidden="true"
        />
        {editable ? (
          <input
            type="text"
            value={element.attribution ?? ''}
            onChange={(e) => onChangeField({ attribution: e.target.value })}
            onPointerDown={(e) => e.stopPropagation()}
            placeholder={t('atlas.journal.widgets.quoteAttributionPlaceholder')}
            maxLength={90}
            className="w-full bg-transparent border-0 outline-none text-[var(--ink-secondary)] placeholder:text-[var(--ink-muted)]/55 font-medium tracking-wide"
            style={{ fontSize: 'calc(1.8 * var(--ju, 1cqw))' }}
          />
        ) : (
          <span
            className="text-[var(--ink-secondary)] font-medium tracking-wide truncate"
            style={{ fontSize: 'calc(1.8 * var(--ju, 1cqw))' }}
          >
            {element.attribution?.trim() ||
              t('atlas.journal.widgets.quoteAttributionPlaceholder')}
          </span>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
 * 3. Boarding Pass & Ticket Stub Keepsake Widget
 * ========================================================================== */

function TicketModeIcon({
  mode,
  className,
}: {
  mode: TicketMode;
  className?: string;
}) {
  switch (mode) {
    case 'flight':
      return <Plane className={className} aria-hidden="true" />;
    case 'ferry':
      return <Ship className={className} aria-hidden="true" />;
    case 'bus':
      return <Bus className={className} aria-hidden="true" />;
    case 'drive':
      return <Car className={className} aria-hidden="true" />;
    case 'train':
    default:
      return <TrainFront className={className} aria-hidden="true" />;
  }
}

export function TicketElementView({
  element,
  designMode,
  isSelected,
  onChangeField,
}: {
  element: TicketElement;
  designMode: boolean;
  isSelected: boolean;
  onChangeField: (patch: Partial<TicketElement>) => void;
}) {
  const { t } = useTranslation();
  const mode: TicketMode = element.mode ?? 'train';
  const editable = designMode && isSelected && !element.locked;

  return (
    <div
      data-widget-kind="ticket"
      className="journal-ticket-stub w-full h-full flex overflow-hidden rounded-[calc(1.3*var(--ju,1cqw))] border border-[var(--journal-rule-strong,var(--journal-rule))] bg-[var(--journal-paper-warm,var(--journal-paper))] text-[var(--ink-primary)] shadow-xs"
    >
      <div
        className="flex-1 min-w-0 flex flex-col justify-between"
        style={{
          padding: 'calc(1.7 * var(--ju, 1cqw)) calc(2.1 * var(--ju, 1cqw))',
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-[calc(0.9*var(--ju,1cqw))] min-w-0">
            <span className="text-[var(--route-ink)] shrink-0">
              <TicketModeIcon
                mode={mode}
                className="h-[calc(2.5*var(--ju,1cqw))] w-[calc(2.5*var(--ju,1cqw))]"
              />
            </span>
            {editable ? (
              <input
                type="text"
                value={element.carrier ?? ''}
                onChange={(e) => onChangeField({ carrier: e.target.value })}
                onPointerDown={(e) => e.stopPropagation()}
                placeholder={t('atlas.journal.widgets.ticketCarrier')}
                maxLength={50}
                className="bg-transparent border-0 outline-none uppercase font-semibold tracking-[0.12em] text-[var(--ink-secondary)] w-full min-w-0"
                style={{ fontSize: 'calc(1.6 * var(--ju, 1cqw))' }}
              />
            ) : (
              <span
                className="uppercase font-semibold tracking-[0.12em] text-[var(--ink-secondary)] truncate"
                style={{ fontSize: 'calc(1.6 * var(--ju, 1cqw))' }}
              >
                {element.carrier?.trim() || t('atlas.journal.widgets.ticketStubTitle')}
              </span>
            )}
          </div>
          {editable ? (
            <input
              type="text"
              value={element.lineNumber ?? ''}
              onChange={(e) => onChangeField({ lineNumber: e.target.value })}
              onPointerDown={(e) => e.stopPropagation()}
              placeholder="RJX 162"
              maxLength={28}
              className="bg-transparent border-0 outline-none text-right font-mono font-semibold text-[var(--route-ink)] w-[30%]"
              style={{ fontSize: 'calc(1.7 * var(--ju, 1cqw))' }}
            />
          ) : (
            <span
              className="font-mono font-semibold text-[var(--route-ink)] shrink-0"
              style={{ fontSize: 'calc(1.7 * var(--ju, 1cqw))' }}
            >
              {element.lineNumber || ''}
            </span>
          )}
        </div>

        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-[calc(1.2*var(--ju,1cqw))] my-[calc(0.5*var(--ju,1cqw))]">
          <div className="min-w-0">
            {editable ? (
              <>
                <input
                  type="text"
                  value={element.originCode ?? ''}
                  onChange={(e) =>
                    onChangeField({ originCode: e.target.value.toUpperCase() })
                  }
                  onPointerDown={(e) => e.stopPropagation()}
                  maxLength={8}
                  className="bg-transparent border-0 outline-none font-mono font-bold tracking-tight text-[var(--ink-primary)] w-full leading-none"
                  style={{ fontSize: 'calc(3.8 * var(--ju, 1cqw))' }}
                />
                <input
                  type="text"
                  value={element.originLabel ?? ''}
                  onChange={(e) => onChangeField({ originLabel: e.target.value })}
                  onPointerDown={(e) => e.stopPropagation()}
                  placeholder={t('atlas.journal.widgets.ticketFrom')}
                  maxLength={60}
                  className="bg-transparent border-0 outline-none text-[var(--ink-muted)] w-full truncate mt-[calc(0.25*var(--ju,1cqw))]"
                  style={{ fontSize: 'calc(1.6 * var(--ju, 1cqw))' }}
                />
              </>
            ) : (
              <>
                <div
                  className="font-mono font-bold tracking-tight leading-none truncate"
                  style={{ fontSize: 'calc(3.8 * var(--ju, 1cqw))' }}
                >
                  {element.originCode || 'DEP'}
                </div>
                <div
                  className="text-[var(--ink-muted)] truncate mt-[calc(0.25*var(--ju,1cqw))]"
                  style={{ fontSize: 'calc(1.6 * var(--ju, 1cqw))' }}
                >
                  {element.originLabel || t('atlas.journal.widgets.ticketFrom')}
                </div>
              </>
            )}
          </div>

          <div className="flex items-center gap-[calc(0.5*var(--ju,1cqw))] text-[var(--journal-handle-brass)]">
            <span className="h-px w-[calc(2.0*var(--ju,1cqw))] border-t border-dashed border-current" />
            <span style={{ fontSize: 'calc(1.9 * var(--ju, 1cqw))' }}>→</span>
            <span className="h-px w-[calc(2.0*var(--ju,1cqw))] border-t border-dashed border-current" />
          </div>

          <div className="min-w-0 text-right">
            {editable ? (
              <>
                <input
                  type="text"
                  value={element.destinationCode ?? ''}
                  onChange={(e) =>
                    onChangeField({
                      destinationCode: e.target.value.toUpperCase(),
                    })
                  }
                  onPointerDown={(e) => e.stopPropagation()}
                  maxLength={8}
                  className="bg-transparent border-0 outline-none text-right font-mono font-bold tracking-tight text-[var(--ink-primary)] w-full leading-none"
                  style={{ fontSize: 'calc(3.8 * var(--ju, 1cqw))' }}
                />
                <input
                  type="text"
                  value={element.destinationLabel ?? ''}
                  onChange={(e) =>
                    onChangeField({ destinationLabel: e.target.value })
                  }
                  onPointerDown={(e) => e.stopPropagation()}
                  placeholder={t('atlas.journal.widgets.ticketTo')}
                  maxLength={60}
                  className="bg-transparent border-0 outline-none text-right text-[var(--ink-muted)] w-full truncate mt-[calc(0.25*var(--ju,1cqw))]"
                  style={{ fontSize: 'calc(1.6 * var(--ju, 1cqw))' }}
                />
              </>
            ) : (
              <>
                <div
                  className="font-mono font-bold tracking-tight leading-none truncate"
                  style={{ fontSize: 'calc(3.8 * var(--ju, 1cqw))' }}
                >
                  {element.destinationCode || 'ARR'}
                </div>
                <div
                  className="text-[var(--ink-muted)] truncate mt-[calc(0.25*var(--ju,1cqw))]"
                  style={{ fontSize: 'calc(1.6 * var(--ju, 1cqw))' }}
                >
                  {element.destinationLabel || t('atlas.journal.widgets.ticketTo')}
                </div>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-[var(--journal-rule)] pt-[calc(0.6*var(--ju,1cqw))] text-[var(--ink-muted)] font-numeric tabular-nums">
          {editable ? (
            <input
              type="text"
              value={element.dateLabel ?? ''}
              onChange={(e) => onChangeField({ dateLabel: e.target.value })}
              onPointerDown={(e) => e.stopPropagation()}
              placeholder={t('atlas.journal.widgets.ticketDate')}
              maxLength={40}
              className="bg-transparent border-0 outline-none text-[var(--ink-secondary)] w-[58%]"
              style={{ fontSize: 'calc(1.55 * var(--ju, 1cqw))' }}
            />
          ) : (
            <span
              className="text-[var(--ink-secondary)] truncate"
              style={{ fontSize: 'calc(1.55 * var(--ju, 1cqw))' }}
            >
              {element.dateLabel || ''}
            </span>
          )}
          {editable ? (
            <input
              type="text"
              value={element.timeLabel ?? ''}
              onChange={(e) => onChangeField({ timeLabel: e.target.value })}
              onPointerDown={(e) => e.stopPropagation()}
              placeholder="09:30"
              maxLength={24}
              className="bg-transparent border-0 outline-none text-right font-mono font-medium text-[var(--ink-primary)] w-[36%]"
              style={{ fontSize: 'calc(1.65 * var(--ju, 1cqw))' }}
            />
          ) : (
            <span
              className="font-mono font-medium text-[var(--ink-primary)] shrink-0"
              style={{ fontSize: 'calc(1.65 * var(--ju, 1cqw))' }}
            >
              {element.timeLabel || ''}
            </span>
          )}
        </div>
      </div>

      <div
        className="w-[27%] shrink-0 border-l border-dashed border-[var(--journal-rule-strong,var(--journal-rule))] bg-[var(--journal-paper)]/65 flex flex-col items-center justify-between relative"
        style={{
          padding: 'calc(1.5 * var(--ju, 1cqw)) calc(1.1 * var(--ju, 1cqw))',
        }}
      >
        <span
          className="uppercase tracking-[0.16em] text-[var(--ink-muted)] font-semibold"
          style={{ fontSize: 'calc(1.3 * var(--ju, 1cqw))' }}
        >
          {t('atlas.journal.widgets.ticketRefLabel')}
        </span>

        {editable ? (
          <input
            type="text"
            value={element.bookingRef ?? ''}
            onChange={(e) =>
              onChangeField({ bookingRef: e.target.value.toUpperCase() })
            }
            onPointerDown={(e) => e.stopPropagation()}
            placeholder="TR-204"
            maxLength={24}
            className="bg-transparent border-0 outline-none text-center font-mono font-bold text-[var(--ink-primary)] w-full"
            style={{ fontSize: 'calc(1.85 * var(--ju, 1cqw))' }}
          />
        ) : (
          <span
            className="font-mono font-bold text-[var(--ink-primary)] text-center truncate w-full"
            style={{ fontSize: 'calc(1.85 * var(--ju, 1cqw))' }}
          >
            {element.bookingRef || 'ADMIT'}
          </span>
        )}

        <div
          aria-hidden="true"
          className="w-full h-[calc(2.6*var(--ju,1cqw))] opacity-55"
          style={{
            backgroundImage:
              'repeating-linear-gradient(90deg, var(--ink-primary) 0 1.5px, transparent 1.5px 3.5px, var(--ink-primary) 3.5px 4.5px, transparent 4.5px 7px)',
          }}
        />
      </div>
    </div>
  );
}

/* ============================================================================
 * 4. Weather Memory Stamp & Temperature Badge
 * ========================================================================== */

function WeatherConditionIcon({
  condition,
  className,
}: {
  condition: WeatherCondition;
  className?: string;
}) {
  switch (condition) {
    case 'sunny':
      return <Sun className={className} aria-hidden="true" />;
    case 'cloudy':
      return <Cloud className={className} aria-hidden="true" />;
    case 'rain':
      return <CloudRain className={className} aria-hidden="true" />;
    case 'snow':
      return <CloudSnow className={className} aria-hidden="true" />;
    case 'storm':
      return <CloudLightning className={className} aria-hidden="true" />;
    case 'windy':
      return <Wind className={className} aria-hidden="true" />;
    case 'partly-cloudy':
    default:
      return <CloudSun className={className} aria-hidden="true" />;
  }
}

function formatTempDisplay(tempC: number, unit: 'C' | 'F'): number {
  return unit === 'F' ? Math.round((tempC * 9) / 5 + 32) : Math.round(tempC);
}

export function WeatherElementView({
  element,
  designMode,
  isSelected,
  onChangeField,
}: {
  element: WeatherElement;
  designMode: boolean;
  isSelected: boolean;
  onChangeField: (patch: Partial<WeatherElement>) => void;
}) {
  const { t } = useTranslation();
  const condition: WeatherCondition = element.condition ?? 'partly-cloudy';
  const unit = element.unit ?? 'C';
  const highDisplay = formatTempDisplay(element.tempHighC ?? 18, unit);
  const lowDisplay =
    typeof element.tempLowC === 'number'
      ? formatTempDisplay(element.tempLowC, unit)
      : null;
  const editable = designMode && isSelected && !element.locked;

  return (
    <div
      data-widget-kind="weather"
      className="w-full h-full flex flex-col justify-between overflow-hidden rounded-[calc(1.3*var(--ju,1cqw))] border border-dashed border-[var(--route-ink)]/55 bg-[var(--journal-paper)]/85 text-[var(--ink-primary)]"
      style={{
        padding: 'calc(1.5 * var(--ju, 1cqw)) calc(1.9 * var(--ju, 1cqw))',
      }}
    >
      <div className="flex items-center justify-between gap-1 text-[var(--route-ink)]">
        <span
          className="uppercase font-bold tracking-[0.16em] truncate"
          style={{ fontSize: 'calc(1.4 * var(--ju, 1cqw))' }}
        >
          {t('atlas.journal.widgets.weatherStampHeader')}
        </span>
        <span
          className="font-mono font-numeric tabular-nums uppercase opacity-80 shrink-0"
          style={{ fontSize: 'calc(1.4 * var(--ju, 1cqw))' }}
        >
          {element.dateLabel || ''}
        </span>
      </div>

      <div className="flex items-center justify-between gap-[calc(1.2*var(--ju,1cqw))] my-[calc(0.35*var(--ju,1cqw))]">
        <div className="flex items-center gap-[calc(1.2*var(--ju,1cqw))] min-w-0">
          <WeatherConditionIcon
            condition={condition}
            className="h-[calc(4.4*var(--ju,1cqw))] w-[calc(4.4*var(--ju,1cqw))] text-[var(--journal-handle-brass)] shrink-0"
          />
          <div className="flex items-baseline gap-[calc(0.6*var(--ju,1cqw))] font-numeric tabular-nums">
            <span
              className="font-serif font-semibold leading-none"
              style={{ fontSize: 'calc(4.6 * var(--ju, 1cqw))' }}
            >
              {highDisplay}°{unit}
            </span>
            {lowDisplay !== null && (
              <span
                className="text-[var(--ink-muted)] font-medium leading-none"
                style={{ fontSize: 'calc(2.2 * var(--ju, 1cqw))' }}
              >
                / {lowDisplay}°
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="border-t border-[var(--route-ink)]/20 pt-[calc(0.55*var(--ju,1cqw))] flex items-center justify-between gap-1">
        {editable ? (
          <input
            type="text"
            value={element.locationLabel ?? ''}
            onChange={(e) => onChangeField({ locationLabel: e.target.value })}
            onPointerDown={(e) => e.stopPropagation()}
            placeholder={t('atlas.journal.widgets.weatherLocationPlaceholder')}
            maxLength={60}
            className="bg-transparent border-0 outline-none text-[var(--ink-secondary)] font-medium w-full truncate"
            style={{ fontSize: 'calc(1.65 * var(--ju, 1cqw))' }}
          />
        ) : (
          <span
            className="text-[var(--ink-secondary)] font-medium truncate"
            style={{ fontSize: 'calc(1.65 * var(--ju, 1cqw))' }}
          >
            {element.locationLabel?.trim() ||
              t(`atlas.journal.widgets.weatherConditions.${condition}`)}
          </span>
        )}
      </div>
    </div>
  );
}
