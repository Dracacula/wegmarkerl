import { DndContext } from '@dnd-kit/core';
import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@/i18n';
import type { TripDayDto } from '@/lib/types';
import { TripLayout, type MapSlot, type TripView } from './TripLayout';

const screenSize = vi.hoisted(() => ({ breakpoint: 'phone' }));
vi.mock('@/lib/useBreakpoint', async (original) => ({ ...(await original<object>()), useBreakpoint: () => screenSize.breakpoint }));

const day = (id: string) => ({ id, title: id, kind: 'Day', date: null, stops: [], legs: [] }) as unknown as TripDayDto;
const days = [day('Vienna'), day('Salzburg')];

let slot: MapSlot;
function Page({ startView = 'map' }: { startView?: TripView }) {
  const [view, setView] = useState<TripView>(startView);
  const [dayId, setDayId] = useState('Vienna');
  return (
    <DndContext>
      <TripLayout
        view={view}
        onViewChange={setView}
        layoutMode="split"
        onLayoutModeChange={() => undefined}
        days={days}
        activeDay={days.find((one) => one.id === dayId)}
        activeDayId={dayId}
        onSelectDay={setDayId}
        headerLeading={<button type="button">Trip menu</button>}
        headerTrailing={null}
        renderTimeline={() => <p>timeline</p>}
        renderMap={(options) => {
          slot = options;
          return options.fullscreen ? (
            <button type="button" aria-pressed={options.fullscreen.active} onClick={options.fullscreen.onToggle}>toggle</button>
          ) : (
            <p>map without the button</p>
          );
        }}
        renderTickets={() => <p>tickets</p>}
        renderNotes={() => <p>notes</p>}
      />
      <button type="button" onClick={() => setView('itinerary')}>leave the map</button>
      <button type="button" onClick={() => setView('map')}>back to the map</button>
    </DndContext>
  );
}

const toggle = () => screen.getByRole('button', { name: 'toggle' });
const isFullscreen = () => toggle().getAttribute('aria-pressed') === 'true';
/** Hidden from everybody: not seen, not focusable, not read out. */
const outOfReach = (text: string) => screen.getByText(text).closest('[inert]') !== null;

describe('TripLayout, map in fullscreen on the phone', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
    screenSize.breakpoint = 'phone';
  });
  afterEach(() => vi.restoreAllMocks());

  it('puts the top bar and the navigation out of reach, and keeps the days and the card', () => {
    render(<Page />);
    expect(isFullscreen()).toBe(false);
    expect(outOfReach('Trip menu')).toBe(false);
    expect(outOfReach('Tickets')).toBe(false);

    fireEvent.click(toggle());
    expect(isFullscreen()).toBe(true);
    expect(outOfReach('Trip menu')).toBe(true);
    expect(outOfReach('Tickets')).toBe(true);
    expect(screen.getByTitle('Salzburg').closest('[inert]')).toBeNull();
    expect(screen.getByRole('slider').closest('[inert]')).toBeNull();

    fireEvent.click(toggle());
    expect(outOfReach('Trip menu')).toBe(false);
    expect(outOfReach('Tickets')).toBe(false);
  });

  it('stays on when the day changes', () => {
    render(<Page />);
    fireEvent.click(toggle());
    fireEvent.click(screen.getByTitle('Salzburg'));
    expect(isFullscreen()).toBe(true);
  });

  it('ends on Escape', () => {
    render(<Page />);
    fireEvent.click(toggle());
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(isFullscreen()).toBe(false);
  });

  it('is off again after another tab', () => {
    render(<Page />);
    fireEvent.click(toggle());
    fireEvent.click(screen.getByRole('button', { name: 'leave the map' }));
    expect(outOfReach('Trip menu')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'back to the map' }));
    expect(isFullscreen()).toBe(false);
  });

  it('tells the map what lies on it', () => {
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      if (this.querySelector('header')) return 52;
      if (this.querySelector('nav')) return 56;
      return this.querySelector('[title="Vienna"]') ? 49 : 0;
    });
    render(<Page />);
    expect(slot.covered).toEqual({ top: 52 + 49, bottom: 56 + 96 });
    fireEvent.click(toggle());
    expect(slot.covered).toEqual({ top: 49, bottom: 96 });
  });

  it.each(['tablet', 'desktop'])('leaves the map on a %s to itself', (breakpoint) => {
    screenSize.breakpoint = breakpoint;
    render(<Page />);
    expect(slot.fullscreen).toBeUndefined();
    expect(slot.covered).toBeUndefined();
  });
});
