import { describe, expect, it } from 'vitest';
import { BOOK_LIMITS } from '../config/stage';
import { defaultBookDocument } from './bookDocument';
import { MARKER_CATALOG } from './catalog';
import type { JournalMarker } from './bookMarkers';
import { plainText, withMarker, withMarkerPatch, withoutMarker, withBookplateDesign, withBookplateName, withBookplateNote, withChapterEntry, withChapterTab, withContentsLook, withContentsText, withCoverText } from './bookEdits';

const TRIP = '00000000-0000-4000-8000-000000000001';

describe('book edits', () => {
  it('plain text is one line cut to the limit', () => {
    expect(plainText('a\nb\r\nc\td', 80)).toBe('a b c d');
    expect(plainText('x'.repeat(200), 80)).toHaveLength(80);
  });

  it('a cut never leaves half of an emoji behind', () => {
    const text = `${'a'.repeat(79)}😀tail`;
    const cut = plainText(text, 80);
    expect(cut).toBe('a'.repeat(79));
    expect(cut.charCodeAt(cut.length - 1)).toBeLessThan(0xd800);
    expect(plainText(`${'a'.repeat(78)}😀`, 80)).toBe(`${'a'.repeat(78)}😀`);
  });

  it('an emptied cover text is stored as absent, so the book writes its own again', () => {
    const doc = withCoverText(withCoverText(defaultBookDocument(), 'title', 'Alps'), 'title', '   ');
    expect(doc.cover.title).toBeUndefined();
    expect('title' in doc.cover).toBe(false);
  });

  it('a blank bookplate wording follows the cover again', () => {
    const own = withBookplateName(defaultBookDocument(), 'Mara');
    expect(own.bookplate.nameOverride).toBe('Mara');
    expect(withBookplateName(own, '').bookplate).toEqual(defaultBookDocument().bookplate);
  });

  it('the dedication has its own, longer limit', () => {
    expect(withContentsText(defaultBookDocument(), 'dedication', 'd'.repeat(300)).contents.dedication).toHaveLength(160);
    expect(withContentsText(defaultBookDocument(), 'heading', 'h'.repeat(300)).contents.heading).toHaveLength(80);
  });

  it('a chapter entry keeps its title and hidden flag apart and drops itself when both are gone', () => {
    const titled = withChapterEntry(defaultBookDocument(), TRIP, { title: 'Algarve' });
    const hidden = withChapterEntry(titled, TRIP, { hidden: true });
    expect(hidden.contents.chapters[TRIP]).toEqual({ title: 'Algarve', hidden: true });

    const shown = withChapterEntry(hidden, TRIP, { hidden: false });
    expect(shown.contents.chapters[TRIP]).toEqual({ title: 'Algarve' });
    expect(withChapterEntry(shown, TRIP, { title: '' }).contents.chapters).toEqual({});
  });
});

describe('withContentsLook', () => {
  it('sets the design and the days, and null hands the days back to the auto rule', () => {
    const route = withContentsLook(defaultBookDocument(), { design: 'route', days: 'all' });
    expect(route.contents).toMatchObject({ design: 'route', days: 'all' });
    const auto = withContentsLook(route, { days: null });
    expect('days' in auto.contents).toBe(false);
    expect(auto.contents.design).toBe('route');
  });

  it('a patch without days keeps the days', () => {
    expect(withContentsLook(withContentsLook(defaultBookDocument(), { days: 'none' }), { design: 'index' }).contents.days).toBe('none');
  });

  it('a bookplate design is set by id and leaves name, note and decor alone', () => {
    const start = withBookplateNote(withBookplateName(defaultBookDocument(), 'Mara'), 'Return to Graz');
    const next = withBookplateDesign(start, 'luggage-tag');
    expect(next.bookplate).toEqual({ ...start.bookplate, design: 'luggage-tag' });
  });

  it('a bookplate note is one line cut to the limit, and an emptied note is stored as absent', () => {
    const doc = withBookplateNote(defaultBookDocument(), 'a\nb');
    expect(doc.bookplate.note).toBe('a b');
    expect(withBookplateNote(doc, 'x'.repeat(500)).bookplate.note).toHaveLength(BOOK_LIMITS.textChars);
    const cleared = withBookplateNote(doc, '  ');
    expect('note' in cleared.bookplate).toBe(false);
  });
});

describe('marker edits', () => {
  const marker = (id: string, extra: Partial<JournalMarker> = {}): JournalMarker =>
    ({ id, kind: 'sticky', anchor: { frontMatter: 'cover' }, x: 10, y: 10, w: 20, rotation: 0, text: 'n', tint: 'butter', ...extra }) as JournalMarker;

  it('adds a marker and replaces one with the same id in place', () => {
    const one = withMarker(defaultBookDocument(), marker('a'));
    const two = withMarker(one, marker('b'));
    expect(two.markers.map((m) => m.id)).toEqual(['a', 'b']);
    expect(withMarker(two, marker('a', { x: 30 })).markers.map((m) => [m.id, m.x])).toEqual([['a', 30], ['b', 10]]);
  });

  it('never grows past the catalog maximum', () => {
    let doc = defaultBookDocument();
    for (let i = 0; i < MARKER_CATALOG.max + 5; i++) doc = withMarker(doc, marker(`m${i}`));
    expect(doc.markers).toHaveLength(MARKER_CATALOG.max);
  });

  it('removes a marker by id and leaves the others', () => {
    const doc = withMarker(withMarker(defaultBookDocument(), marker('a')), marker('b'));
    expect(withoutMarker(doc, 'a').markers.map((m) => m.id)).toEqual(['b']);
    expect(withoutMarker(doc, 'nope')).toBe(doc);
  });

  it('patches one marker and keeps the document identity when nothing matches', () => {
    const doc = withMarker(defaultBookDocument(), marker('a'));
    expect(withMarkerPatch(doc, 'a', { x: 40 }).markers[0]).toMatchObject({ id: 'a', x: 40, y: 10 });
    expect(withMarkerPatch(doc, 'zz', { x: 40 })).toBe(doc);
  });
  it('a chapter keeps its tab colour and divider next to its title and hidden flag', () => {
    const tab = withChapterTab(defaultBookDocument(), TRIP, { colour: 'navy', divider: 'folder' });
    expect(tab.contents.chapters[TRIP]).toEqual({ colour: 'navy', divider: 'folder' });

    const titled = withChapterEntry(tab, TRIP, { title: 'Algarve' });
    expect(titled.contents.chapters[TRIP]).toEqual({ colour: 'navy', divider: 'folder', title: 'Algarve' });
    expect(withChapterEntry(titled, TRIP, { title: '' }).contents.chapters[TRIP]).toEqual({ colour: 'navy', divider: 'folder' });
  });

  it('a tab pick changes only what it names, and an unknown id is ignored', () => {
    const base = withChapterTab(defaultBookDocument(), TRIP, { colour: 'navy', divider: 'folder' });
    expect(withChapterTab(base, TRIP, { divider: 'flag' }).contents.chapters[TRIP]).toEqual({ colour: 'navy', divider: 'flag' });
    expect(withChapterTab(base, TRIP, { colour: 'neon', divider: 'zigzag' })).toBe(base);
  });

  it('an entry whose only content is a tab choice is dropped when nothing is left', () => {
    const tab = withChapterTab(defaultBookDocument(), TRIP, { colour: 'navy' });
    expect(withChapterTab(tab, TRIP, { colour: null }).contents.chapters).toEqual({});
  });
});
