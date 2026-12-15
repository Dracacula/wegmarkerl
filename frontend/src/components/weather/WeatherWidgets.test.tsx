import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import '@/i18n';
import {
  DayWeatherStrip,
  DayWeatherToggle,
  StopWeatherBadge,
  StopWeatherDetail,
  WeatherConditionIcon,
} from './WeatherWidgets';
import type {
  DayWeatherSummaryDto,
  StopWeatherDto,
  WeatherCondition,
} from '@/lib/types';

const ALL_CONDITIONS: WeatherCondition[] = [
  'Clear',
  'PartlyCloudy',
  'Cloudy',
  'Fog',
  'Drizzle',
  'Rain',
  'HeavyRain',
  'Snow',
  'Thunderstorm',
];

const SAMPLE_SUMMARY: DayWeatherSummaryDto = {
  condition: 'PartlyCloudy',
  tempMinC: 12.1,
  tempMaxC: 21.4,
  precipitationProbability: 25,
  windSpeedKmh: 14,
  locationLabel: 'Stephansdom',
  slots: [
    { hour: 6, temperatureC: 12.4, feelsLikeC: 11.8, condition: 'Cloudy', precipitationProbability: 15, windSpeedKmh: 10 },
    { hour: 9, temperatureC: 15.8, feelsLikeC: 15.2, condition: 'PartlyCloudy', precipitationProbability: 10, windSpeedKmh: 11 },
    { hour: 12, temperatureC: 20.1, feelsLikeC: 19.8, condition: 'Clear', precipitationProbability: 29, windSpeedKmh: 13 },
    { hour: 15, temperatureC: 21.4, feelsLikeC: 20.9, condition: 'PartlyCloudy', precipitationProbability: 30, windSpeedKmh: 14 },
    { hour: 18, temperatureC: 17.6, feelsLikeC: 16.9, condition: 'Rain', precipitationProbability: 65, windSpeedKmh: 18 },
    { hour: 21, temperatureC: 14.2, feelsLikeC: 13.1, condition: 'Drizzle', precipitationProbability: 45, windSpeedKmh: 15 },
  ],
};

function ExpandableDayHeaderHarness({ fetchedAt }: { fetchedAt?: string }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div>
      <DayWeatherToggle
        summary={SAMPLE_SUMMARY}
        tempUnit="c"
        expanded={expanded}
        controlsId="strip-1"
        onToggle={() => setExpanded((prev) => !prev)}
      />
      {expanded && (
        <DayWeatherStrip
          id="strip-1"
          summary={SAMPLE_SUMMARY}
          tempUnit="c"
          fetchedAt={fetchedAt}
        />
      )}
    </div>
  );
}

describe('WeatherConditionIcon', () => {
  it('renders an SVG with strokeWidth 1.75 for all 9 canonical conditions', () => {
    for (const condition of ALL_CONDITIONS) {
      const { container, unmount } = render(
        <WeatherConditionIcon condition={condition} />
      );
      const svg = container.querySelector('svg');
      expect(svg, `Missing SVG for ${condition}`).toBeTruthy();
      expect(svg?.getAttribute('stroke-width')).toBe('1.75');
      unmount();
    }
  });
});

describe('StopWeatherBadge', () => {
  const clearHourly: StopWeatherDto = {
    isHourly: true,
    matchedHour: 10,
    temperatureC: 18.2,
    tempMinC: 12.1,
    tempMaxC: 21.4,
    feelsLikeC: 17.5,
    condition: 'Clear',
    precipitationProbability: 25,
    windSpeedKmh: 12,
  };

  it('shows hourly temperature and hides precip when below 30%', () => {
    render(<StopWeatherBadge weather={clearHourly} tempUnit="c" />);
    expect(screen.getByText('18°')).toBeInTheDocument();
    expect(screen.queryByText(/25%/)).toBeNull();
  });

  it('converts temperature to Fahrenheit when unit is f', () => {
    render(<StopWeatherBadge weather={clearHourly} tempUnit="f" />);
    expect(screen.getByText('65°')).toBeInTheDocument();
  });

  it('shows daily min/max range when stop has no StartTime (isHourly = false)', () => {
    render(
      <StopWeatherBadge
        weather={{ ...clearHourly, isHourly: false, matchedHour: null }}
        tempUnit="c"
      />
    );
    expect(screen.getByText('12°/21°')).toBeInTheDocument();
  });

  it('highlights precip percentage in --walk-ink when precipitationProbability >= 30%', () => {
    const rainyStop: StopWeatherDto = {
      ...clearHourly,
      condition: 'Rain',
      temperatureC: 15.2,
      precipitationProbability: 70,
    };
    const { container } = render(
      <StopWeatherBadge weather={rainyStop} tempUnit="c" />
    );
    expect(screen.getByText('15°')).toBeInTheDocument();
    const precip = screen.getByText('· 70%');
    expect(precip).toBeInTheDocument();
    expect(precip.className).toContain('--walk-ink');
    expect(container.querySelector('svg')?.getAttribute('class')).toContain(
      '--walk-ink'
    );
  });
});

describe('DayWeatherToggle & DayWeatherStrip', () => {
  it('expands and collapses the 6-slot responsive 3h forecast strip', () => {
    render(<ExpandableDayHeaderHarness />);

    const toggle = screen.getByRole('button');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveAttribute('aria-controls', 'strip-1');
    expect(toggle).toHaveTextContent('12°/21°');
    expect(screen.queryByText('06:00')).toBeNull();

    fireEvent.click(toggle);

    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const strip = document.getElementById('strip-1');
    expect(strip).toBeTruthy();
    expect(strip?.innerHTML).toContain('grid-cols-3 sm:grid-cols-6');

    for (const hr of ['06:00', '09:00', '12:00', '15:00', '18:00', '21:00']) {
      expect(screen.getByText(hr)).toBeInTheDocument();
    }

    // Precip threshold: 29% hidden, 30%/65%/45% visible
    expect(screen.queryByText('29%')).toBeNull();
    expect(screen.getByText('30%')).toBeInTheDocument();
    expect(screen.getByText('65%')).toBeInTheDocument();
    expect(screen.getByText('45%')).toBeInTheDocument();
  });

  it('shows a stale timestamp only when fetchedAt is older than 3 hours', () => {
    const staleTimestamp = new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString();
    render(<ExpandableDayHeaderHarness fetchedAt={staleTimestamp} />);
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByText(/Updated|Stand/)).toBeInTheDocument();
  });

  it('renders a static summary pill without toggle button when slots are empty', () => {
    render(
      <DayWeatherToggle
        summary={{ ...SAMPLE_SUMMARY, slots: [] }}
        tempUnit="c"
        expanded={false}
        controlsId="strip-empty"
        onToggle={() => {}}
      />
    );
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText('12°/21°')).toBeInTheDocument();
  });
});

describe('StopWeatherDetail', () => {
  const rainyStop: StopWeatherDto = {
    isHourly: true,
    matchedHour: 14,
    temperatureC: 15.2,
    tempMinC: 12.1,
    tempMaxC: 21.4,
    feelsLikeC: 13.4,
    condition: 'Rain',
    precipitationProbability: 70,
    windSpeedKmh: 18,
  };

  it('renders hourly condition, matched hour, feels-like, precip %, and wind in km/h or mph', () => {
    const { rerender } = render(
      <StopWeatherDetail
        weather={rainyStop}
        tempUnit="c"
        distanceUnit="km"
        fetchedAt={new Date().toISOString()}
      />
    );
    expect(screen.getByText('15°')).toBeInTheDocument();
    expect(screen.getByText('14:00')).toBeInTheDocument();
    expect(screen.getByText('13°')).toBeInTheDocument();
    expect(screen.getByText('70%')).toBeInTheDocument();
    expect(screen.getByText('18 km/h')).toBeInTheDocument();
    expect(screen.queryByText(/Updated|Stand/)).toBeNull();

    rerender(
      <StopWeatherDetail
        weather={rainyStop}
        tempUnit="f"
        distanceUnit="mi"
        fetchedAt={new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString()}
      />
    );
    expect(screen.getByText('59°')).toBeInTheDocument();
    expect(screen.getByText('56°')).toBeInTheDocument();
    expect(screen.getByText('11 mph')).toBeInTheDocument();
    expect(screen.getByText(/Updated|Stand/)).toBeInTheDocument();
  });

  it('renders daily range and omits feels-like when stop has no StartTime', () => {
    render(
      <StopWeatherDetail
        weather={{ ...rainyStop, isHourly: false, matchedHour: null }}
        tempUnit="c"
        distanceUnit="km"
      />
    );
    expect(screen.getByText('12° / 21°')).toBeInTheDocument();
    expect(screen.queryByText(/Feels like|Gefühlt/)).toBeNull();
  });

  it('omits nullable feels-like, precip, and wind fields instead of rendering zeros', () => {
    render(
      <StopWeatherDetail
        weather={{
          ...rainyStop,
          feelsLikeC: null,
          precipitationProbability: null,
          windSpeedKmh: null,
        }}
        tempUnit="c"
        distanceUnit="km"
      />
    );
    expect(screen.getByText('15°')).toBeInTheDocument();
    expect(screen.queryByText(/Feels like|Gefühlt/)).toBeNull();
    expect(screen.queryByText(/0%/)).toBeNull();
    expect(screen.queryByText(/0 km\/h/)).toBeNull();
  });
});
