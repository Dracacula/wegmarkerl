import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useMemo } from 'react';
import { setAppLocale } from '@/i18n';
import { BOOK_LAYERS } from '../config/shell';
import type { JournalMarker } from '../domain/bookMarkers';
import type { BookLeaf } from '../domain/bookSequence';
import { restoreTextLayout, stubTextLayout } from '../noteLayout.testutil';
import { BookActionsContext, type BookActions } from './BookActionsContext';
import { SPINE_CLIP } from './markerBox';
import type { MarkerEditing } from './MarkerLayer';
import { TestMarkerLayer } from './markerLayer.testutil';
import { useLightbox } from './useLightbox';

beforeAll(() => setAppLocale('en'));

const note = (id: string, extra: Partial<JournalMarker> = {}) =>
  ({ id, kind: 'sticky', anchor: { frontMatter: 'cover' }, x: 10, y: 10, w: 24, rotation: 0, text: 'body', tint: 'butter', ...extra }) as JournalMarker;
const show = (markers: JournalMarker[], props: Partial<Parameters<typeof TestMarkerLayer>[0]> = {}) =>
  render(<TestMarkerLayer markers={markers} {...props} />);
const slotOf = (id: string) => document.querySelector(`[data-marker-id="${id}"]`)!.closest<HTMLElement>('[data-marker-slot]')!;
const zOf = (id: string) => Number(slotOf(id).style.zIndex);

describe('sticky markers', () => {
  it('draws the design and the header of the note', () => {
    show([note('a', { design: 'torn', header: true, title: 'Best meal' })]);
    expect(screen.getByTestId('sticky-paper')).toHaveAttribute('data-sticky-design', 'torn');
    expect(screen.getByTestId('sticky-band')).toHaveTextContent('Best meal');
  });

  it('header off hides the stored title', () => {
    show([note('a', { header: false, title: 'Best meal' })]);
    expect(screen.queryByText('Best meal')).toBeNull();
    expect(screen.queryByTestId('sticky-band')).toBeNull();
  });

  it('an empty title shows its hint while designing only', () => {
    const { unmount } = show([note('a', { header: true })]);
    expect(screen.getByTestId('sticky-band')).toHaveTextContent('Title');
    unmount();
    show([note('a', { header: true })], { interactive: false });
    expect(screen.getByTestId('sticky-band')).toHaveTextContent('');
  });

  it('editing offers the title in place and closes only when focus leaves the note', () => {
    const editing: MarkerEditing = { id: 'a', onChange: vi.fn(), onTitleChange: vi.fn(), onBegin: vi.fn(), onCancel: vi.fn(() => true), onCommit: vi.fn(), onClose: vi.fn() };
    show([note('a', { header: true })], { selectedId: 'a', editing });
    const title = screen.getByTestId('marker-sticky-title');
    const body = screen.getByTestId('marker-sticky-text');
    fireEvent.blur(body, { relatedTarget: title });
    expect(editing.onClose).not.toHaveBeenCalled();
    title.textContent = 'Hi';
    fireEvent.input(title);
    expect(editing.onTitleChange).toHaveBeenCalledWith('Hi');
    fireEvent.blur(title, { relatedTarget: null });
    expect(editing.onClose).toHaveBeenCalled();
  });
});

describe('a cut-off sticky marker', () => {
  const LONG = `${'We stayed until the light was gone. '.repeat(8)}\nTomorrow: platform 4.`;
  const NAME = 'Read the whole note';

  function Book({ marker, ...props }: { marker: JournalMarker } & Partial<Parameters<typeof TestMarkerLayer>[0]>) {
    const lightbox = useLightbox();
    const actions = useMemo<BookActions>(() => ({ openLightbox: lightbox.open, openNote: lightbox.openNote }), [lightbox.open, lightbox.openNote]);
    return (
      <BookActionsContext.Provider value={actions}>
        <TestMarkerLayer interactive={false} {...props} markers={[marker]} />
        {lightbox.node}
      </BookActionsContext.Provider>
    );
  }

  beforeEach(() => void stubTextLayout());
  afterEach(() => {
    cleanup();
    restoreTextLayout();
  });

  it('opens in full on its own paper while reading, and closing gives the focus back', async () => {
    render(<Book marker={note('a', { text: LONG, design: 'torn', tint: 'rose', header: true, title: 'Best meal' })} />);
    const button = screen.getByRole('button', { name: NAME });
    button.focus();
    fireEvent.click(button);
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveAccessibleName('Best meal');
    expect(dialog.querySelector('[data-note-scroll]')?.textContent).toBe(LONG);
    expect(within(dialog).getByTestId('sticky-paper')).toHaveAttribute('data-sticky-design', 'torn');
    expect(within(dialog).getByTestId('sticky-band')).toHaveTextContent('Best meal');
    fireEvent.keyDown(dialog, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(button).toHaveFocus();
  });

  it('is named "Note" when its stored title is switched off', async () => {
    render(<Book marker={note('a', { text: LONG, header: false, title: 'Hidden' })} />);
    fireEvent.click(screen.getByRole('button', { name: NAME }));
    expect(await screen.findByRole('dialog')).toHaveAccessibleName('Note');
    expect(screen.queryByText('Hidden')).toBeNull();
  });

  it('is no button when the text fits', () => {
    render(<Book marker={note('a')} />);
    expect(screen.queryByRole('button', { name: NAME })).toBeNull();
    expect(screen.queryByTestId('book-note-cut-a')).toBeNull();
  });

  it('carries the tag and never opens while designing', () => {
    render(<Book marker={note('a', { text: LONG })} interactive />);
    expect(screen.queryByRole('button', { name: NAME })).toBeNull();
    expect(screen.getByTestId('book-note-cut-a')).toHaveTextContent('Cut off');
  });

  it('is no button while a page turns', () => {
    render(<Book marker={note('a', { text: LONG })} turn={{ to: 0, dir: 'next', pivot: 'right' } as never} />);
    expect(screen.queryByRole('button', { name: NAME })).toBeNull();
  });
});

describe('stacking', () => {
  const sequence = [
    { key: 'cover', kind: 'cover', number: null, upcoming: false },
    { key: 'l', kind: 'day', tripId: 't', number: 1, upcoming: false },
    { key: 'r', kind: 'day', tripId: 't', number: 2, upcoming: false },
  ] as BookLeaf[];
  const pageIdOf = (l: BookLeaf) => l.key;
  const on = (id: string, pageId: string) => note(id, { anchor: { chapterTripId: 't', pageId } });

  it('the later note of the document lies on top, whichever page it is on', () => {
    render(<TestMarkerLayer markers={[on('onRight', 'r'), on('onLeft', 'l')]} sequence={sequence} pageIdOf={pageIdOf} openIndex={1} leaves={{ left: sequence[1], right: sequence[2] }} interactive={false} />);
    expect(zOf('onLeft')).toBeGreaterThan(zOf('onRight'));
  });

  it('stickies lie over ribbons and tabs, the selected one over the other stickies', () => {
    const ribbon = { id: 'rb', kind: 'ribbon', anchor: { frontMatter: 'cover' }, edge: 'top', offset: 50 } as JournalMarker;
    render(<TestMarkerLayer markers={[note('a'), ribbon, note('b')]} selectedId="a" />);
    expect(zOf('a')).toBeGreaterThan(zOf('b'));
    expect(zOf('b')).toBeGreaterThan(zOf('rb'));
  });

  it('a sticky lies over the curl and the chapter tabs and under the selection frame, in one stacking order for both pages', () => {
    show([note('a')]);
    expect(zOf('a')).toBeGreaterThan(BOOK_LAYERS.chapterTabs);
    expect(zOf('a')).toBeGreaterThan(BOOK_LAYERS.curl);
    expect(zOf('a')).toBeLessThan(BOOK_LAYERS.selection);
    expect(screen.getByTestId('marker-layer').style.zIndex).toBe('');
  });

  it('one page on screen hides what lies past the spine, the cover hides nothing', () => {
    const clipOf = (id: string) => slotOf(id).querySelector<HTMLElement>('[data-marker-leaf]')!.style.clipPath;
    const one = render(<TestMarkerLayer markers={[on('a', 'l')]} sequence={sequence} mode="single" openIndex={1} leaves={{ right: sequence[1] }} />);
    expect(clipOf('a')).toBe(SPINE_CLIP.left);
    one.unmount();
    const cover = render(<TestMarkerLayer markers={[note('a')]} sequence={sequence} />);
    expect(clipOf('a')).toBe('');
    cover.unmount();
    render(<TestMarkerLayer markers={[on('a', 'l')]} sequence={sequence} openIndex={1} leaves={{ left: sequence[1], right: sequence[2] }} />);
    expect(clipOf('a')).toBe('');
  });
});
