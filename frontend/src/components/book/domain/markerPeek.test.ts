import { describe, expect, it } from 'vitest';
import { MARKER_SIZES } from '../config/markers';
import type { JournalMarker } from './bookMarkers';
import type { BookLeaf } from './bookSequence';
import { peekingMarkers } from './markerPeek';

const TRIP = '00000000-0000-4000-8000-0000000000a1';
const sequence = [
  { key: 'cover', kind: 'cover' },
  { key: 'bookplate', kind: 'inside-cover' },
  { key: 'contents', kind: 'contents', pageIndex: 0 },
  { key: 'p-left', kind: 'day', tripId: TRIP, pageIndex: 0 },
  { key: 'p-right', kind: 'day', tripId: TRIP, pageIndex: 1 },
] as unknown as BookLeaf[];
const pageIdOf = (leaf: BookLeaf) => leaf.key;
const peek = (...markers: JournalMarker[]) => peekingMarkers(markers, sequence, pageIdOf);

const on = (pageId: string) => ({ chapterTripId: TRIP, pageId });
const sticky = (id: string, extra: Partial<JournalMarker> = {}, pageId = 'p-right'): JournalMarker => ({ id, kind: 'sticky', anchor: on(pageId), x: 90, y: 40, w: 20, ...extra });
const edge = (id: string, kind: 'ribbon' | 'tab', side: string, pageId = 'p-right'): JournalMarker => ({ id, kind, anchor: on(pageId), edge: side, offset: 30, text: 'Lima' });

describe('peekingMarkers', () => {
  it('keeps what lies past the fore edge, the top or the bottom of a right-hand page, in place', () => {
    const found = peek(sticky('s', { x: 90, text: 'hi' }), edge('t', 'tab', 'top'), edge('r', 'ribbon', 'bottom'), edge('f', 'tab', 'right'));
    expect(found.map((p) => [p.marker.id, p.sides, p.mirrored])).toEqual([
      ['t', ['top'], false],
      ['r', ['bottom'], false],
      ['f', ['right'], false],
      ['s', ['right'], false],
    ]);
    expect(found[3].marker).toMatchObject({ x: 90, y: 40, w: 20, text: 'hi' });
  });

  it('skips markers without overhang and overhang towards the spine', () => {
    expect(peek(sticky('in', { x: 40 }), sticky('spine', { x: -8 }), edge('l', 'tab', 'left'), edge('spine-left-page', 'tab', 'right', 'p-left'), sticky('left-inner', { x: 90 }, 'p-left'))).toEqual([]);
  });

  it('counts the corner a rotation pushes past the edge', () => {
    expect(peek(sticky('straight', { x: 79.5 }))).toEqual([]);
    expect(peek(sticky('turned', { x: 79.5, rotation: 10 })).map((p) => p.sides)).toEqual([['right']]);
  });

  it('mirrors a left-hand page and shows the blank back', () => {
    const [tab, top, note] = peek(
      edge('t', 'tab', 'left', 'p-left'),
      edge('u', 'tab', 'top', 'p-left'),
      sticky('s', { x: -8, rotation: 6, text: 'hi', title: 'T', header: true, design: 'folded' }, 'p-left')
    );
    expect(tab).toMatchObject({ mirrored: true, sides: ['right'], marker: { edge: 'right', offset: 30, text: '' } });
    expect(top).toMatchObject({ mirrored: true, sides: ['top'], marker: { edge: 'top', offset: 70, text: '' } });
    expect(note).toMatchObject({ mirrored: true, sides: ['right'], marker: { x: 88, y: 40, rotation: -6, text: '', title: '', header: true, design: 'folded' } });
  });

  it('paints a later page first, so the page nearer the cover lies above; within a page edge markers lie under the stickies', () => {
    const found = peek(sticky('b1', {}, 'p-right'), sticky('a', { x: -8 }, 'p-left'), edge('b0', 'tab', 'right', 'p-right'), sticky('b2', {}, 'p-right'), sticky('plate', { anchor: { frontMatter: 'bookplate' }, x: -8 }));
    expect(found.map((p) => p.marker.id)).toEqual(['b0', 'b1', 'b2', 'a', 'plate']);
  });

  it('leaves the front cover markers and markers of a missing page out', () => {
    expect(peek(sticky('c', { anchor: { frontMatter: 'cover' } }), sticky('gone', {}, 'nowhere'))).toEqual([]);
  });

  it('shows a ribbon by the little it overhangs', () => {
    expect(MARKER_SIZES.ribbon.overhang).toBeGreaterThan(0);
    expect(peek(edge('r', 'ribbon', 'top'))).toHaveLength(1);
  });
});
