import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { setAppLocale } from '@/i18n';
import type { JournalTripDto } from '@/lib/types';
import { restoreTextLayout, stubTextLayout } from '../../noteLayout.testutil';
import type { JournalElement } from '../../domain/chapterDocument';
import { BookActionsContext } from '../BookActionsContext';
import { ElementLayer } from '../ElementLayer';
import type { StageMode } from '../PageRenderContext';

const openElement = vi.fn();
let stub: ReturnType<typeof stubTextLayout>;

function draw(count: number, { mode = 'read', ...extra }: { mode?: StageMode; scrollable?: boolean } = {}) {
  const stops = Array.from({ length: count }, (_, i) => ({ stopId: `s${i}`, dayId: 'd1', dayNumber: 1, title: `Stop ${i + 1}`, categoryName: null, countryCode: 'AT', startTime: null }));
  const trip = { tripId: 't', days: [{ dayId: 'd1', date: '2026-06-14', dayNumber: 1 }], stops, countries: [] } as unknown as JournalTripDto;
  const element = { id: 'st', type: 'stops', scope: 'all', x: 0, y: 0, w: 80, h: 80, rotation: 0, zIndex: 1, ...extra } as unknown as JournalElement;
  render(
    <BookActionsContext.Provider value={{ openLightbox: vi.fn(), openElement }}>
      <ElementLayer elements={[element]} trip={trip} today="2026-06-15" mode={mode} />
    </BookActionsContext.Provider>
  );
  return screen.getByTestId('book-stops-st');
}
const readable = (list: HTMLElement) => [...list.querySelectorAll<HTMLElement>('li')].filter((row) => !row.classList.contains('invisible')).length;
const more = (list: HTMLElement) => list.querySelector<HTMLElement>('[data-fit-more]')!;
const scroller = (list: HTMLElement) => list.querySelector<HTMLElement>('[data-fit-scroll]')!;
const openButtons = () => screen.queryAllByRole('button', { name: 'Show everything' });

function scrollTo(el: HTMLElement, top: number) {
  act(() => {
    el.scrollTop = top;
    fireEvent.scroll(el);
  });
}

beforeEach(async () => {
  await setAppLocale('en');
  stub = stubTextLayout();
  stub.layout.room = 95;
});
afterEach(() => {
  cleanup();
  openElement.mockClear();
  restoreTextLayout();
});

describe('a list of stops', () => {
  it('shows every stop there is room for', () => {
    stub.layout.room = 1000;
    const list = draw(20);
    expect(readable(list)).toBe(20);
    expect(list.textContent).not.toMatch(/more/);
    expect(openButtons()).toEqual([]);
  });

  it('shows whole rows and says how many are left', () => {
    const list = draw(20);
    expect(readable(list)).toBe(3);
    expect(more(list)).toHaveTextContent('+17 more');
  });

  it('says it in German too', async () => {
    await setAppLocale('de');
    expect(more(draw(20))).toHaveTextContent('+17 weitere');
  });

  it('follows its box', () => {
    const list = draw(20);
    stub.layout.room = 145;
    stub.resize();
    expect(readable(list)).toBe(5);
    expect(more(list)).toHaveTextContent('+15 more');
  });

  it('counts every stop of a long trip without drawing them all', () => {
    const list = draw(420);
    expect(more(list)).toHaveTextContent('+417 more');
    expect(list.querySelectorAll('li').length).toBeLessThan(100);
  });

  it('opens in full on a tap, and not while designing', () => {
    draw(20);
    const [button] = openButtons();
    expect(button).toHaveAttribute('data-turn-through', 'true');
    fireEvent.click(button);
    expect(openElement).toHaveBeenCalledWith(expect.objectContaining({ element: expect.objectContaining({ id: 'st' }) }), button);
    cleanup();
    draw(20, { mode: 'design' });
    expect(openButtons()).toEqual([]);
  });
});

describe('a scrollable list of stops', () => {
  it('looks the same at rest and holds every stop', () => {
    const list = draw(20, { scrollable: true });
    expect(more(list)).toHaveTextContent('+17 more');
    expect(readable(list)).toBe(20);
    expect(scroller(list)).toHaveAttribute('data-fit-scroll', 'live');
  });

  it('counts down while it scrolls, and the line leaves at the end', () => {
    const list = draw(20, { scrollable: true });
    scrollTo(scroller(list), 50);
    expect(more(list)).toHaveTextContent('+15 more');
    scrollTo(scroller(list), 20 * 25 - 5 - 90);
    expect(more(list)).toHaveAttribute('aria-hidden', 'true');
  });

  it('is one tab stop that opens in full', () => {
    draw(20, { scrollable: true });
    const buttons = openButtons();
    expect(buttons).toHaveLength(1);
    fireEvent.click(buttons[0]);
    expect(openElement).toHaveBeenCalledTimes(1);
  });

  it('gives the focus back to that button after a tap beside the list', () => {
    const list = draw(20, { scrollable: true });
    fireEvent.click(list.parentElement!.querySelector('[data-read-under]')!);
    expect(openElement).toHaveBeenCalledWith(expect.anything(), openButtons()[0]);
  });

  it('does not scroll without room for a single stop, and still opens in full', () => {
    stub.layout.room = 20;
    const list = draw(20, { scrollable: true });
    expect(more(list)).toHaveTextContent('+20 more');
    expect(scroller(list)).toHaveAttribute('data-fit-scroll', 'still');
    expect(openButtons()).toHaveLength(1);
    stub.layout.room = 95;
    stub.resize();
    expect(scroller(list)).toHaveAttribute('data-fit-scroll', 'live');
    expect(openButtons()).toHaveLength(1);
  });

  it('keeps the page keys for itself', () => {
    const list = draw(20, { scrollable: true });
    expect(fireEvent.keyDown(openButtons()[0], { key: 'PageDown' })).toBe(false);
    expect(scroller(list).scrollTop).toBeGreaterThan(0);
    expect(fireEvent.keyDown(openButtons()[0], { key: 'ArrowRight' })).toBe(true);
  });

  it('does not scroll while designing', () => {
    expect(scroller(draw(20, { scrollable: true, mode: 'design' }))).toHaveAttribute('data-fit-scroll', 'still');
  });

  it('does not scroll when everything fits', () => {
    stub.layout.room = 1000;
    const list = draw(20, { scrollable: true });
    expect(scroller(list)).toHaveAttribute('data-fit-scroll', 'still');
    expect(list.textContent).not.toMatch(/more/);
  });

  it('scrolls on a share link too', () => {
    expect(scroller(draw(20, { scrollable: true, mode: 'share' }))).toHaveAttribute('data-fit-scroll', 'live');
  });
});
