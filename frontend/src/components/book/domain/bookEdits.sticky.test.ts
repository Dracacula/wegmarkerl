import { describe, expect, it } from 'vitest';
import { defaultBookDocument } from './bookDocument';
import { withMarkerRaised, withMarkerTitle } from './bookEdits';
import { MARKER_CATALOG } from './catalog';
import type { JournalMarker } from './bookMarkers';

const note = (id: string) => ({ id, kind: 'sticky', anchor: { frontMatter: 'cover' } }) as JournalMarker;
const doc = { ...defaultBookDocument(), markers: [note('a'), note('b')] };

describe('sticky edits', () => {
  it('cuts a title to the catalog length', () => {
    const next = withMarkerTitle(doc, 'a', 'x'.repeat(MARKER_CATALOG.stickyTitleMax + 5));
    expect(next.markers[0].title).toHaveLength(MARKER_CATALOG.stickyTitleMax);
  });

  it('raising puts the note last, and the top one is left as it is', () => {
    expect(withMarkerRaised(doc, 'a').markers.map((m) => m.id)).toEqual(['b', 'a']);
    expect(withMarkerRaised(doc, 'b')).toBe(doc);
  });
});
