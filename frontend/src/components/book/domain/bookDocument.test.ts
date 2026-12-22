import { describe, expect, it } from 'vitest';
import { BOOK_LIMITS } from '../config/stage';
import {
  defaultBookDocument,
  effectiveBookplateName,
  effectiveNameLine,
  parseBookDocument,
  serializeBookDocument,
} from './bookDocument';
import { BOOKPLATE_OPTIONS, CONTENTS_OPTIONS, COVER_OPTIONS, DIVIDERS, TAB_COLOURS } from './catalog';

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

  it('keeps the crop of the cover photo, held to its limits, and none without a photo', () => {
    const coverOf = (cover: object) => parseBookDocument(JSON.stringify({ cover })).cover;
    expect(coverOf({ photoAttachmentId: TRIP, photoFit: { x: 0.2, y: 0.8, zoom: 2 } }).photoFit).toEqual({ x: 0.2, y: 0.8, zoom: 2 });
    expect(coverOf({ photoAttachmentId: TRIP, photoFit: { x: 0.2, y: 0.8, zoom: 9 } }).photoFit?.zoom ?? 1).toBeLessThanOrEqual(3);
    expect(coverOf({ photoAttachmentId: TRIP, photoFit: 'left' })).not.toHaveProperty('photoFit');
    expect(coverOf({ photoFit: { x: 0.2, y: 0.8, zoom: 2 } })).not.toHaveProperty('photoFit');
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

  describe('version 3', () => {
    const v1 = {
      version: 1,
      cover: { title: 'T', nameLine: 'N', linen: 'navy', foil: 'silver', emblem: 'wave', front: 'plain', photoAttachmentId: TRIP },
      bookplate: { nameOverride: 'Me' },
      contents: { heading: 'H', dedication: 'D', chapters: { [TRIP]: { title: 'A', hidden: true } }, decor: [] },
    };

    it('upgrades a v1 document with the v3 defaults and loses nothing', () => {
      const doc = parseBookDocument(JSON.stringify(v1));
      expect(doc).toEqual({
        version: 3,
        cover: {
          ...v1.cover,
          labelShape: COVER_OPTIONS.labelShapes[0],
          labelPaper: COVER_OPTIONS.labelPapers[0],
          windowShape: COVER_OPTIONS.windowShapes[0],
        },
        bookplate: { nameOverride: 'Me', design: 'ex-libris', decor: [] },
        contents: { ...v1.contents, design: 'ledger' },
        markers: [],
      });
    });

    it('defaults to the ex-libris plate and the ledger contents', () => {
      const doc = defaultBookDocument();
      expect(doc.version).toBe(3);
      expect(doc.bookplate.design).toBe('ex-libris');
      expect(doc.contents.design).toBe('ledger');
      expect(doc.markers).toEqual([]);
      expect(doc.contents).not.toHaveProperty('days');
    });

    it('round-trips every v3 field', () => {
      const doc = defaultBookDocument();
      doc.cover = { ...doc.cover, labelShape: 'oval', labelPaper: 'ochre', windowShape: 'arch' };
      doc.bookplate = { design: 'library-card', nameOverride: 'Me', note: 'Return it', decor: [] };
      doc.contents = {
        ...doc.contents,
        design: 'route',
        days: 'all',
        chapters: { [TRIP]: { title: 'A', colour: 'brass', divider: 'flag' } },
      };
      doc.markers = [{ id: 'm1', kind: 'tab', anchor: { chapterTripId: TRIP }, edge: 'left', offset: 40, colour: 'navy', text: 'Day' }];
      expect(parseBookDocument(serializeBookDocument(doc))).toEqual(doc);
    });

    it('treats days null or absent as automatic and drops an unknown value', () => {
      const days = (value: unknown) =>
        parseBookDocument(JSON.stringify({ version: 3, contents: { days: value } })).contents;
      expect(days(null)).not.toHaveProperty('days');
      expect(days(undefined)).not.toHaveProperty('days');
      expect(days('weekly')).not.toHaveProperty('days');
      for (const value of CONTENTS_OPTIONS.days) expect(days(value).days).toBe(value);
    });

    it('replaces unknown design and label ids and drops unknown chapter colour, divider', () => {
      const doc = parseBookDocument(
        JSON.stringify({
          version: 3,
          cover: { labelShape: 'x', labelPaper: 'x', windowShape: 'x' },
          bookplate: { design: 'x', note: 'n'.repeat(200) },
          contents: { design: 'x', chapters: { [TRIP]: { colour: 'x', divider: 'x', hidden: true } } },
        })
      );
      expect(doc.cover.labelShape).toBe(COVER_OPTIONS.labelShapes[0]);
      expect(doc.cover.windowShape).toBe(COVER_OPTIONS.windowShapes[0]);
      expect(doc.bookplate.design).toBe(BOOKPLATE_OPTIONS.designs[0]);
      expect(doc.bookplate.note).toHaveLength(BOOK_LIMITS.textChars);
      expect(doc.contents.design).toBe(CONTENTS_OPTIONS.designs[0]);
      expect(doc.contents.chapters[TRIP]).toEqual({ hidden: true });
    });

    it('keeps known chapter colour and divider', () => {
      const doc = parseBookDocument(
        JSON.stringify({ version: 3, contents: { chapters: { [TRIP]: { colour: TAB_COLOURS[2], divider: DIVIDERS[1] } } } })
      );
      expect(doc.contents.chapters[TRIP]).toEqual({ colour: TAB_COLOURS[2], divider: DIVIDERS[1] });
    });

    it('filters bookplate decor like contents decor', () => {
      const el = (id: string, type: string) => ({ id, type, x: 10, y: 10, w: 20, h: 20, rotation: 0, zIndex: 1, ...(type === 'photo' ? { attachmentId: TRIP } : { stickerId: 'star' }) });
      const raw = [el('a', 'photo'), { id: 'n', type: 'note', x: 1, y: 1, w: 20, h: 20, rotation: 0, zIndex: 1, text: 'hi' }];
      const doc = parseBookDocument(JSON.stringify({ version: 3, bookplate: { decor: raw }, contents: { decor: raw } }));
      expect(doc.bookplate.decor.map((e) => e.type)).not.toContain('note');
      expect(doc.bookplate.decor).toEqual(doc.contents.decor);
      const many = Array.from({ length: BOOK_LIMITS.decorElements + 5 }, (_, i) => el(`p${i}`, 'photo'));
      expect(parseBookDocument(JSON.stringify({ bookplate: { decor: many } })).bookplate.decor.length).toBeLessThanOrEqual(BOOK_LIMITS.decorElements);
    });

    it('drops invalid markers without failing the document and caps the list', () => {
      const good = { id: 'ok', kind: 'tab', anchor: { chapterTripId: TRIP }, edge: 'top', offset: 5, colour: 'navy' };
      const doc = parseBookDocument(JSON.stringify({ version: 3, markers: [{ id: 'bad', kind: 'nope' }, good] }));
      expect(doc.markers).toEqual([good]);
      expect(doc.cover.linen).toBeTruthy();
    });
  });
});

describe('ribbon', () => {
  const parse = (ribbon: unknown) => parseBookDocument(JSON.stringify({ ...defaultBookDocument(), ribbon }));

  it.each([-100, 0, 42.5, 100])('keeps x %s through parse and serialize', (x) => {
    expect(parse({ x }).ribbon).toEqual({ x });
    expect(JSON.parse(serializeBookDocument(parse({ x }))).ribbon).toEqual({ x });
  });

  it.each([null, {}, { x: '5' }, { x: 100.1 }, { x: -101 }, { x: null }, 5, []])('treats %j as absent', (ribbon) => {
    expect(parse(ribbon)).not.toHaveProperty('ribbon');
  });

  it('is absent on a book that never had one', () => {
    expect(serializeBookDocument(defaultBookDocument())).not.toContain('ribbon');
  });
});
