import { describe, expect, it } from 'vitest';
import type { JournalMarker } from './bookMarkers';
import type { BookLeaf } from './bookSequence';
import { anchorLeafKey } from './markerPlacement';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';

const leaf = (key: string, kind: BookLeaf['kind'], extra: Partial<BookLeaf> = {}): BookLeaf => ({ key, kind, number: null, upcoming: false, ...extra });
const sequence: BookLeaf[] = [
  leaf('cover', 'cover'),
  leaf('inside-cover', 'inside-cover'),
  leaf('contents-0', 'contents', { pageIndex: 0 }),
  leaf('contents-1', 'contents', { pageIndex: 1 }),
  leaf(`${A}:p0`, 'opener', { tripId: A, pageIndex: 0 }),
  leaf(`${A}:p1`, 'day', { tripId: A, pageIndex: 1 }),
  leaf(`${A}:p2`, 'custom', { tripId: A, pageIndex: 2 }),
  leaf(`padding-${B}`, 'padding'),
  leaf(`${B}:opener`, 'opener', { tripId: B }),
];
const pageIds: Record<string, string> = { [`${A}:p0`]: 'p0', [`${A}:p1`]: 'p1', [`${A}:p2`]: 'p2' };
const pageIdOf = (l: BookLeaf) => pageIds[l.key];

const sticky = (id: string, anchor: JournalMarker['anchor']): JournalMarker =>
  ({ id, kind: 'sticky', anchor, x: 10, y: 10, w: 20, rotation: 0, text: 'n', tint: 'butter' }) as JournalMarker;
const tab = (id: string, anchor: JournalMarker['anchor']): JournalMarker => ({ id, kind: 'tab', anchor, edge: 'right', offset: 10, colour: 'navy' }) as JournalMarker;

describe('anchorLeafKey', () => {
  it('finds the leaf of a page anchor by trip and page id', () => {
    expect(anchorLeafKey(sticky('s', { chapterTripId: A, pageId: 'p2' }), sequence, pageIdOf)).toBe(`${A}:p2`);
  });

  it('drops a marker whose page no longer exists, without touching the marker', () => {
    const marker = sticky('s', { chapterTripId: A, pageId: 'gone' });
    expect(anchorLeafKey(marker, sequence, pageIdOf)).toBeUndefined();
    expect(marker.anchor.pageId).toBe('gone');
  });

  it('does not mistake another chapter for the page', () => {
    expect(anchorLeafKey(sticky('s', { chapterTripId: B, pageId: 'p1' }), sequence, pageIdOf)).toBeUndefined();
  });

  it('puts a chapter-only tab on the opener leaf of that chapter', () => {
    expect(anchorLeafKey(tab('t', { chapterTripId: A }), sequence, pageIdOf)).toBe(`${A}:p0`);
    expect(anchorLeafKey(tab('t', { chapterTripId: B }), sequence, pageIdOf)).toBe(`${B}:opener`);
  });

  it('puts a tab of an unknown chapter nowhere', () => {
    expect(anchorLeafKey(tab('t', { chapterTripId: '33333333-3333-4333-8333-333333333333' }), sequence, pageIdOf)).toBeUndefined();
  });

  it('maps each front-matter anchor to its leaf; contents means the first contents page', () => {
    expect(anchorLeafKey(tab('a', { frontMatter: 'cover' }), sequence, pageIdOf)).toBe('cover');
    expect(anchorLeafKey(tab('b', { frontMatter: 'bookplate' }), sequence, pageIdOf)).toBe('inside-cover');
    expect(anchorLeafKey(tab('c', { frontMatter: 'contents' }), sequence, pageIdOf)).toBe('contents-0');
  });
});
