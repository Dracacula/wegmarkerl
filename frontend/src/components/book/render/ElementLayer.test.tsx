import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import type { JournalTripDto } from '@/lib/types';
import type { JournalElement } from '../domain/chapterDocument';
import { ElementLayer } from './ElementLayer';
import type { StageMode } from './PageRenderContext';

const trip = { tripId: 't', days: [], stops: [] } as unknown as JournalTripDto;
const ticket = (extra: Record<string, unknown> = {}) =>
  ({ id: 'tk', type: 'ticket', x: 10, y: 20, w: 80, h: 20, rotation: 0, zIndex: 1, mode: 'train', ...extra }) as JournalElement;

const draw = (element: JournalElement, mode: StageMode) =>
  render(<ElementLayer elements={[element]} trip={trip} today="2026-06-15" mode={mode} onPatchElement={mode === 'share' ? undefined : () => {}} />);

describe('ElementLayer empty ticket', () => {
  it.each<StageMode>(['read', 'share'])('is not drawn at all in %s mode: no frame, no hit area', (mode) => {
    const { queryByTestId, container } = draw(ticket(), mode);
    expect(queryByTestId('book-element-tk')).toBeNull();
    expect(container.querySelector('[data-widget-kind="ticket"]')).toBeNull();
  });

  it('keeps its placeholder in design mode so it can be filled or removed', () => {
    const { getByTestId } = draw(ticket(), 'design');
    expect(getByTestId('book-element-tk').querySelector('[data-widget-kind="ticket"]')).not.toBeNull();
  });

  it.each<StageMode>(['read', 'share', 'design'])('a ticket with data is drawn in %s mode', (mode) => {
    const { getByTestId } = draw(ticket({ originCode: 'VIE', destinationCode: 'ROM' }), mode);
    expect(getByTestId('book-element-tk')).toBeInTheDocument();
  });
});

describe('ElementLayer selection', () => {
  it('marks only the selected element, so the styles can tell it apart', () => {
    const elements = [ticket({ originCode: 'VIE' }), ticket({ id: 'tk2', originCode: 'ROM' })];
    const { getByTestId } = render(<ElementLayer elements={elements} trip={trip} today="2026-06-15" mode="design" selectedId="tk2" />);
    expect(getByTestId('book-element-tk2').dataset.selected).toBe('true');
    expect(getByTestId('book-element-tk').dataset.selected).toBeUndefined();
  });
});
