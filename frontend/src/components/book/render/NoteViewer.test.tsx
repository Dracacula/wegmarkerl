import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useMemo } from 'react';
import type { JournalTripDto } from '@/lib/types';
import { setAppLocale } from '@/i18n';
import { restoreTextLayout, stubTextLayout } from '../noteLayout.testutil';
import type { NoteElement } from '../domain/chapterDocument';
import { BookActionsContext, type BookActions } from './BookActionsContext';
import { NoteView } from './elements/NoteView';
import { useLightbox } from './useLightbox';

const trip = { tripId: 't', title: 'T', startDate: '2026-06-10', days: [], countries: [] } as unknown as JournalTripDto;
const TEXT = `${'We walked along the harbour until the light was gone. '.repeat(70)}\n\nTomorrow: platform 4.`;
let stub: ReturnType<typeof stubTextLayout>;

function Book({ extra }: { extra: Partial<NoteElement> }) {
  const lightbox = useLightbox();
  const actions = useMemo<BookActions>(() => ({ openLightbox: lightbox.open, openNote: lightbox.openNote }), [lightbox.open, lightbox.openNote]);
  const element = { id: 'n1', type: 'note', text: TEXT, fontScale: 1.6, x: 0, y: 0, w: 30, h: 10, rotation: 0, zIndex: 1, ...extra } as NoteElement;
  return (
    <BookActionsContext.Provider value={actions}>
      <NoteView element={element} trip={trip} today="2026-06-15" mode="read" />
      {lightbox.node}
    </BookActionsContext.Provider>
  );
}

async function open(extra: Partial<NoteElement> = {}) {
  render(<Book extra={extra} />);
  const button = screen.getByRole('button', { name: 'Read the whole note' });
  button.focus();
  fireEvent.click(button);
  const dialog = await screen.findByRole('dialog');
  return { button, dialog, scroller: dialog.querySelector<HTMLElement>('[data-note-scroll]')! };
}

beforeAll(() => setAppLocale('en'));
beforeEach(() => {
  stub = stubTextLayout();
});
afterEach(() => {
  cleanup();
  restoreTextLayout();
});

describe('the note viewer', () => {
  it('shows the whole text with its line breaks, under the heading, with the focus on Close', async () => {
    const { dialog, scroller } = await open({ title: 'Alfama' });
    expect(scroller.textContent).toBe(TEXT);
    expect(scroller.querySelector('.whitespace-pre-wrap')?.textContent).toBe(TEXT);
    expect(scroller).toHaveAttribute('tabindex', '0');
    expect(within(dialog).getByText('Alfama', { selector: 'div' })).toBeInTheDocument();
    expect(dialog).toHaveAccessibleName('Alfama');
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Close' })).toHaveFocus());
    expect(within(dialog).queryByRole('button', { name: /photo/i })).toBeNull();
  });

  it('is titled "Note" without a heading and reads at its own size', async () => {
    const { dialog, scroller } = await open({ variant: 'unlined' });
    expect(dialog).toHaveAccessibleName('Note');
    const type = scroller.firstElementChild as HTMLElement;
    expect(type.style.fontSize).toBe('17px');
    expect(type.style.lineHeight).toBe('28px');
  });

  it('keeps the sticky design of a sticky note', async () => {
    const { dialog } = await open({ variant: 'sticky', stickyDesign: 'taped' });
    expect(within(dialog).getByTestId('sticky-paper')).toHaveAttribute('data-sticky-design', 'taped');
  });

  it('Escape closes it and gives the focus back to the note', async () => {
    const { button, dialog } = await open();
    fireEvent.keyDown(within(dialog).getByRole('button', { name: 'Close' }), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(button).toHaveFocus());
  });

  it.each([
    ['ArrowDown', 28],
    ['PageDown', 172],
    [' ', 172],
    ['End', 1000],
  ])('scrolls with "%s" while the focus is still on Close', async (key, top) => {
    const { dialog, scroller } = await open();
    const close = within(dialog).getByRole('button', { name: 'Close' });
    expect(fireEvent.keyDown(close, { key })).toBe(false);
    expect(scroller.scrollTop).toBe(top);
  });

  it('leaves the keys alone when there is nothing to scroll, and ignores the photo arrows', async () => {
    stub.layout.viewerContent = 200;
    const { dialog } = await open();
    const close = within(dialog).getByRole('button', { name: 'Close' });
    expect(fireEvent.keyDown(close, { key: ' ' })).toBe(true);
    expect(fireEvent.keyDown(close, { key: 'ArrowRight' })).toBe(true);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});
