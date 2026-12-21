import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { setAppLocale } from '@/i18n';
import { defaultBookDocument } from '../domain/bookDocument';
import { CoverFace } from './CoverFace';
import type { BookLeaf } from '../domain/bookSequence';
import type { JournalElement } from '../domain/chapterDocument';
import { FrontMatterLeaf, type FrontMatter } from './FrontMatterLeaf';
import { InsideCover } from './InsideCover';
import { ContentsPage } from './ContentsPage';
import { CONTENTS_ROWS_PER_PAGE } from '../config/stage';
import { rowCapacity } from '../domain/contentsFit';
import { useState } from 'react';
import type { BookEdits } from '../edit/useBookEdits';

beforeEach(() => setAppLocale('en'));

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

describe('CoverFace', () => {
  it('shows the default title and the name line in the chosen foil and linen', () => {
    const book = { ...defaultBookDocument() };
    book.cover = { ...book.cover, foil: 'silver', linen: 'navy', emblem: 'wave' };
    render(<CoverFace book={book} displayName="Mara" photoUrl="/p" />);

    expect(screen.getByTestId('book-cover-title')).toHaveTextContent('My journal');
    expect(screen.getByTestId('book-cover-name')).toHaveTextContent('Mara');
    expect(screen.getByTestId('book-cover-face')).toHaveAttribute('data-foil', 'silver');
    expect(document.querySelector('[data-emblem="wave"]')).not.toBeNull();
  });

  it('draws a photo window when the front is photo and a photo exists', () => {
    render(<CoverFace book={defaultBookDocument()} displayName="Mara" photoUrl="/api/attachments/p1" />);
    expect(screen.getByTestId('book-cover-window').querySelector('img')).toHaveAttribute('src', '/api/attachments/p1');
    expect(screen.queryByTestId('book-cover-label')).toBeNull();
  });

  it('a photo front without a photo reads as the design layout minus the empty window: foil name line, no plate', () => {
    render(<CoverFace book={defaultBookDocument()} displayName="Mara" />);
    expect(screen.getByTestId('book-cover-face')).toHaveAttribute('data-front', 'photo');
    expect(screen.queryByTestId('book-cover-window')).toBeNull();
    expect(screen.queryByTestId('book-cover-label')).toBeNull();
    expect(screen.getByTestId('book-cover-name')).toHaveTextContent('Mara');
  });

  it('a label front without any name is the plain board, not an empty plate', () => {
    const book = defaultBookDocument();
    book.cover = { ...book.cover, front: 'label' };
    render(<CoverFace book={book} displayName="" />);
    expect(screen.queryByTestId('book-cover-label')).toBeNull();
    expect(screen.getByTestId('book-cover-face')).toHaveAttribute('data-front', 'plain');
  });

  it('a photo front without a photo and without a name is the plain board too', () => {
    render(<CoverFace book={defaultBookDocument()} displayName="" />);
    expect(screen.queryByTestId('book-cover-label')).toBeNull();
    expect(screen.queryByTestId('book-cover-window')).toBeNull();
  });

  it('the label plate shows the name line when one is set', () => {
    const book = defaultBookDocument();
    book.cover = { ...book.cover, front: 'label', nameLine: 'Lena' };
    render(<CoverFace book={book} displayName="" />);
    expect(screen.getByTestId('book-cover-label')).toHaveTextContent('Lena');
  });

  it('plain front and no emblem draw neither window nor label nor emblem', () => {
    const book = defaultBookDocument();
    book.cover = { ...book.cover, front: 'plain', emblem: 'none' };
    render(<CoverFace book={book} displayName="Mara" />);
    expect(screen.queryByTestId('book-cover-window')).toBeNull();
    expect(screen.queryByTestId('book-cover-label')).toBeNull();
    expect(document.querySelector('[data-emblem]')).toBeNull();
  });

  it('keeps an 80-character German title inside its box by wrapping and clamping', () => {
    setAppLocale('de');
    const long = 'Mein langes Reisetagebuch über Dolomiten Südtirol Trentino und die vielen Herbstwanderungen'.slice(0, 80);
    const book = defaultBookDocument();
    book.cover = { ...book.cover, title: long, nameLine: 'Mara und Jonas, seit 2021, mit sehr langem Namenszug' };
    render(<CoverFace book={book} displayName="Mara" photoUrl="/p" />);
    const title = screen.getByTestId('book-cover-title');
    expect(title).toHaveTextContent(long);
    expect(title).toHaveStyle({ overflow: 'hidden', overflowWrap: 'anywhere' });
    expect(title.style.getPropertyValue('-webkit-line-clamp') || title.style.webkitLineClamp).toBeTruthy();
    expect(screen.getByTestId('book-cover-name')).toHaveStyle({ overflow: 'hidden' });
  });
});

describe('InsideCover', () => {
  it('the bookplate follows the cover name line, then the display name', () => {
    const book = defaultBookDocument();
    const { rerender } = render(<InsideCover book={book} displayName="Mara" />);
    expect(screen.getByTestId('book-bookplate-name')).toHaveTextContent('Mara');

    book.cover = { ...book.cover, nameLine: 'Mara and Jonas, since 2021' };
    rerender(<InsideCover book={book} displayName="Mara" />);
    expect(screen.getByTestId('book-bookplate-name')).toHaveTextContent('Mara and Jonas, since 2021');
  });

  it('an own wording on the plate wins over the cover', () => {
    const book = defaultBookDocument();
    book.cover = { ...book.cover, nameLine: 'Cover wording' };
    book.bookplate = { ...book.bookplate, nameOverride: 'Plate wording' };
    render(<InsideCover book={book} displayName="Mara" />);
    expect(screen.getByTestId('book-bookplate-name')).toHaveTextContent('Plate wording');
    expect(screen.getByText('This book belongs to')).toBeInTheDocument();
  });
});

describe('contents decor', () => {
  const sticker = { id: 'decor-1', type: 'sticker', stickerId: 'sunburst', x: 70, y: 4, w: 18, h: 14, rotation: 8, zIndex: 2 } as unknown as JournalElement;
  const leaf = (pageIndex: number): BookLeaf => ({ key: `contents:${pageIndex}`, kind: 'contents', number: pageIndex + 1, pageIndex, upcoming: false }) as BookLeaf;
  const front = (): FrontMatter => {
    const book = defaultBookDocument();
    book.contents.decor = [sticker];
    return { book, displayName: 'Mara', trips: [], today: '2026-06-15', rows: [], onJump: () => {} };
  };

  it('is drawn on the first contents page through the page element views, in read mode', () => {
    render(<FrontMatterLeaf leaf={leaf(0)} front={front()} />);
    const node = screen.getByTestId('book-element-decor-1');
    expect(node).toHaveAttribute('data-element-type', 'sticker');
    expect(node).toHaveStyle({ left: '70%', top: '4%', width: '18%', transform: 'rotate(8deg)' });
    expect(screen.getByTestId('book-page')).toHaveAttribute('data-mode', 'read');
  });

  it('does not repeat on the continuation page', () => {
    render(<FrontMatterLeaf leaf={leaf(1)} front={front()} />);
    expect(screen.queryByTestId('book-element-decor-1')).toBeNull();
  });
});

describe('bookplate decor', () => {
  const sticker = { id: 'plate-1', type: 'sticker', stickerId: 'sunburst', x: 60, y: 6, w: 20, h: 12, rotation: 8, zIndex: 2 } as unknown as JournalElement;
  const inside: BookLeaf = { key: 'inside-cover', kind: 'inside-cover', number: null, upcoming: false } as BookLeaf;
  const front = (): FrontMatter => {
    const book = defaultBookDocument();
    book.bookplate.decor = [sticker];
    book.contents.decor = [{ ...sticker, id: 'contents-1' }];
    return { book, displayName: 'Mara', trips: [], today: '2026-06-15', rows: [], onJump: () => {} };
  };

  it('is drawn over the endpaper through the page element views, and the contents decor is not', () => {
    render(<FrontMatterLeaf leaf={inside} front={front()} />);
    expect(screen.getByTestId('book-element-plate-1')).toHaveStyle({ left: '60%', top: '6%', width: '20%', transform: 'rotate(8deg)' });
    expect(screen.queryByTestId('book-element-contents-1')).toBeNull();
    expect(screen.getByTestId('book-page')).toHaveAttribute('data-mode', 'read');
  });

  it('is not drawn on the contents page', () => {
    const contents = { key: 'contents:0', kind: 'contents', number: 1, pageIndex: 0, upcoming: false } as BookLeaf;
    render(<FrontMatterLeaf leaf={contents} front={front()} />);
    expect(screen.queryByTestId('book-element-plate-1')).toBeNull();
    expect(screen.getByTestId('book-element-contents-1')).toBeInTheDocument();
  });

  it('while designing, the inside cover is a page of the book scope that elements can be dropped on', () => {
    const none = () => {};
    const edits = { bookplate: { setName: none, setNote: none, setDesign: none, follow: none }, field: { onBegin: none, onCancel: () => true, onCommit: none } } as unknown as BookEdits;
    const designing = { ...front(), edits };
    render(<FrontMatterLeaf leaf={inside} front={designing} />);
    const page = screen.getByTestId('book-page');
    expect(page).toHaveAttribute('data-mode', 'design');
    expect(page).toHaveAttribute('data-page-id', 'bookplate');
    expect(page).toHaveAttribute('data-trip-id', 'book');
  });
});

describe('contents fold-out', () => {
  const trip = { tripId: 't1', title: 'Trip A', startDate: '2026-05-01', days: [], activeChapter: null } as never;
  const row = {
    tripId: 't1', leafKey: 't1:opener', number: 2, titleOverride: null, hidden: false, planned: false, dayCount: 1,
    days: Array.from({ length: 40 }, (_, i) => ({ leafKey: `t1:d${i}`, pageIndex: i + 1, number: i + 3, upcoming: false })),
  };
  const none = () => {};
  const silentEdits = { contents: { setHeading: none, setDedication: none, renameChapter: none, setHidden: none }, field: { onBegin: none, onCancel: none, onCommit: none }, settle: none, begin: none, cancel: none } as unknown as BookEdits;
  const shownDays = (mode: 'read' | 'design') => {
    const { unmount } = render(
      <ContentsPage rows={[row]} trips={[trip]} book={defaultBookDocument()} today="2026-06-15" pageIndex={0} mode={mode} edits={mode === 'design' ? silentEdits : undefined} onJump={() => {}} />
    );
    const count = screen.queryAllByTestId('contents-day').length;
    unmount();
    return count;
  };

  it('designing leaves the same room for the days as reading, with or without a dedication line', () => {
    expect(shownDays('read')).toBeGreaterThan(0);
    expect(shownDays('design')).toBe(shownDays('read'));
  });
});

describe('contents header in design mode', () => {
  const none = () => {};
  const edits = { contents: { setHeading: none, setDedication: none, renameChapter: none, setHidden: none }, field: { onBegin: none, onCancel: none, onCommit: none }, settle: none, begin: none, cancel: none } as unknown as BookEdits;
  const page = (dedication?: string) => {
    const book = defaultBookDocument();
    book.contents.dedication = dedication;
    return render(<ContentsPage rows={[]} trips={[]} book={book} today="2026-06-15" pageIndex={0} mode="design" edits={edits} onJump={none} />);
  };
  const slot = () => screen.getByTestId('contents-dedication').closest('[data-dedication-slot]') as HTMLElement;

  it('an empty dedication takes no room in the page flow, so reading and designing lay the list out alike', () => {
    page();
    expect(slot()).toHaveAttribute('data-in-flow', 'false');
    expect(slot().style.position).toBe('absolute');
  });

  it('a dedication with words is a line in the flow, where the list already reserves it', () => {
    page('For Jonas');
    expect(slot()).toHaveAttribute('data-in-flow', 'true');
    expect(slot().style.position).not.toBe('absolute');
  });
});

describe('hidden chapters on a full contents page in design mode', () => {
  const trips = Array.from({ length: CONTENTS_ROWS_PER_PAGE + 4 }, (_, i) => ({ tripId: `t${i}`, title: `Trip ${i}`, startDate: '2026-05-01', days: [], activeChapter: null }) as never);
  const rows = trips.map((trip: { tripId: string }, i: number) => ({
    tripId: trip.tripId, leafKey: `${trip.tripId}:opener`, number: i + 2, titleOverride: null, hidden: i >= CONTENTS_ROWS_PER_PAGE, planned: false, dayCount: 0, days: [],
  }));
  const setHidden = vi.fn();
  const none = () => {};
  const edits = { contents: { setHeading: none, setDedication: none, renameChapter: none, setHidden }, field: { onBegin: none, onCancel: none, onCommit: none }, settle: none, begin: none, cancel: none } as unknown as BookEdits;
  const design = () => render(<ContentsPage rows={rows} trips={trips} book={defaultBookDocument()} today="2026-06-15" pageIndex={0} mode="design" edits={edits} onJump={none} />);

  it('hidden rows that do not fit collapse into one row whose menu shows each chapter again', async () => {
    setHidden.mockClear();
    design();
    const collapsed = screen.getByTestId('contents-hidden-more');
    expect(collapsed).toHaveTextContent('4 more hidden');
    expect(screen.getAllByTestId('contents-row').length + 1).toBeLessThanOrEqual(13);

    fireEvent.pointerDown(within(collapsed).getByRole('button'), { button: 0, ctrlKey: false });
    const menu = await screen.findByRole('menu');
    expect(within(menu).getAllByRole('menuitem')).toHaveLength(4);
    fireEvent.click(within(menu).getByRole('menuitem', { name: /Trip 13/ }));
    expect(setHidden).toHaveBeenCalledWith('t13', false);
  });

  it('reading shows none of them', () => {
    render(<ContentsPage rows={rows} trips={trips} book={defaultBookDocument()} today="2026-06-15" pageIndex={0} mode="read" onJump={none} />);
    expect(screen.queryByTestId('contents-hidden-more')).toBeNull();
    expect(screen.getAllByTestId('contents-row')).toHaveLength(CONTENTS_ROWS_PER_PAGE);
  });

  it('every hidden row stays on the page when they all fit', () => {
    render(<ContentsPage rows={rows.slice(0, CONTENTS_ROWS_PER_PAGE + 1)} trips={trips} book={defaultBookDocument()} today="2026-06-15" pageIndex={0} mode="design" edits={edits} onJump={none} />);
    expect(screen.queryByTestId('contents-hidden-more')).toBeNull();
    expect(screen.getAllByTestId('contents-row')).toHaveLength(CONTENTS_ROWS_PER_PAGE + 1);
  });
});

describe('contents rows with a dedication, and focus after showing a chapter again', () => {
  const none = () => {};
  const tripsOf = (n: number) => Array.from({ length: n }, (_, i) => ({ tripId: `t${i}`, title: `Trip ${i}`, startDate: '2026-05-01', days: [], activeChapter: null }) as never);
  const rowsOf = (n: number, hidden: number[]) =>
    Array.from({ length: n }, (_, i) => ({ tripId: `t${i}`, leafKey: `t${i}:opener`, number: i + 2, titleOverride: null, hidden: hidden.includes(i), planned: false, dayCount: 0, days: [] }));
  const editsWith = (setHidden: (id: string, hidden: boolean) => void) =>
    ({ contents: { setHeading: none, setDedication: none, renameChapter: none, setHidden }, field: { onBegin: none, onCancel: none, onCommit: none }, settle: none, begin: none, cancel: none }) as unknown as BookEdits;

  it('a filled dedication leaves room for the fold row, so no listed row and no fold row is clipped', () => {
    const book = defaultBookDocument();
    book.contents.dedication = 'For Jonas';
    const hidden = [10, 11];
    render(<ContentsPage rows={rowsOf(14, hidden)} trips={tripsOf(14)} book={book} today="2026-06-15" pageIndex={0} mode="design" edits={editsWith(none)} onJump={none} />);
    const list = screen.getByTestId('contents-list');
    const drawn = screen.getAllByTestId('contents-row').length + (screen.queryByTestId('contents-hidden-more') ? 1 : 0);
    expect(screen.getByTestId('contents-hidden-more')).toBeInTheDocument();
    expect(drawn).toBeLessThanOrEqual(rowCapacity({ pageIndex: 0, hasDedication: true }));
    expect(list).toBeInTheDocument();
  });

  function Harness({ hidden: start }: { hidden: number[] }) {
    const [hidden, setHidden] = useState(start);
    const rows = rowsOf(CONTENTS_ROWS_PER_PAGE + 3, hidden);
    return (
      <ContentsPage
        rows={rows}
        trips={tripsOf(CONTENTS_ROWS_PER_PAGE + 3)}
        book={defaultBookDocument()}
        today="2026-06-15"
        pageIndex={0}
        mode="design"
        edits={editsWith((id, hide) => setHidden((current) => (hide ? [...current, Number(id.slice(1))] : current.filter((n) => n !== Number(id.slice(1))))))}
        onJump={none}
      />
    );
  }
  const showAgain = async (title: RegExp) => {
    fireEvent.pointerDown(within(screen.getByTestId('contents-hidden-more')).getByRole('button'), { button: 0, ctrlKey: false });
    fireEvent.click(within(await screen.findByRole('menu')).getByRole('menuitem', { name: title }));
  };

  it('focus goes to the row of the chapter just shown when it is on this page', async () => {
    render(<Harness hidden={[11, 12, 13]} />);
    await showAgain(/Trip 13/);
    await waitFor(() => expect(document.activeElement).toBe(within(document.querySelector('[data-trip-id="t13"]') as HTMLElement).getAllByRole('button')[0]));
  });

  it('focus goes to the list when the fold row is gone and the chapter is on the next page', async () => {
    render(<Harness hidden={[12, 13]} />);
    await showAgain(/Trip 12/);
    await waitFor(() => expect(screen.queryByTestId('contents-hidden-more')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId('contents-list')));
  });
});
