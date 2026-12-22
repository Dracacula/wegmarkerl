import { beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { setAppLocale } from '@/i18n';
import { MARKER_ROTATE_STEP_DEG } from '../config/markerKinds';
import type { JournalMarker } from '../domain/bookMarkers';
import { MARKER_CATALOG, TAB_COLOURS } from '../domain/catalog';
import { MarkerOptions } from './MarkerOptions';
import type { BookEdits } from '../state/editingApi';

beforeAll(() => setAppLocale('en'));

const sticky = { id: 's1', kind: 'sticky', anchor: { frontMatter: 'cover' }, x: 10, y: 10, w: 24, rotation: 0, text: 'hi', tint: 'butter' } as JournalMarker;
const ribbon = { id: 'r1', kind: 'ribbon', anchor: { frontMatter: 'cover' }, edge: 'top', offset: 50, colour: 'brass' } as JournalMarker;
const tab = { id: 't1', kind: 'tab', anchor: { frontMatter: 'cover' }, edge: 'right', offset: 40, colour: 'navy', text: 'Peru' } as JournalMarker;

function setup(marker: JournalMarker) {
  const markers = { set: vi.fn(), remove: vi.fn(), setText: vi.fn() };
  const field = { onBegin: vi.fn(), onCancel: vi.fn(() => true), onCommit: vi.fn() };
  const edits = { markers, field } as unknown as BookEdits;
  render(<MarkerOptions marker={marker} edits={edits} touch={false} wrap={false} />);
  return { markers, field };
}

describe('sticky note options', () => {
  it('offers the four papers with the current one pressed, and a pick changes only the tint', () => {
    const { markers } = setup(sticky);
    for (const tint of MARKER_CATALOG.stickyTints) expect(screen.getByTestId(`marker-tint-${tint}`)).toBeInTheDocument();
    expect(screen.getByTestId('marker-tint-butter')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByTestId('marker-tint-sage'));
    expect(markers.set).toHaveBeenCalledWith('s1', { tint: 'sage' });
  });

  it('pressing the paper that is already on writes nothing, so no empty undo step is made', () => {
    const { markers } = setup(sticky);
    fireEvent.click(screen.getByTestId('marker-tint-butter'));
    expect(markers.set).not.toHaveBeenCalled();
  });

  it('rotates by one step either way as real buttons', () => {
    const { markers } = setup(sticky);
    fireEvent.click(screen.getByRole('button', { name: 'Rotate right' }));
    expect(markers.set).toHaveBeenLastCalledWith('s1', { rotation: MARKER_ROTATE_STEP_DEG });
    fireEvent.click(screen.getByRole('button', { name: 'Rotate left' }));
    expect(markers.set).toHaveBeenLastCalledWith('s1', { rotation: -MARKER_ROTATE_STEP_DEG });
  });

  it('stops rotating at the catalog limit', () => {
    setup({ ...sticky, rotation: MARKER_CATALOG.sticky.maxRotation });
    expect(screen.getByRole('button', { name: 'Rotate right' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Rotate left' })).toBeEnabled();
  });

  it('deletes the note', () => {
    const { markers } = setup(sticky);
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(markers.remove).toHaveBeenCalledWith('s1');
  });
});

describe('sticky design and header', () => {
  it('offers the six designs with plain pressed for a note without one', () => {
    const { markers } = setup(sticky);
    for (const design of MARKER_CATALOG.stickyDesigns) expect(screen.getByTestId(`marker-design-${design}`)).toBeInTheDocument();
    expect(screen.getByTestId('marker-design-plain')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByTestId('marker-design-plain'));
    expect(markers.set).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('marker-design-pinned'));
    expect(markers.set).toHaveBeenCalledWith('s1', { design: 'pinned' });
  });

  it('switches the header on and leaves the title alone', () => {
    const { markers } = setup(sticky);
    const header = screen.getByRole('switch', { name: 'Header' });
    expect(header).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(header);
    expect(markers.set).toHaveBeenCalledWith('s1', { header: true });
  });

  it.each([ribbon, tab])('a $kind has neither', (marker) => {
    setup(marker);
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.queryByTestId('marker-design-plain')).toBeNull();
  });
});

describe('ribbon and tab options', () => {
  it.each([ribbon, tab])('offers every linen colour for a $kind and a pick changes only the colour', (marker) => {
    const { markers } = setup(marker);
    for (const id of TAB_COLOURS) expect(screen.getByTestId(`marker-colour-${id}`)).toBeInTheDocument();
    expect(screen.getByTestId(`marker-colour-${marker.colour}`)).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByTestId('marker-colour-oxblood'));
    expect(markers.set).toHaveBeenCalledWith(marker.id, { colour: 'oxblood' });
  });

  it('a ribbon has no label field, rotation or paper', () => {
    setup(ribbon);
    expect(screen.queryByTestId('marker-label')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Rotate left' })).toBeNull();
    expect(screen.queryByTestId('marker-tint-butter')).toBeNull();
  });

  it('a tab label is typed through the book edits, limited, and settled when the field is left', () => {
    const { markers, field } = setup(tab);
    const input = screen.getByTestId('marker-label') as HTMLInputElement;
    expect(input.value).toBe('Peru');
    expect(input.maxLength).toBe(80);
    fireEvent.focus(input);
    expect(field.onBegin).toHaveBeenCalled();
    fireEvent.change(input, { target: { value: 'Peru north' } });
    expect(markers.setText).toHaveBeenCalledWith('t1', 'Peru north');
    fireEvent.blur(input);
    expect(field.onCommit).toHaveBeenCalled();
  });

  it('deletes the marker', () => {
    const { markers } = setup(tab);
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(markers.remove).toHaveBeenCalledWith('t1');
  });
});
