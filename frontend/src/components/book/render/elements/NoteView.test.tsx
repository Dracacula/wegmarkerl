import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { JournalTripDto } from '@/lib/types';
import type { JournalElement, NoteElement } from '../../domain/chapterDocument';
import type { StageMode } from '../PageRenderContext';
import { BookActionsContext } from '../BookActionsContext';
import { setAppLocale } from '@/i18n';
import { PageRenderContext } from '../PageRenderContext';
import { NoteView } from './NoteView';

const trip = { tripId: 't', title: 'T', startDate: '2026-06-10', days: [], countries: [] } as unknown as JournalTripDto;
const note = (extra: Partial<NoteElement> = {}) =>
  ({ id: 'n1', type: 'note', text: 'Hello', fontScale: 1, x: 0, y: 0, w: 30, h: 10, rotation: 0, zIndex: 1, ...extra }) as NoteElement;

const commitEdit = vi.fn();

function show(mode: StageMode, extra: Partial<NoteElement> = {}, withPatch = true) {
  const onPatch = vi.fn();
  render(
    <BookActionsContext.Provider value={{ openLightbox: vi.fn(), commitEdit }}>
      <NoteView element={note(extra)} trip={trip} today="2026-06-15" mode={mode} onPatch={withPatch ? onPatch : undefined} />
    </BookActionsContext.Provider>
  );
  return onPatch;
}
const textarea = () => screen.queryByTestId('book-note-textarea-n1');
const dblclick = () => fireEvent.doubleClick(screen.getByTestId('book-note-n1'));

afterEach(() => {
  cleanup();
  commitEdit.mockClear();
});

describe('NoteView text editing', () => {
  it('read mode with edit rights: double-click opens the editor and typing patches the text', () => {
    const onPatch = show('read');
    expect(textarea()).toBeNull();
    dblclick();
    const area = textarea() as HTMLTextAreaElement;
    expect(area).not.toBeNull();
    fireEvent.change(area, { target: { value: 'Changed' } });
    const patch = onPatch.mock.calls[0][0] as (cur: JournalElement) => NoteElement;
    expect(patch(note()).text).toBe('Changed');
  });

  it('blur and Escape close the editor', () => {
    show('read');
    dblclick();
    fireEvent.blur(textarea()!);
    expect(textarea()).toBeNull();
    dblclick();
    fireEvent.keyDown(textarea()!, { key: 'Escape' });
    expect(textarea()).toBeNull();
  });

  it('closing the editor commits the typing as one undo step', () => {
    show('read');
    dblclick();
    expect(commitEdit).not.toHaveBeenCalled();
    fireEvent.blur(textarea()!);
    expect(commitEdit).toHaveBeenCalledTimes(1);
  });

  it('design mode still edits on double-click', () => {
    show('design');
    dblclick();
    expect(textarea()).not.toBeNull();
  });

  it.each([
    ['a share link', () => show('share')],
    ['a locked element', () => show('read', { locked: true })],
    ['no edit rights', () => show('read', {}, false)],
  ])('does nothing on %s', (_name, mount) => {
    mount();
    dblclick();
    expect(textarea()).toBeNull();
  });
});

describe('NoteView empty text', () => {
  beforeAll(() => setAppLocale('en'));

  const empty = (upcoming: boolean) =>
    render(
      <PageRenderContext.Provider value={{ upcoming }}>
        <NoteView element={note({ text: '' })} trip={trip} today="2026-06-15" mode="read" />
      </PageRenderContext.Provider>
    );

  it('past and today pages keep the memory line', () => {
    empty(false);
    expect(screen.getByText('Write a memory from this trip...')).toBeInTheDocument();
  });

  it('an upcoming day gets a neutral line, not a memory prompt', () => {
    empty(true);
    expect(screen.getByText('Notes for this day')).toBeInTheDocument();
    expect(screen.queryByText(/memory/i)).toBeNull();
  });
});

describe('NoteView second press', () => {
  const press = (selected: boolean) => {
    render(
      <div data-element-id="n1" data-selected={selected ? 'true' : undefined}>
        <NoteView element={note()} trip={trip} today="2026-06-15" mode="design" onPatch={vi.fn()} />
      </div>
    );
    fireEvent.pointerDown(screen.getByTestId('book-note-n1'));
    screen.getByTestId('book-note-n1').closest('[data-element-id]')!.setAttribute('data-selected', 'true');
    fireEvent.click(screen.getByTestId('book-note-n1'));
  };

  it('a press on a selected note edits it', () => {
    press(true);
    expect(textarea()).not.toBeNull();
  });

  it('the press that selects does not', () => {
    press(false);
    expect(textarea()).toBeNull();
  });
});

describe('NoteView sticky design', () => {
  beforeAll(() => setAppLocale('en'));
  const sticky = (extra: Partial<NoteElement> = {}) => show('design', { variant: 'sticky', ...extra } as Partial<NoteElement>);

  it('is drawn by the shared sticky paper, in its own tint', () => {
    sticky({ stickyDesign: 'folded', stickyColor: 'sage' } as Partial<NoteElement>);
    expect(screen.getByTestId('sticky-paper')).toHaveAttribute('data-sticky-design', 'folded');
  });

  it('header off has no band and no title', () => {
    sticky({ title: 'Kept', showHeading: false });
    expect(screen.queryByTestId('sticky-band')).toBeNull();
    expect(screen.queryByText('Kept')).toBeNull();
  });

  it('header on shows the title, or a hint while it is empty', () => {
    sticky({ showHeading: true });
    expect(screen.getByTestId('book-note-heading-n1')).toHaveTextContent('Title');
  });

  it('the title is edited in place', () => {
    const onPatch = sticky({ showHeading: true });
    dblclick();
    fireEvent.change(screen.getByRole('textbox', { name: 'Sticky note title' }), { target: { value: 'Faro' } });
    const patch = onPatch.mock.calls[0][0] as (cur: JournalElement) => NoteElement;
    expect(patch(note()).title).toBe('Faro');
  });
});
