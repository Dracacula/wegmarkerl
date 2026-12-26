import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { JournalTripDto } from '@/lib/types';
import { setAppLocale } from '@/i18n';
import { restoreTextLayout, stubTextLayout } from '../../noteLayout.testutil';
import { NOTE_DESIGN_IDS } from '../../config/noteDesigns';
import type { NoteElement } from '../../domain/chapterDocument';
import type { StageMode } from '../PageRenderContext';
import { BookActionsContext } from '../BookActionsContext';
import { NoteView } from './NoteView';

const trip = { tripId: 't', title: 'T', startDate: '2026-06-10', days: [], countries: [] } as unknown as JournalTripDto;
const LONG = 'We walked along the harbour and stayed until the light was gone, then took the late tram home.';
const SHORT = 'Bring coins.';
const note = (extra: Partial<NoteElement> = {}) =>
  ({ id: 'n1', type: 'note', text: LONG, fontScale: 1, x: 0, y: 0, w: 30, h: 10, rotation: 0, zIndex: 1, ...extra }) as NoteElement;

const openNote = vi.fn();
let stub: ReturnType<typeof stubTextLayout>;

function view(mode: StageMode, extra: Partial<NoteElement> = {}, withPatch = mode !== 'share') {
  return (
    <BookActionsContext.Provider value={{ openLightbox: vi.fn(), openNote }}>
      <div data-element-id="n1" data-selected={mode === 'design' ? 'true' : undefined}>
        <NoteView element={note(extra)} trip={trip} today="2026-06-15" mode={mode} onPatch={withPatch ? vi.fn() : undefined} />
      </div>
    </BookActionsContext.Provider>
  );
}
const show = (...args: Parameters<typeof view>) => render(view(...args));
const readAll = () => screen.queryByRole('button', { name: 'Read the whole note' });
const tag = () => screen.queryByTestId('book-note-cut-n1');
const text = (container: HTMLElement) => container.querySelector<HTMLElement>('[data-clamp-text]')!;

beforeAll(() => setAppLocale('en'));
beforeEach(() => {
  stub = stubTextLayout();
});
afterEach(() => {
  cleanup();
  openNote.mockClear();
  restoreTextLayout();
});

describe.each(NOTE_DESIGN_IDS)('a %s note', (variant) => {
  it('that fits has no button, no tab stop, no tag and no clamp', () => {
    const { container } = show('read', { variant, text: SHORT });
    expect(screen.queryByRole('button')).toBeNull();
    expect(container.querySelector('[tabindex]')).toBeNull();
    expect(tag()).toBeNull();
    expect(text(container).getAttribute('style')).toBeNull();
  });

  it('that is cut off ends on a whole line, counts the rest below it and opens in full', () => {
    const { container } = show('read', { variant });
    expect(text(container).style.getPropertyValue('-webkit-line-clamp')).toBe('2');
    expect(container.querySelector('[data-fit-more]')).toHaveTextContent('+3 more lines');
    const button = readAll()!;
    expect(button).toHaveAttribute('title', 'Read the whole note');
    expect(button).toHaveAttribute('data-turn-through', 'true');
    fireEvent.click(button);
    expect(openNote).toHaveBeenCalledWith(expect.objectContaining({ id: 'n1', text: LONG }), button);
  });
});

describe('a cut-off note', () => {
  it('is a button on a share link, without the design tag', () => {
    show('share');
    expect(readAll()).not.toBeNull();
    expect(tag()).toBeNull();
  });

  it('carries the tag instead of the button while designing', () => {
    show('design');
    expect(readAll()).toBeNull();
    expect(tag()).toHaveTextContent('Cut off');
    expect(tag()).toHaveTextContent('Not all of the text fits this box. Readers tap the note to read everything.');
    expect(tag()).toHaveAttribute('title', 'Not all of the text fits this box. Readers tap the note to read everything.');
    fireEvent.click(screen.getByTestId('book-note-n1'));
    expect(openNote).not.toHaveBeenCalled();
  });

  it('gets the tag while typing, as soon as the text passes the box', () => {
    const { rerender } = show('design', { text: SHORT });
    fireEvent.doubleClick(screen.getByTestId('book-note-n1'));
    expect(screen.getByTestId('book-note-textarea-n1')).toBeInTheDocument();
    expect(tag()).toBeNull();
    rerender(view('design', { text: LONG }));
    expect(tag()).not.toBeNull();
    expect(screen.getByTestId('book-note-textarea-n1')).toHaveValue(LONG);
  });

  it('has no button while a reader with edit rights is typing in it', () => {
    show('read');
    fireEvent.doubleClick(screen.getByTestId('book-note-n1'));
    expect(screen.getByTestId('book-note-textarea-n1')).toBeInTheDocument();
    expect(readAll()).toBeNull();
    expect(tag()).toBeNull();
  });

  it('follows the box: no button once it is large enough, and back again', () => {
    const { container } = show('read');
    stub.layout.room = 240;
    stub.resize();
    expect(readAll()).toBeNull();
    expect(text(container).style.getPropertyValue('-webkit-line-clamp')).toBe('');
    stub.layout.room = 48;
    stub.resize();
    expect(readAll()).not.toBeNull();
    expect(text(container).style.getPropertyValue('-webkit-line-clamp')).toBe('1');
  });

  it('counts a last line as whole while its letters are inside, so only the empty rest of the line hangs out', () => {
    stub.layout.fontSize = 14;
    stub.layout.room = 70;
    show('read', { text: 'x'.repeat(60) });
    expect(readAll()).toBeNull();
    stub.layout.room = 66;
    stub.resize();
    expect(readAll()).not.toBeNull();
  });

  it('shows the mark alone when not even one line fits', () => {
    stub.layout.room = 10;
    const { container } = show('read');
    expect(screen.getByTestId('book-text-no-room')).toHaveTextContent('…');
    expect(text(container)).toHaveClass('sr-only');
    expect(readAll()).not.toBeNull();
  });

  it('stays plain where nothing can open it', () => {
    render(<NoteView element={note()} trip={trip} today="2026-06-15" mode="read" />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('an empty note is never cut off, however small the box', () => {
    stub.layout.room = 10;
    show('design', { text: '  ' });
    expect(tag()).toBeNull();
  });
});
