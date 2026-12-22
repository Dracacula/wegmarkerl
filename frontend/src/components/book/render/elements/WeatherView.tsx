import { useTranslation } from 'react-i18next';
import { Clock, Cloud, CloudLightning, CloudRain, CloudSnow, CloudSun, Sun, Wind } from 'lucide-react';
import { ELEMENT_LIMITS } from '../../config/stage';
import type { WeatherConditionKind, WeatherElement } from '../../domain/chapterDocument';
import { formatPageDate, SHORT_DAY_FORMAT } from '../pageDates';
import { useIsUpcoming } from '../useIsUpcoming';
import { canEditInPlace, patcherFor, type ElementViewProps } from './viewTypes';
import { ELEMENT_DEFAULTS } from '../../config/elementStyles';

const CONDITION_ICONS = {
  sunny: Sun,
  cloudy: Cloud,
  rain: CloudRain,
  snow: CloudSnow,
  storm: CloudLightning,
  windy: Wind,
  'partly-cloudy': CloudSun,
} as const;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function formatTemp(tempC: number, unit: 'C' | 'F'): number {
  return unit === 'F' ? Math.round((tempC * 9) / 5 + 32) : Math.round(tempC);
}

export function WeatherView(props: ElementViewProps<WeatherElement>) {
  const { element, trip, today, onPatch } = props;
  const { t, i18n } = useTranslation();
  const upcoming = useIsUpcoming(trip, today);
  const editable = canEditInPlace(props);
  const patch = patcherFor<WeatherElement>('weather', onPatch);
  const condition: WeatherConditionKind = element.condition ?? ELEMENT_DEFAULTS.weather.condition;
  const Icon = CONDITION_ICONS[condition];
  const unit = element.unit ?? ELEMENT_DEFAULTS.weather.unit;
  const high = typeof element.tempHighC === 'number' ? formatTemp(element.tempHighC, unit) : null;
  const low = typeof element.tempLowC === 'number' ? formatTemp(element.tempLowC, unit) : null;

  if (upcoming) {
    return (
      <div
        data-testid={`book-weather-${element.id}`}
        data-placeholder="upcoming"
        className="flex h-full w-full items-center"
        style={{ gap: 'calc(2 * var(--ju))' }}
      >
        <Clock
          aria-hidden="true"
          className="shrink-0 text-[var(--book-pencil)]"
          strokeWidth={1.6}
          style={{ width: 'calc(4 * var(--ju))', height: 'calc(4 * var(--ju))' }}
        />
        <b className="font-numeric font-semibold tracking-[0.04em] text-[var(--book-ink-3)]" style={{ fontSize: 'calc(2.85 * var(--ju))' }}>
          {t('book.page.forecast')}
        </b>
      </div>
    );
  }

  const conditionLabel = t(`book.elements.widgets.weatherConditions.${condition}`);
  // The autopilot and the tray store the day as an ISO date; the page shows it in the app's language.
  const dateLabel = element.dateLabel?.trim() ?? '';
  const shownDate = ISO_DATE.test(dateLabel) ? formatPageDate(dateLabel, i18n.language, SHORT_DAY_FORMAT) || dateLabel : dateLabel;
  const caption = [element.locationLabel?.trim() || conditionLabel, shownDate].filter(Boolean).join(' · ');

  return (
    <div
      data-testid={`book-weather-${element.id}`}
      data-widget-kind="weather"
      className="flex h-full w-full items-center overflow-hidden"
      style={{ gap: 'calc(2 * var(--ju))' }}
    >
      <Icon
        aria-hidden="true"
        className="shrink-0 text-[var(--book-brass)]"
        strokeWidth={1.6}
        style={{ width: 'calc(5.4 * var(--ju))', height: 'calc(5.4 * var(--ju))' }}
      />
      <div className="min-w-0">
        <b className="block truncate whitespace-nowrap font-serif font-medium leading-none tabular-nums" style={{ fontSize: 'calc(4.9 * var(--ju))' }}>
          {high === null ? '—' : `${high}°${unit}`}
          {low !== null && (
            <small className="font-normal text-[var(--book-ink-3)]" style={{ fontSize: '0.6em' }}>
              {' '}/ {low}°
            </small>
          )}
        </b>
        {editable ? (
          <input
            type="text"
            value={element.locationLabel ?? ''}
            onChange={(e) => patch({ locationLabel: e.target.value })}
            onPointerDown={(e) => e.stopPropagation()}
            placeholder={conditionLabel}
            maxLength={ELEMENT_LIMITS.shortLabelChars}
            className="block w-full truncate border-0 bg-transparent font-numeric text-[var(--book-ink-3)] outline-none"
            style={{ fontSize: 'calc(2.4 * var(--ju))', letterSpacing: '0.03em' }}
          />
        ) : (
          <span className="block truncate font-numeric text-[var(--book-ink-3)]" style={{ fontSize: 'calc(2.4 * var(--ju))', letterSpacing: '0.03em' }}>
            {caption}
          </span>
        )}
      </div>
    </div>
  );
}
