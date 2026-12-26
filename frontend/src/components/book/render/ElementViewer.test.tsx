import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useMemo } from 'react';
import type { JournalTripDto } from '@/lib/types';
import { setAppLocale } from '@/i18n';
import { restoreTextLayout, stubTextLayout } from '../noteLayout.testutil';
import type { JournalElement } from '../domain/chapterDocument';
import { BookActionsContext, type BookActions } from './BookActionsContext';
import { ElementLayer } from './ElementLayer';
import { useLightbox } from './useLightbox';

const stops = Array.from({ length: 20 }, (_, i) => ({ stopId: `s${i}`, dayId: 'd1', dayNumber: 1, title: `Stop ${i + 1}`, startTime: '09:30:00' }));
const trip = { tripId: 't', days: [{ dayId: 'd1', date: '2026-06-14', dayNumber: 1 }], stops, countries: [] } as unknown as JournalTripDto;

function Book({ element }: { element: JournalElement }) {
  const lightbox = useLightbox();
  const actions = useMemo<BookActions>(() => ({ openLightbox: lightbox.open, openElement: lightbox.openElement }), [lightbox.open, lightbox.openElement]);
  return (
    <BookActionsContext.Provider value={actions}>
      <ElementLayer elements={[element]} trip={trip} today="2026-06-15" mode="read" />
      {lightbox.node}
    </BookActionsContext.Provider>
  );
}

async function open(fields: Record<string, unknown>) {
  render(<Book element={{ id: 'e1', x: 0, y: 0, w: 80, h: 40, rotation: 0, zIndex: 1, ...fields } as unknown as JournalElement} />);
  const button = screen.getByRole('button', { name: 'Show everything' });
  button.focus();
  fireEvent.click(button);
  const dialog = await screen.findByRole('dialog');
  return { button, dialog, scroller: dialog.querySelector<HTMLElement>('[data-note-scroll]')! };
}

beforeAll(() => setAppLocale('en'));
beforeEach(() => {
  stubTextLayout().layout.room = 95;
});
afterEach(() => {
  cleanup();
  restoreTextLayout();
});

describe('reading an element in full', () => {
  it('lists every stop under its heading, with the focus on Close', async () => {
    const { dialog, scroller } = await open({ type: 'stops', scope: 'day', dayId: 'd1', dayNumber: 1 });
    expect(dialog).toHaveAccessibleName('Day 1 stops');
    expect(within(scroller).getAllByRole('listitem')).toHaveLength(20);
    expect(scroller).toHaveTextContent('Stop 20');
    expect(dialog.textContent).not.toMatch(/more/);
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Close' })).toHaveFocus());
  });

  it('shows every item of a checklist without changing it', async () => {
    const items = Array.from({ length: 12 }, (_, i) => ({ id: `i${i}`, text: `Item ${i + 1}`, checked: i === 0 }));
    const { dialog, scroller } = await open({ type: 'checklist', title: 'Pack', items });
    expect(dialog).toHaveAccessibleName('Pack');
    expect(scroller).toHaveTextContent('Item 12');
    within(scroller).getAllByRole('button').forEach((box) => expect(box).toBeDisabled());
  });

  it('shows a whole quote and who said it', async () => {
    const text = 'x'.repeat(400);
    const { dialog, scroller } = await open({ type: 'quote', text, attribution: 'Mara' });
    expect(scroller).toHaveTextContent(text);
    expect(within(dialog).getByText('Mara')).toBeInTheDocument();
  });

  it('gives the focus back when it closes', async () => {
    const { button, dialog } = await open({ type: 'stops', scope: 'all' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(button).toHaveFocus();
  });
});
