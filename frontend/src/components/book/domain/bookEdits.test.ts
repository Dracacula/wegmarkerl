import { describe, expect, it } from 'vitest';
import { defaultBookDocument } from './bookDocument';
import { plainText, withBookplateName, withChapterEntry, withContentsLook, withContentsText, withCoverText } from './bookEdits';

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
});
