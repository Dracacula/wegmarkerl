import { beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { setAppLocale } from '@/i18n';
import { BOOK_LAYERS } from '../config/shell';
import type { JournalMarker } from '../domain/bookMarkers';
import type { BookLeaf } from '../domain/bookSequence';
import { markerSlots } from '../domain/markerPlacement';
import { MarkerLayer, type MarkerEditing } from './MarkerLayer';

beforeAll(() => setAppLocale('en'));

const note = (id: string, extra: Partial<JournalMarker> = {}) =>
  ({ id, kind: 'sticky', anchor: { frontMatter: 'cover' }, x: 10, y: 10, w: 24, rotation: 0, text: 'body', tint: 'butter', ...extra }) as JournalMarker;
const show = (markers: JournalMarker[], props: Partial<Parameters<typeof MarkerLayer>[0]> = {}) =>
  render(<MarkerLayer slots={[{ index: 0, leafKey: 'cover', markers }]} interactive {...props} />);
const zOf = (id: string) => Number(document.querySelector<HTMLElement>(`[data-marker-id="${id}"]`)!.style.zIndex);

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

describe('stacking', () => {
  const sequence = [
    { key: 'cover', kind: 'cover', number: null, upcoming: false },
    { key: 'l', kind: 'day', tripId: 't', number: 1, upcoming: false },
    { key: 'r', kind: 'day', tripId: 't', number: 2, upcoming: false },
  ] as BookLeaf[];
  const pageIdOf = (l: BookLeaf) => l.key;
  const on = (id: string, pageId: string) => note(id, { anchor: { chapterTripId: 't', pageId } });

  it('the later note of the document lies on top, whichever page it is on', () => {
    const slots = markerSlots([on('onRight', 'r'), on('onLeft', 'l')], sequence, { left: sequence[1], right: sequence[2], leftVoid: false }, pageIdOf);
    render(<MarkerLayer slots={slots} interactive={false} />);
    expect(zOf('onLeft')).toBeGreaterThan(zOf('onRight'));
  });

  it('stickies lie over ribbons and tabs, the selected one over the other stickies', () => {
    const ribbon = { id: 'rb', kind: 'ribbon', anchor: { frontMatter: 'cover' }, edge: 'top', offset: 50 } as JournalMarker;
    render(<MarkerLayer slots={[{ index: 0, leafKey: 'cover', markers: [note('a'), ribbon, note('b')] }]} interactive selectedId="a" />);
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
    const single = markerSlots([on('a', 'l')], sequence, { right: sequence[1], leftVoid: false }, pageIdOf);
    expect(single[0].clip).toBe('right');
    expect(markerSlots([note('a')], sequence, { right: sequence[0], leftVoid: false }, pageIdOf)[0].clip).toBeUndefined();
    expect(markerSlots([on('a', 'l')], sequence, { left: sequence[1], right: sequence[2], leftVoid: false }, pageIdOf)[0].clip).toBeUndefined();
  });
});
