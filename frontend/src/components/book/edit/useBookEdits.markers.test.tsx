import { describe, expect, it } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { JournalMarker } from '../domain/bookMarkers';
import { defaultBookDocument, type JournalBookDocument } from '../domain/bookDocument';
import { MARKER_CATALOG } from '../domain/catalog';
import type { JournalDocumentV2 } from '../domain/chapterDocument';
import { BookHistory, type RestoredDocuments } from '../state/bookHistory';
import type { UseBookResult } from '../state/useBook';
import { useBookEdits } from './useBookEdits';

const TRIP = '33333333-3333-4333-8333-333333333333';
const sticky = (id: string, extra: Partial<JournalMarker> = {}): JournalMarker =>
  ({ id, kind: 'sticky', anchor: { chapterTripId: TRIP, pageId: 'p' }, text: '', tint: 'butter', x: 10, y: 10, w: 24, rotation: 0, ...extra }) as JournalMarker;
const tab = (id: string): JournalMarker => ({ id, kind: 'tab', anchor: { chapterTripId: TRIP }, edge: 'right', offset: 30, colour: 'forest', text: '' });

function setup(markers: JournalMarker[] = []) {
  let doc: JournalBookDocument = { ...defaultBookDocument(), markers };
  const host = { chapterDocs: () => new Map<string, JournalDocumentV2>(), bookDoc: () => doc, restore: (entry: RestoredDocuments) => void (entry.book && (doc = entry.book)) };
  const history = new BookHistory(host, () => {});
  history.rebase('book', doc);
  const book = { getDoc: () => doc, update: (fn: (d: JournalBookDocument) => JournalBookDocument) => void (doc = fn(doc)) };
  const { result } = renderHook(() => useBookEdits({ book: book as unknown as UseBookResult['book'], history: history as unknown as UseBookResult['history'], pickPhoto: () => {}, fitPhoto: () => {}, displayName: '' }));
  return { edits: result.current, history, get markers() { return doc.markers; } };
}

describe('marker edits', () => {
  it('adds a marker as one undo step, and undo removes it', () => {
    const s = setup();
    act(() => s.edits.markers.add(tab('t1')));
    expect(s.markers.map((m) => m.id)).toEqual(['t1']);
    expect(s.history.depth).toBe(1);
    act(() => void s.history.undo());
    expect(s.markers).toEqual([]);
  });

  it('refuses a marker past the catalog maximum', () => {
    const s = setup(Array.from({ length: MARKER_CATALOG.max }, (_, i) => tab(`t${i}`)));
    act(() => s.edits.markers.add(tab('extra')));
    expect(s.markers).toHaveLength(MARKER_CATALOG.max);
    expect(s.history.depth).toBe(0);
  });

  it('a pick (tint, colour, rotation) is one undo step that undo reverts', () => {
    const s = setup([sticky('s1')]);
    act(() => s.edits.markers.set('s1', { tint: 'rose' }));
    expect(s.markers[0].tint).toBe('rose');
    expect(s.history.depth).toBe(1);
    act(() => void s.history.undo());
    expect(s.markers[0].tint).toBe('butter');
  });

  it('typed text runs together until the field settles, and undoes in one step', () => {
    const s = setup([sticky('s1')]);
    act(() => s.edits.markers.setText('s1', 'a'));
    act(() => s.edits.markers.setText('s1', 'ab'));
    act(() => s.edits.settle());
    expect(s.markers[0].text).toBe('ab');
    expect(s.history.depth).toBe(1);
    act(() => void s.history.undo());
    expect(s.markers[0].text).toBe('');
  });

  it('cuts sticky text at the catalog limit and a tab label at its own limit', () => {
    const s = setup([sticky('s1'), tab('t1')]);
    act(() => s.edits.markers.setText('s1', 'x'.repeat(MARKER_CATALOG.stickyTextMax + 50)));
    act(() => s.edits.markers.setText('t1', 'y'.repeat(500)));
    act(() => s.edits.settle());
    expect(s.markers[0].text).toHaveLength(MARKER_CATALOG.stickyTextMax);
    expect(s.markers[1].text!.length).toBeLessThanOrEqual(80);
    expect(s.markers[1].text!.length).toBeGreaterThan(0);
  });

  it('removing is one undo step too', () => {
    const s = setup([sticky('s1')]);
    act(() => s.edits.markers.remove('s1'));
    expect(s.markers).toEqual([]);
    act(() => void s.history.undo());
    expect(s.markers.map((m) => m.id)).toEqual(['s1']);
  });
});
