import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import {
  ChevronDown,
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudRainWind,
  CloudSnow,
  CloudSun,
  Droplets,
  Sun,
  Wind,
  type LucideIcon,
} from 'lucide-react';
import { InsetPanel } from '@/components/ui';
import { getAppLocale } from '@/i18n';
import type {
  DayWeatherSummaryDto,
  DistanceUnit,
  StopWeatherDto,
  TemperatureUnit,
  WeatherCondition,
} from '@/lib/types';
import {
  formatFetchedTime,
  formatTemperature,
  formatTemperatureRange,
  formatWeatherHour,
  formatWindSpeed,
  isSignificantPrecipitation,
  isSignificantWeather,
  isWeatherStale,
} from '@/lib/weather';

const CONDITION_ICON_MAP: Record<WeatherCondition, LucideIcon> = {
  Clear: Sun,
  PartlyCloudy: CloudSun,
  Cloudy: Cloud,
  Fog: CloudFog,
  Drizzle: CloudDrizzle,
  Rain: CloudRain,
  HeavyRain: CloudRainWind,
  Snow: CloudSnow,
  Thunderstorm: CloudLightning,
};

const CONDITION_I18N_KEY: Record<WeatherCondition, string> = {
  Clear: 'weather.conditions.clear',
  PartlyCloudy: 'weather.conditions.partlyCloudy',
  Cloudy: 'weather.conditions.cloudy',
  Fog: 'weather.conditions.fog',
  Drizzle: 'weather.conditions.drizzle',
  Rain: 'weather.conditions.rain',
  HeavyRain: 'weather.conditions.heavyRain',
  Snow: 'weather.conditions.snow',
  Thunderstorm: 'weather.conditions.thunderstorm',
};

export function getWeatherConditionLabel(
  condition: WeatherCondition,
  t: TFunction
): string {
  return t(CONDITION_I18N_KEY[condition] ?? 'weather.conditions.cloudy');
}

export interface WeatherConditionIconProps {
  condition: WeatherCondition;
  className?: string;
  'aria-hidden'?: boolean;
}

export function WeatherConditionIcon({
  condition,
  className = 'h-3.5 w-3.5 shrink-0',
  'aria-hidden': ariaHidden = true,
}: WeatherConditionIconProps) {
  const Icon = CONDITION_ICON_MAP[condition] ?? Cloud;
  return (
    <Icon
      className={className}
      strokeWidth={1.75}
      aria-hidden={ariaHidden}
    />
  );
}


export interface DayWeatherToggleProps {
  summary: DayWeatherSummaryDto;
  tempUnit: TemperatureUnit;
  expanded: boolean;
  controlsId: string;
  onToggle: () => void;
  compact?: boolean;
}

export function DayWeatherToggle({
  summary,
  tempUnit,
  expanded,
  controlsId,
  onToggle,
  compact = false,
}: DayWeatherToggleProps) {
  const { t } = useTranslation();
  const significant = isSignificantWeather(
    summary.condition,
    summary.precipitationProbability
  );
  const conditionLabel = getWeatherConditionLabel(summary.condition, t);
  const compactRange = formatTemperatureRange(
    summary.tempMinC,
    summary.tempMaxC,
    tempUnit
  );
  const fullRange = formatTemperatureRange(
    summary.tempMinC,
    summary.tempMaxC,
    tempUnit,
    ' / ',
    true
  );
  const hasSlots = summary.slots.length > 0;

  if (!hasSlots) {
    const label = t('weather.stopLabel', {
      condition: conditionLabel,
      temp: fullRange,
    });
    return (
      <span
        aria-label={label}
        title={label}
        className={`inline-flex items-center gap-1 rounded-[var(--radius-control)] bg-[var(--surface-inset)] border border-[var(--border-subtle)] shrink-0 select-none ${
          compact ? 'min-h-7 px-1.5' : 'min-h-8 px-2'
        }`}
      >
        <WeatherConditionIcon
          condition={summary.condition}
          className={`h-3.5 w-3.5 shrink-0 ${
            significant ? 'text-[var(--walk-ink)]' : 'text-[var(--ink-secondary)]'
          }`}
        />
        <span className="font-numeric text-xs font-semibold text-[var(--ink-primary)] whitespace-nowrap">
          {compactRange}
        </span>
      </span>
    );
  }

  const label = t('weather.toggleForecast', {
    condition: conditionLabel,
    range: fullRange,
  });

  return (
    <button
      type="button"
      aria-expanded={expanded}
      aria-controls={controlsId}
      aria-label={label}
      title={label}
      onClick={onToggle}
      className={`inline-flex items-center gap-1 rounded-[var(--radius-control)] border font-medium transition-colors cursor-pointer shrink-0 select-none atlas-interactive ${
        compact
          ? 'min-h-8 sm:min-h-7 coarse:min-h-9 ps-1.5 pe-1 text-[11px]'
          : 'min-h-9 sm:min-h-8 coarse:min-h-10 ps-2 pe-1.5 text-xs'
      } ${
        expanded
          ? 'bg-[var(--surface-inset)] border-[var(--border-strong)] text-[var(--ink-primary)]'
          : 'bg-[var(--surface-inset)] border-[var(--border-subtle)] text-[var(--ink-primary)]'
      }`}
    >
      <WeatherConditionIcon
        condition={summary.condition}
        className={`h-3.5 w-3.5 shrink-0 ${
          significant ? 'text-[var(--walk-ink)]' : 'text-[var(--ink-secondary)]'
        }`}
      />
      <span className="font-numeric font-semibold whitespace-nowrap">
        {compactRange}
      </span>
      <ChevronDown
        className={`h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)] transition-transform duration-150 motion-reduce:transition-none ${
          expanded ? 'rotate-180' : ''
        }`}
        strokeWidth={1.75}
        aria-hidden="true"
      />
    </button>
  );
}


export interface DayWeatherStripProps {
  id: string;
  summary: DayWeatherSummaryDto;
  tempUnit: TemperatureUnit;
  fetchedAt?: string | null;
}

export function DayWeatherStrip({
  id,
  summary,
  tempUnit,
  fetchedAt,
}: DayWeatherStripProps) {
  const { t } = useTranslation();
  if (summary.slots.length === 0) return null;

  const locale = getAppLocale();
  const stale = isWeatherStale(fetchedAt);
  const updatedTime = stale ? formatFetchedTime(fetchedAt, locale) : '';

  return (
    <div
      id={id}
      role="region"
      aria-label={t('weather.hourlyForecast')}
      className="px-3 py-2 border-b border-[var(--border-subtle)] bg-[var(--surface-inset)] shrink-0"
    >
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-1">
        {summary.slots.map((slot) => {
          const significant = isSignificantWeather(
            slot.condition,
            slot.precipitationProbability
          );
          const showPrecip = isSignificantPrecipitation(
            slot.precipitationProbability
          );
          const conditionLabel = getWeatherConditionLabel(slot.condition, t);
          const hourStr = formatWeatherHour(slot.hour);
          const fullTemp = formatTemperature(slot.temperatureC, tempUnit, true);
          const precipRounded =
            slot.precipitationProbability != null
              ? Math.round(slot.precipitationProbability)
              : null;
          const slotLabel =
            showPrecip && precipRounded != null
              ? `${hourStr} · ${t('weather.stopLabelWithPrecip', {
                  condition: conditionLabel,
                  temp: fullTemp,
                  percent: precipRounded,
                })}`
              : `${hourStr} · ${t('weather.stopLabel', {
                  condition: conditionLabel,
                  temp: fullTemp,
                })}`;

          return (
            <div
              key={slot.hour}
              title={slotLabel}
              aria-label={slotLabel}
              className={`min-w-0 rounded-[var(--radius-inner)] px-1.5 py-1.5 flex flex-col items-center gap-0.5 text-center ${
                significant ? 'bg-[var(--walk-accent-soft)]' : ''
              }`}
            >
              <span className="font-numeric text-[11px] font-medium text-[var(--ink-muted)] leading-none">
                {hourStr}
              </span>
              <WeatherConditionIcon
                condition={slot.condition}
                className={`h-4 w-4 my-0.5 shrink-0 ${
                  significant
                    ? 'text-[var(--walk-ink)]'
                    : 'text-[var(--ink-secondary)]'
                }`}
              />
              <span className="font-numeric text-xs font-semibold text-[var(--ink-primary)] leading-none">
                {formatTemperature(slot.temperatureC, tempUnit)}
              </span>
              {showPrecip && precipRounded != null && (
                <span className="inline-flex items-center justify-center gap-0.5 font-numeric text-[11px] font-semibold text-[var(--walk-ink)] leading-none mt-0.5">
                  <Droplets
                    className="h-2.5 w-2.5 shrink-0"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>{precipRounded}%</span>
                </span>
              )}
            </div>
          );
        })}
      </div>

      {updatedTime && (
        <div className="mt-1.5 flex items-center justify-end gap-2 text-[11px] text-[var(--ink-muted)] font-numeric">
          <span>{t('weather.updatedAt', { time: updatedTime })}</span>
        </div>
      )}
    </div>
  );
}


export interface StopWeatherBadgeProps {
  weather: StopWeatherDto;
  tempUnit?: TemperatureUnit;
}

export function StopWeatherBadge({
  weather,
  tempUnit = 'c',
}: StopWeatherBadgeProps) {
  const { t } = useTranslation();
  const significant = isSignificantWeather(
    weather.condition,
    weather.precipitationProbability
  );
  const showPrecip = isSignificantPrecipitation(weather.precipitationProbability);
  const conditionLabel = getWeatherConditionLabel(weather.condition, t);

  const compactTemp = weather.isHourly
    ? formatTemperature(weather.temperatureC, tempUnit)
    : formatTemperatureRange(weather.tempMinC, weather.tempMaxC, tempUnit);

  const fullTemp = weather.isHourly
    ? formatTemperature(weather.temperatureC, tempUnit, true)
    : formatTemperatureRange(weather.tempMinC, weather.tempMaxC, tempUnit, ' / ', true);

  const precipRounded =
    weather.precipitationProbability != null
      ? Math.round(weather.precipitationProbability)
      : null;

  const ariaLabel =
    showPrecip && precipRounded != null
      ? t('weather.stopLabelWithPrecip', {
          condition: conditionLabel,
          temp: fullTemp,
          percent: precipRounded,
        })
      : t('weather.stopLabel', {
          condition: conditionLabel,
          temp: fullTemp,
        });

  return (
    <span
      aria-label={ariaLabel}
      title={ariaLabel}
      className="shrink-0 whitespace-nowrap inline-flex items-center gap-1 font-numeric text-xs font-medium leading-none"
    >
      <WeatherConditionIcon
        condition={weather.condition}
        className={`h-3.5 w-3.5 shrink-0 ${
          significant ? 'text-[var(--walk-ink)]' : 'text-[var(--ink-muted)]'
        }`}
      />
      <span className="text-[var(--ink-secondary)] font-semibold">
        {compactTemp}
      </span>
      {showPrecip && precipRounded != null && (
        <span className="text-[var(--walk-ink)] font-semibold">
          · {precipRounded}%
        </span>
      )}
    </span>
  );
}


export interface StopWeatherDetailProps {
  weather: StopWeatherDto;
  tempUnit?: TemperatureUnit;
  distanceUnit?: DistanceUnit;
  fetchedAt?: string | null;
}

export function StopWeatherDetail({
  weather,
  tempUnit = 'c',
  distanceUnit = 'km',
  fetchedAt,
}: StopWeatherDetailProps) {
  const { t } = useTranslation();
  const locale = getAppLocale();
  const significant = isSignificantWeather(
    weather.condition,
    weather.precipitationProbability
  );
  const showPrecip = isSignificantPrecipitation(weather.precipitationProbability);
  const conditionLabel = getWeatherConditionLabel(weather.condition, t);
  const stale = isWeatherStale(fetchedAt);
  const updatedTime = stale ? formatFetchedTime(fetchedAt, locale) : '';

  const mainTemp = weather.isHourly
    ? formatTemperature(weather.temperatureC, tempUnit)
    : formatTemperatureRange(weather.tempMinC, weather.tempMaxC, tempUnit, ' / ');

  const matchedHourText =
    weather.isHourly && weather.matchedHour != null
      ? formatWeatherHour(weather.matchedHour)
      : null;

  return (
    <InsetPanel className="py-2.5 px-3 text-start">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <span className="inline-flex items-center gap-1.5">
          <WeatherConditionIcon
            condition={weather.condition}
            className={`h-4 w-4 shrink-0 ${
              significant
                ? 'text-[var(--walk-ink)]'
                : 'text-[var(--ink-secondary)]'
            }`}
          />
          <span className="font-numeric text-base font-semibold text-[var(--ink-primary)] leading-none">
            {mainTemp}
          </span>
        </span>

        <span className="inline-flex flex-wrap items-baseline gap-x-1.5 text-xs text-[var(--ink-secondary)] font-medium">
          <span>{conditionLabel}</span>
          {matchedHourText && (
            <>
              <span aria-hidden="true" className="text-[var(--ink-faint)]">
                ·
              </span>
              <span className="font-numeric text-[var(--ink-muted)]">
                {matchedHourText}
              </span>
            </>
          )}
        </span>

        {updatedTime && (
          <span className="ms-auto font-numeric text-[11px] text-[var(--ink-muted)] whitespace-nowrap">
            {t('weather.updatedAt', { time: updatedTime })}
          </span>
        )}
      </div>

      {(weather.isHourly && weather.feelsLikeC != null) ||
      weather.precipitationProbability != null ||
      weather.windSpeedKmh != null ? (
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--ink-muted)]">
          {weather.isHourly && weather.feelsLikeC != null && (
            <span className="inline-flex items-center gap-1">
              <span>{t('weather.feelsLikeLabel')}</span>
              <span className="font-numeric">
                {formatTemperature(weather.feelsLikeC, tempUnit)}
              </span>
            </span>
          )}

          {weather.precipitationProbability != null && (
            <span
              className={`inline-flex items-center gap-1 ${
                showPrecip ? 'text-[var(--walk-ink)] font-medium' : ''
              }`}
            >
              <Droplets
                className="h-3 w-3 shrink-0"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span className="font-numeric">
                {Math.round(weather.precipitationProbability)}%
              </span>
              <span>{t('weather.precipShort')}</span>
            </span>
          )}

          {weather.windSpeedKmh != null && (
            <span className="inline-flex items-center gap-1">
              <Wind
                className="h-3 w-3 shrink-0"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>{t('weather.windLabel')}</span>
              <span className="font-numeric">
                {formatWindSpeed(weather.windSpeedKmh, distanceUnit)}
              </span>
            </span>
          )}
        </div>
      ) : null}
    </InsetPanel>
  );
}
