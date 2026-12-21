import { beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { setAppLocale } from '@/i18n';
import type { StripItem, TabItem } from '../domain/bookNavigation';
import type { PageTools } from '../edit/PageFlagMenu';
import { PageNav } from './PageNav';

beforeAll(() => setAppLocale('en'));

const items: StripItem[] = [
  { key: 't:op', kind: 'opener', dayNumber: null, page: 3, upcoming: false, index: 3 },
  { key: 't:d1', kind: 'day', dayNumber: 1, page: 4, upcoming: false, index: 4 },
  { key: 't:d2', kind: 'day', dayNumber: 2, page: 5, upcoming: true, index: 5 },
];
const chapters: TabItem[] = [
  { key: 'contents', kind: 'contents', label: 'Contents', active: false },
  { key: 'a', kind: 'chapter', tripId: 'a', label: 'Trip A', active: true },
  { key: 'b', kind: 'chapter', tripId: 'b', label: 'Trip B', active: false },
] as TabItem[];

function tools(can: Partial<PageTools['flag']['can']> = {}, kind: 'opener' | 'day' = 'day'): PageTools {
  return {
    flag: {
      page: { id: 'd1', kind, arrangedBy: 'auto', elements: [] },
      number: 4,
      trip: { tripId: 'a' },
      fillMode: 'autopilot',
      can: { arrangeAgain: true, duplicate: true, moveEarlier: true, moveLater: true, ...can },
    } as unknown as PageTools['flag'],
    actions: { changeLayout: vi.fn(), arrangeAgain: vi.fn(), duplicate: vi.fn(), move: vi.fn(), remove: vi.fn(), fillMode: vi.fn() },
    add: <button type="button" data-testid="add-page-sheet">Add</button>,
  };
}

function setup(props: Partial<React.ComponentProps<typeof PageNav>> = {}) {
  const onJump = vi.fn();
  const onContents = vi.fn();
  const onSelectChapter = vi.fn();
  const view = render(
    <PageNav
      items={items}
      currentKey="t:d1"
      onJump={onJump}
      title="Trip A"
      subtitle="Chapter 1 of 2"
      book={{ onContents, chapters, onSelectChapter }}
      {...props}
    />
  );
  return { onJump, onContents, onSelectChapter, ...view };
}

describe('page counter', () => {
  it('names the position of the current page among the chapter pages', () => {
    setup({ currentKey: 't:op' });
    expect(screen.getByTestId('page-counter')).toHaveTextContent('1/3');
    expect(screen.getByTestId('page-counter')).toHaveAccessibleName('Page 1 of 3, open pages');
  });

  it('counts a day page by its place in the strip, not its day number', () => {
    setup({ currentKey: 't:d2' });
    expect(screen.getByTestId('page-counter')).toHaveTextContent('3/3');
  });

  it('shows a list icon instead of numbers on a page outside any chapter', () => {
    setup({ items: [], currentKey: 'contents-0' });
    const counter = screen.getByTestId('page-counter');
    expect(counter.textContent).toBe('');
    expect(counter.querySelector('svg')).not.toBeNull();
    expect(counter).toHaveAccessibleName('Pages');
  });
});

describe('page sheet', () => {
  it('opens from the counter with the chapter title and place, and marks the current page', () => {
    setup();
    fireEvent.click(screen.getByTestId('page-counter'));
    const sheet = screen.getByRole('dialog');
    expect(within(sheet).getByText('Trip A')).toBeInTheDocument();
    expect(within(sheet).getByText('Chapter 1 of 2')).toBeInTheDocument();
    const rail = within(sheet).getAllByTestId('page-rail-item');
    expect(rail.map((item) => item.getAttribute('aria-label'))).toEqual(['Chapter opener', 'Day 1', 'Day 2']);
    expect(rail[1]).toHaveAttribute('aria-current', 'page');
    expect(rail[0]).not.toHaveAttribute('aria-current');
  });

  it('jumps to the tapped page and closes', async () => {
    const { onJump } = setup();
    fireEvent.click(screen.getByTestId('page-counter'));
    fireEvent.click(within(screen.getByRole('dialog')).getAllByTestId('page-rail-item')[2]);
    expect(onJump).toHaveBeenCalledWith(5);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('Escape closes it and focus returns to the counter', async () => {
    setup();
    const counter = screen.getByTestId('page-counter');
    counter.focus();
    fireEvent.click(counter);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(counter).toHaveFocus();
  });

  it('has no page actions while reading or in the viewer', () => {
    setup();
    fireEvent.click(screen.getByTestId('page-counter'));
    const sheet = within(screen.getByRole('dialog'));
    expect(sheet.queryByTestId('add-page-sheet')).toBeNull();
    expect(sheet.queryByTestId('page-move-earlier')).toBeNull();
    expect(sheet.queryByTestId('page-delete')).toBeNull();
  });

  it('the viewer sheet has the rail only: no Contents or Chapters rows', () => {
    setup({ book: undefined });
    fireEvent.click(screen.getByTestId('page-counter'));
    const sheet = within(screen.getByRole('dialog'));
    expect(sheet.getAllByTestId('page-rail-item')).toHaveLength(3);
    expect(sheet.queryByTestId('page-sheet-contents')).toBeNull();
    expect(sheet.queryByTestId('page-sheet-chapters')).toBeNull();
  });

  it('Contents jumps to the contents page', async () => {
    const { onContents } = setup();
    fireEvent.click(screen.getByTestId('page-counter'));
    fireEvent.click(screen.getByTestId('page-sheet-contents'));
    expect(onContents).toHaveBeenCalledOnce();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('Chapters shows the count, lists the chapters and opens the one chosen', async () => {
    const { onSelectChapter } = setup();
    fireEvent.click(screen.getByTestId('page-counter'));
    expect(screen.getByTestId('page-sheet-chapters')).toHaveTextContent('1/2');
    fireEvent.click(screen.getByTestId('page-sheet-chapters'));
    const list = within(screen.getByRole('dialog'));
    expect(list.getAllByTestId('phone-chapter').map((row) => row.textContent)).toEqual(['Contents', 'Trip A', 'Trip B']);
    fireEvent.click(list.getByRole('button', { name: 'Trip B' }));
    expect(onSelectChapter).toHaveBeenCalledWith(chapters[2]);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('the chapter list goes back to the pages', () => {
    setup();
    fireEvent.click(screen.getByTestId('page-counter'));
    fireEvent.click(screen.getByTestId('page-sheet-chapters'));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getAllByTestId('page-rail-item')).toHaveLength(3);
  });
});

describe('page sheet while designing', () => {
  it('ends the rail with the add button and offers Earlier, Later and Delete', () => {
    const page = tools();
    setup({ tools: page });
    fireEvent.click(screen.getByTestId('page-counter'));
    const sheet = within(screen.getByRole('dialog'));
    expect(sheet.getByTestId('add-page-sheet')).toBeInTheDocument();
    fireEvent.click(sheet.getByTestId('page-move-later'));
    expect(page.actions.move).toHaveBeenCalledWith('d1', 1);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('disables Earlier on the first movable page and keeps Later enabled', () => {
    setup({ tools: tools({ moveEarlier: false }) });
    fireEvent.click(screen.getByTestId('page-counter'));
    expect(screen.getByTestId('page-move-earlier')).toBeDisabled();
    expect(screen.getByTestId('page-move-later')).toBeEnabled();
  });

  it('Delete asks the page actions and closes the sheet for the confirm dialog', async () => {
    const page = tools();
    setup({ tools: page });
    fireEvent.click(screen.getByTestId('page-counter'));
    fireEvent.click(screen.getByTestId('page-delete'));
    expect(page.actions.remove).toHaveBeenCalledWith('d1');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('keeps the page menu actions as rows below the buttons: layout, arrange again, duplicate', () => {
    const page = tools();
    setup({ tools: page });
    fireEvent.click(screen.getByTestId('page-counter'));
    const sheet = within(screen.getByRole('dialog'));
    fireEvent.click(sheet.getByTestId('page-change-layout'));
    expect(page.actions.changeLayout).toHaveBeenCalledWith('d1');
  });

  it('hides Arrange again when it cannot apply and disables Duplicate at the page limit', () => {
    setup({ tools: tools({ arrangeAgain: false, duplicate: false }) });
    fireEvent.click(screen.getByTestId('page-counter'));
    expect(screen.queryByTestId('page-arrange-again')).toBeNull();
    expect(screen.getByTestId('page-duplicate')).toBeDisabled();
  });

  it('the opener offers only its fill mode, with no move or delete', () => {
    const page = tools({}, 'opener');
    setup({ tools: page, currentKey: 't:op' });
    fireEvent.click(screen.getByTestId('page-counter'));
    const sheet = within(screen.getByRole('dialog'));
    expect(sheet.queryByTestId('page-move-later')).toBeNull();
    expect(sheet.queryByTestId('page-delete')).toBeNull();
    fireEvent.click(sheet.getByTestId('page-fill-mode'));
    expect(page.actions.fillMode).toHaveBeenCalledOnce();
  });
});

describe('chapter list request', () => {
  it('opens the sheet on the chapter list when the request count rises, and not before', () => {
    const { rerender } = setup({ chapterListRequest: 0 });
    expect(screen.queryByRole('dialog')).toBeNull();
    rerender(
      <PageNav items={items} currentKey="t:d1" onJump={vi.fn()} title="Trip A" book={{ onContents: vi.fn(), chapters, onSelectChapter: vi.fn() }} chapterListRequest={1} />
    );
    expect(within(screen.getByRole('dialog')).getAllByTestId('phone-chapter').length).toBe(chapters.length);
  });
});
