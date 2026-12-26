import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { setAppLocale } from '@/i18n';
import type { JournalTripDto } from '@/lib/types';
import { restoreTextLayout, stubTextLayout } from '../../noteLayout.testutil';
import type { JournalElement } from '../../domain/chapterDocument';
import { BookActionsContext } from '../BookActionsContext';
import { ElementLayer } from '../ElementLayer';
import type { StageMode } from '../PageRenderContext';

const trip = { tripId: 't', startDate: '2026-06-10', days: [], stops: [], countries: [] } as unknown as JournalTripDto;
const openElement = vi.fn();
const openNote = vi.fn();
const onPatch = vi.fn();
let stub: ReturnType<typeof stubTextLayout>;

function draw(fields: Record<string, unknown>, mode: StageMode = 'read') {
  const element = { id: 'e1', x: 0, y: 0, w: 80, h: 40, rotation: 0, zIndex: 1, ...fields } as unknown as JournalElement;
  render(
    <BookActionsContext.Provider value={{ openLightbox: vi.fn(), openElement, openNote }}>
      <ElementLayer elements={[element]} trip={trip} today="2026-06-15" mode={mode} onPatchElement={onPatch} />
    </BookActionsContext.Provider>
  );
  return screen.getByTestId('book-element-e1');
}
const more = (el: HTMLElement) => el.querySelector<HTMLElement>('[data-fit-more]')!;
const scroller = (el: HTMLElement) => el.querySelector<HTMLElement>('[data-fit-scroll]')!;
const lines = (count: number) => 'x'.repeat(20 * count);

beforeAll(() => setAppLocale('en'));
beforeEach(() => {
  stub = stubTextLayout();
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  restoreTextLayout();
});

describe.each([
  { type: 'quote', extra: { attribution: 'Mara' }, open: openElement, name: 'Show everything' },
  { type: 'note', extra: { fontScale: 1 }, open: openNote, name: 'Read the whole note' },
])('a long $type', ({ type, extra, open, name }) => {
  it('ends on a whole line and says how many lines are left', () => {
    const el = draw({ type, text: lines(10), ...extra });
    expect(el.querySelector<HTMLElement>('[data-clamp-text]')!.style.getPropertyValue('-webkit-line-clamp')).toBe('2');
    expect(more(el)).toHaveTextContent('+8 more lines');
  });

  it('has no count when it fits', () => {
    const el = draw({ type, text: lines(3), ...extra });
    expect(el.textContent).not.toMatch(/more line/);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('opens in full on a tap', () => {
    draw({ type, text: lines(10), ...extra });
    fireEvent.click(screen.getByRole('button', { name }));
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('scrolls when it is switched on, with the whole text in it', () => {
    const el = draw({ type, text: lines(10), scrollable: true, ...extra });
    expect(scroller(el)).toHaveAttribute('data-fit-scroll', 'live');
    expect(el.querySelector<HTMLElement>('[data-clamp-text]')!.style.getPropertyValue('-webkit-line-clamp')).toBe('');
    expect(more(el)).toHaveTextContent('+8 more lines');
    expect(screen.getAllByRole('button', { name })).toHaveLength(1);
  });
});

it('a scrollable text without room for a single line still opens in full', () => {
  stub.layout.room = 10;
  draw({ type: 'quote', text: lines(10), attribution: 'Mara', scrollable: true });
  fireEvent.click(screen.getByRole('button', { name: 'Show everything' }));
  expect(openElement).toHaveBeenCalledTimes(1);
});

it('a scrollable note is not marked as cut off while designing, because readers can scroll it', () => {
  draw({ type: 'note', text: lines(10), fontScale: 1, scrollable: true }, 'design');
  expect(screen.queryByTestId('book-note-cut-e1')).toBeNull();
});

describe('a long checklist', () => {
  const items = Array.from({ length: 12 }, (_, i) => ({ id: `i${i}`, text: `Item ${i + 1}`, checked: false }));

  it('shows whole rows and says how many are left', () => {
    stub.layout.room = 95;
    const el = draw({ type: 'checklist', items });
    expect(more(el)).toHaveTextContent('+9 more');
    expect(el.querySelectorAll('[data-fit-row]:not(.invisible)')).toHaveLength(3);
  });

  it('still ticks a box, and opens in full next to it', () => {
    stub.layout.room = 95;
    draw({ type: 'checklist', items });
    fireEvent.click(screen.getAllByRole('button', { name: 'Mark completed' })[0]);
    expect(onPatch).toHaveBeenCalledTimes(1);
    expect(openElement).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Show everything' }));
    expect(openElement).toHaveBeenCalledTimes(1);
  });

  it('keeps every item in reach of the keyboard while designing, and "Add item" outside the list', () => {
    stub.layout.room = 95;
    const el = draw({ type: 'checklist', items: items.slice(0, 11) }, 'design');
    expect(el.querySelectorAll('[data-fit-row] input')).toHaveLength(11);
    expect(el.querySelector('.invisible [data-fit-row], [data-fit-row].invisible')).toBeNull();
    expect(screen.getByRole('button', { name: 'Add item' }).closest('[data-fit-box]')).toBeNull();
  });
});
