import { fireEvent, render, screen } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { MARKER_FADE_MS } from '../config/markers';
import { BOOK_FRAME, BOOK_LAYERS, BOOK_SCALE_VAR, RIBBON } from '../config/shell';
import { PAGE_H, PAGE_W } from '../config/stage';
import { TodayRibbon, type TodayRibbonProps } from './TodayRibbon';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string, values?: Record<string, unknown>) => `${key}:${Object.values(values ?? {}).join(',')}` }),
}));

// jsdom has no PointerEvent; this one carries the coordinates and pointerId through.
beforeAll(() => {
  if (typeof globalThis.PointerEvent !== 'undefined') return;
  class TestPointerEvent extends MouseEvent {
    readonly pointerId: number;
    constructor(type: string, params: PointerEventInit = {}) {
      super(type, params);
      this.pointerId = params.pointerId ?? 0;
    }
  }
  Object.defineProperty(globalThis, 'PointerEvent', { configurable: true, writable: true, value: TestPointerEvent });
});

const props = (extra: Partial<TodayRibbonProps> = {}): TodayRibbonProps => ({
  placement: 'spread',
  date: 'Mon, Jun 15',
  day: { kind: 'today', number: 3 },
  design: false,
  selected: false,
  turning: false,
  onOpen: vi.fn(),
  onSelect: vi.fn(),
  onMove: vi.fn(),
  ...extra,
});

const strip = () => screen.getByTestId('today-ribbon-strip');
const press = (node: Element, type: 'pointerDown' | 'pointerMove' | 'pointerUp' | 'pointerCancel', clientX: number) =>
  fireEvent[type](node, { pointerId: 1, button: 0, clientX, clientY: 0 });

describe('TodayRibbon on the desk', () => {
  it('runs from above the top edge to below the bottom edge, resting beside the spine', () => {
    render(<TodayRibbon {...props()} />);
    expect(parseFloat(strip().style.left)).toBeCloseTo(BOOK_FRAME.margin + PAGE_W + RIBBON.restPx, 1);
    expect(strip().style.top).toBe(`${BOOK_FRAME.margin - RIBBON.rise}px`);
    expect(strip().style.height).toBe(`${RIBBON.rise + PAGE_H + RIBBON.drop}px`);
    expect(strip().style.width).toBe(`${RIBBON.w}px`);
    expect(strip().style.zIndex).toBe(String(BOOK_LAYERS.todayRibbon));
  });

  it('sits on the single page of the closed cover', () => {
    render(<TodayRibbon {...props({ placement: 'cover', x: -40 })} />);
    expect(parseFloat(strip().style.left)).toBeCloseTo(BOOK_FRAME.margin + PAGE_W * 0.6, 1);
  });

  it('in read mode takes a press on the head and the tail only', () => {
    const onOpen = vi.fn();
    render(<TodayRibbon {...props({ onOpen })} />);
    expect(strip().className).toContain('pointer-events-none');
    const head = screen.getByTestId('today-ribbon-head');
    const tail = screen.getByTestId('today-ribbon');
    for (const end of [head, tail]) {
      expect(end.tagName).toBe('BUTTON');
      expect(end).toHaveAccessibleName('book.ribbon.goToToday:Mon, Jun 15');
      fireEvent.click(end);
    }
    expect(tail.style.height).toBe(`${RIBBON.tailHit}px`);
    expect(head.style.height).toBe(`${RIBBON.headHit}px`);
    expect(onOpen).toHaveBeenCalledTimes(2);
  });

  it.each([
    [{ kind: 'today', number: 3 }, 'book.ribbon.tip.todayDay:3', 'book.ribbon.goToToday'],
    [{ kind: 'latest', number: 5 }, 'book.ribbon.tip.latestDay:5', 'book.ribbon.goToLatest'],
    [{ kind: 'first', number: 1 }, 'book.ribbon.tip.first:', 'book.ribbon.goToFirst'],
    [{ kind: 'today' }, 'book.ribbon.tip.today:', 'book.ribbon.goToToday'],
    [{ kind: 'latest' }, 'book.ribbon.tip.latest:', 'book.ribbon.goToLatest'],
  ] as const)('says where it goes: %o', (day, tip, name) => {
    render(<TodayRibbon {...props({ day })} />);
    const tail = screen.getByTestId('today-ribbon');
    expect(tail).toHaveAccessibleName(`${name}:Mon, Jun 15`);
    expect(tail).toHaveAccessibleDescription(tip);
  });

  it('hides while a page turns and fades back with the markers', () => {
    const { rerender } = render(<TodayRibbon {...props({ turning: true })} />);
    expect(strip().style.opacity).toBe('0');
    expect(screen.getByTestId('today-ribbon').style.pointerEvents).toBe('none');
    rerender(<TodayRibbon {...props()} />);
    expect(strip().style.opacity).toBe('1');
    expect(strip().style.transitionDuration).toBe(`${MARKER_FADE_MS}ms`);
  });
});

describe('TodayRibbon while designing', () => {
  const view = (extra: Partial<TodayRibbonProps>) =>
    render(
      <div style={{ [BOOK_SCALE_VAR]: 0.5 } as object}>
        <TodayRibbon {...props({ design: true, ...extra })} />
      </div>
    );

  it('selects on the first press and neither jumps nor moves', () => {
    const [onSelect, onOpen, onMove] = [vi.fn(), vi.fn(), vi.fn()];
    view({ onSelect, onOpen, onMove });
    const ribbon = screen.getByTestId('today-ribbon');
    press(ribbon, 'pointerDown', 100);
    press(ribbon, 'pointerMove', 160);
    press(ribbon, 'pointerUp', 160);
    fireEvent.click(ribbon);
    expect(onSelect).toHaveBeenCalled();
    expect(onMove).not.toHaveBeenCalled();
    expect(onOpen).not.toHaveBeenCalled();
    expect(screen.queryByTestId('ribbon-frame')).toBeNull();
  });

  it('once selected, drags sideways at the book scale and reports one move', () => {
    const onMove = vi.fn();
    view({ selected: true, onMove, x: 20 });
    const ribbon = screen.getByTestId('today-ribbon');
    expect(screen.getByTestId('ribbon-frame')).toBeInTheDocument();
    const start = parseFloat(strip().style.left);
    press(ribbon, 'pointerDown', 100);
    press(ribbon, 'pointerMove', 130);
    press(ribbon, 'pointerMove', 150);
    expect(parseFloat(strip().style.left)).toBeCloseTo(start + 100, 1);
    expect(onMove).not.toHaveBeenCalled();
    press(ribbon, 'pointerUp', 150);
    expect(onMove).toHaveBeenCalledTimes(1);
    expect(onMove.mock.calls[0][0]).toBeCloseTo(20 + (100 / PAGE_W) * 100, 1);
  });

  it('a cancelled drag moves nothing', () => {
    const onMove = vi.fn();
    view({ selected: true, onMove, x: 20 });
    const ribbon = screen.getByTestId('today-ribbon');
    const start = strip().style.left;
    press(ribbon, 'pointerDown', 100);
    press(ribbon, 'pointerMove', 150);
    press(ribbon, 'pointerCancel', 150);
    expect(strip().style.left).toBe(start);
    expect(onMove).not.toHaveBeenCalled();
  });

  it('keeps its presses from the page turn and the other drag controllers', () => {
    const onPointerDown = vi.fn();
    render(
      <div onPointerDown={onPointerDown}>
        <TodayRibbon {...props({ design: true })} />
      </div>
    );
    press(screen.getByTestId('today-ribbon'), 'pointerDown', 0);
    expect(onPointerDown).not.toHaveBeenCalled();
  });
});

describe('TodayRibbon on the phone', () => {
  it('moves head and tail together', () => {
    render(<TodayRibbon {...props({ placement: 'single', x: -40 })} />);
    const left = ((BOOK_FRAME.margin + PAGE_W * 0.6) / (PAGE_W + 2 * BOOK_FRAME.margin)) * 100;
    for (const id of ['today-ribbon-head', 'today-ribbon']) {
      expect(parseFloat((screen.getByTestId(id).parentElement as HTMLElement).style.left)).toBeCloseTo(left, 1);
    }
  });
});
