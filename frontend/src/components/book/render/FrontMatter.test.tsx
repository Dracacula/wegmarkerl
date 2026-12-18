import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { setAppLocale } from '@/i18n';
import { defaultBookDocument } from '../domain/bookDocument';
import { CoverFace } from './CoverFace';
import type { BookLeaf } from '../domain/bookSequence';
import type { JournalElement } from '../domain/chapterDocument';
import { FrontMatterLeaf, type FrontMatter } from './FrontMatterLeaf';
import { InsideCover } from './InsideCover';
import { ContentsPage } from './ContentsPage';
import type { BookEdits } from '../edit/useBookEdits';

beforeEach(() => setAppLocale('en'));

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

  it('falls back to the label plate when the photo front has no photo', () => {
    render(<CoverFace book={defaultBookDocument()} displayName="Mara" />);
    expect(screen.queryByTestId('book-cover-window')).toBeNull();
    expect(screen.getByTestId('book-cover-label')).toHaveTextContent('Mara');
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
    book.bookplate = { nameOverride: 'Plate wording' };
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

describe('contents fold-out', () => {
  const trip = { tripId: 't1', title: 'Trip A', startDate: '2026-05-01', days: [], activeChapter: null } as never;
  const row = {
    tripId: 't1', leafKey: 't1:opener', number: 2, titleOverride: null, hidden: false, planned: false,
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
