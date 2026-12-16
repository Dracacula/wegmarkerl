import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DayHeader } from './DayHeader';

describe('DayHeader', () => {
  it('renders full-width title above date/stops metadata and trailing controls', () => {
    render(
      <DayHeader
        title="Day 3: Innsbruck → Bregenz → Vaduz (Cross-Border)"
        dateLabel="Sat 19 Dec"
        stopsLabel="4 stops"
        weatherToggle={<button type="button">5°/11°</button>}
        actions={<button type="button">Recalculate</button>}
        layoutToggle={<div role="radiogroup" aria-label="View" />}
      />
    );

    const heading = screen.getByRole('heading', {
      name: 'Day 3: Innsbruck → Bregenz → Vaduz (Cross-Border)',
    });
    expect(heading).toBeTruthy();
    expect(screen.getByText('Sat 19 Dec')).toBeTruthy();
    expect(screen.getByText('4 stops')).toBeTruthy();
    expect(screen.getByRole('button', { name: '5°/11°' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Recalculate' })).toBeTruthy();
    expect(screen.getByRole('radiogroup', { name: 'View' })).toBeTruthy();
  });

  it('omits date and controls row slot cleanly when not provided', () => {
    render(<DayHeader title="Day 1" stopsLabel="0 stops" />);
    expect(screen.getByRole('heading', { name: 'Day 1' })).toBeTruthy();
    expect(screen.getByText('0 stops')).toBeTruthy();
  });

  it('renders optional statusBar row only when provided', () => {
    const { rerender } = render(<DayHeader title="Day 1" stopsLabel="2 stops" />);
    expect(screen.queryByTestId('status-bar')).toBeNull();

    rerender(
      <DayHeader
        title="Day 1"
        stopsLabel="2 stops"
        statusBar={<div data-testid="status-bar">1 time conflict</div>}
      />
    );
    expect(screen.getByTestId('status-bar')).toHaveTextContent('1 time conflict');
  });
});
