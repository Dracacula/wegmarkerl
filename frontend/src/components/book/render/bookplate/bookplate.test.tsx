import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { setAppLocale } from '@/i18n';
import { defaultBookDocument } from '../../domain/bookDocument';
import { BOOKPLATE_OPTIONS } from '../../domain/catalog';
import type { BookEdits } from '../../edit/useBookEdits';
import { InsideCover } from '../InsideCover';
import { BOOKPLATE_DESIGNS, bookplateDesignOf } from './index';

beforeEach(() => setAppLocale('en'));

const bookWith = (design: string, note?: string) => {
  const book = defaultBookDocument();
  book.bookplate = { ...book.bookplate, design, ...(note ? { note } : {}) };
  return book;
};

const none = () => {};
const editsWith = (setNote: (text: string) => void = none) =>
  ({ bookplate: { setName: none, setNote, follow: none }, field: { onBegin: none, onCancel: () => true, onCommit: none }, settle: none, begin: none, cancel: none }) as unknown as BookEdits;

describe('the bookplate design registry', () => {
  it('has a design for every id the catalog offers', () => {
    for (const id of BOOKPLATE_OPTIONS.designs) expect(BOOKPLATE_DESIGNS[id]).toBeDefined();
  });

  it('an unknown design falls back to the ex libris', () => {
    expect(bookplateDesignOf('wax-seal')).toBe(BOOKPLATE_DESIGNS['ex-libris']);
  });
});

describe('InsideCover designs', () => {
  it.each(BOOKPLATE_OPTIONS.designs)('draws the %s plate with the owner name on the endpaper', (id) => {
    render(<InsideCover book={bookWith(id)} displayName="Mara" />);
    expect(screen.getByTestId('book-endpaper')).toBeInTheDocument();
    expect(screen.getByTestId('book-bookplate')).toHaveAttribute('data-design', id);
    expect(screen.getByTestId('book-bookplate-name')).toHaveTextContent('Mara');
  });

  it('an unknown stored design draws the ex libris', () => {
    render(<InsideCover book={bookWith('wax-seal')} displayName="Mara" />);
    expect(screen.getByTestId('book-bookplate')).toHaveAttribute('data-design', 'ex-libris');
  });

  it('the ex libris has no note line, even with a note stored', () => {
    render(<InsideCover book={bookWith('ex-libris', 'Return to Graz')} displayName="Mara" />);
    expect(screen.queryByTestId('book-bookplate-note')).toBeNull();
  });

  it.each(['luggage-tag', 'library-card'])('the %s shows the note in read mode and nothing while it is empty', (id) => {
    const { unmount } = render(<InsideCover book={bookWith(id, 'Return to Graz')} displayName="Mara" />);
    expect(screen.getByTestId('book-bookplate-note')).toHaveTextContent('Return to Graz');
    unmount();
    render(<InsideCover book={bookWith(id)} displayName="Mara" />);
    expect(screen.queryByTestId('book-bookplate-note')).toBeNull();
  });

  it('the luggage tag and library card carry their caption', () => {
    const { unmount } = render(<InsideCover book={bookWith('luggage-tag')} displayName="Mara" />);
    expect(screen.getByText('This book belongs to')).toBeInTheDocument();
    unmount();
    render(<InsideCover book={bookWith('library-card')} displayName="Mara" />);
    expect(screen.getByText('Owner')).toBeInTheDocument();
  });

  it.each(['luggage-tag', 'library-card'])('while designing, an empty note on the %s is a field with a placeholder that saves what is typed', (id) => {
    const setNote = vi.fn();
    render(<InsideCover book={bookWith(id)} displayName="Mara" edits={editsWith(setNote)} />);
    const note = screen.getByTestId('book-bookplate-note');
    expect(note).toHaveAttribute('contenteditable');
    expect(note).toHaveAttribute('data-placeholder', expect.stringMatching(/\S/));
    note.textContent = 'Return to Graz';
    fireEvent.input(note);
    expect(setNote).toHaveBeenCalledWith('Return to Graz');
  });

  it('while designing, the ex libris offers no note field', () => {
    render(<InsideCover book={bookWith('ex-libris')} displayName="Mara" edits={editsWith()} />);
    expect(screen.queryByTestId('book-bookplate-note')).toBeNull();
  });
});
