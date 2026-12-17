import { describe, expect, it } from 'vitest';
import { BOOK_LIMITS } from '../config/stage';
import {
  defaultBookDocument,
  effectiveBookplateName,
  effectiveNameLine,
  parseBookDocument,
  serializeBookDocument,
} from './bookDocument';
import { COVER_OPTIONS } from './catalog';

const TRIP = '33333333-3333-4333-8333-333333333333';

describe('book document', () => {
  it('defaults to the first catalog option of every cover list', () => {
    const doc = defaultBookDocument();
    expect(doc.cover).toMatchObject({
      linen: COVER_OPTIONS.linens[0],
      foil: COVER_OPTIONS.foils[0],
      emblem: COVER_OPTIONS.emblems[0],
      front: COVER_OPTIONS.fronts[0],
    });
    expect(doc.cover.title ?? null).toBeNull();
    expect(doc.contents.chapters).toEqual({});
  });

  it('parses unusable input to the default document', () => {
    expect(parseBookDocument(null)).toEqual(defaultBookDocument());
    expect(parseBookDocument('nope')).toEqual(defaultBookDocument());
    expect(parseBookDocument('[]')).toEqual(defaultBookDocument());
  });

  it('replaces unknown cover options with the defaults and clamps text', () => {
    const doc = parseBookDocument(
      JSON.stringify({
        version: 1,
        cover: { linen: 'neon', foil: 'silver', emblem: 'dragon', front: 'plain', title: 'T'.repeat(200) },
        bookplate: {},
        contents: { dedication: 'D'.repeat(400) },
      })
    );
    expect(doc.cover.linen).toBe(COVER_OPTIONS.linens[0]);
    expect(doc.cover.foil).toBe('silver');
    expect(doc.cover.emblem).toBe(COVER_OPTIONS.emblems[0]);
    expect(doc.cover.front).toBe('plain');
    expect(doc.cover.title).toHaveLength(BOOK_LIMITS.textChars);
    expect(doc.contents.dedication).toHaveLength(BOOK_LIMITS.dedicationChars);
  });

  it('keeps chapter entries by trip id and drops malformed keys', () => {
    const doc = parseBookDocument(
      JSON.stringify({
        cover: {},
        bookplate: {},
        contents: { chapters: { [TRIP]: { title: ' Alps ', hidden: true }, 'not-a-guid': { hidden: true } } },
      })
    );
    expect(doc.contents.chapters).toEqual({ [TRIP]: { title: ' Alps ', hidden: true } });
  });

  it('keeps only photo and sticker decor', () => {
    const decor = [
      { id: 'a', type: 'sticker', stickerId: 'washi-tape', x: 5, y: 5, w: 20, h: 8, rotation: 0, zIndex: 1 },
      { id: 'b', type: 'note', text: 'x', fontScale: 1, x: 5, y: 5, w: 20, h: 8, rotation: 0, zIndex: 2 },
      { id: 'c', type: 'photo', attachmentId: 'att-1', x: 30, y: 5, w: 20, h: 20, rotation: 0, zIndex: 3 },
    ];
    const doc = parseBookDocument(JSON.stringify({ cover: {}, bookplate: {}, contents: { decor } }));
    expect(doc.contents.decor.map((e) => e.id)).toEqual(['a', 'c']);
  });

  it('round-trips through serialize without changing text', () => {
    const doc = defaultBookDocument();
    doc.cover.title = '  Hello\u00a0World ';
    doc.cover.photoAttachmentId = 'att-9';
    doc.bookplate.nameOverride = 'Ex libris';
    expect(parseBookDocument(serializeBookDocument(doc))).toEqual(doc);
  });
});

describe('name resolution', () => {
  it('uses the display name until a name line is written', () => {
    const doc = defaultBookDocument();
    expect(effectiveNameLine(doc, 'Alex')).toBe('Alex');
    doc.cover.nameLine = 'The Alex Atlas';
    expect(effectiveNameLine(doc, 'Alex')).toBe('The Alex Atlas');
  });

  it('effectiveBookplateName mirrors the name line until overridden', () => {
    const doc = defaultBookDocument();
    expect(effectiveBookplateName(doc, 'Alex')).toBe('Alex');

    doc.cover.nameLine = 'The Alex Atlas';
    expect(effectiveBookplateName(doc, 'Alex')).toBe('The Alex Atlas');

    doc.bookplate.nameOverride = 'Ex libris A.';
    expect(effectiveBookplateName(doc, 'Alex')).toBe('Ex libris A.');

    doc.cover.nameLine = 'Changed again';
    expect(effectiveBookplateName(doc, 'Alex')).toBe('Ex libris A.');
  });
});
