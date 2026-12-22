import { describe, expect, it } from 'vitest';
import { parseBookDocument, serializeBookDocument } from './bookDocument';
import { withRibbon } from './bookEdits';
import { sanitizeMarkers } from './bookMarkers';

const parsed = (ribbon: unknown) => parseBookDocument(JSON.stringify({ ...parseBookDocument(''), ribbon })).ribbon;

describe('the today ribbon in the book document', () => {
  it('keeps a position, a colour, or both', () => {
    expect(parsed({ x: 12 })).toEqual({ x: 12 });
    expect(parsed({ colour: 'navy' })).toEqual({ colour: 'navy' });
    expect(parsed({ x: -4, colour: 'forest' })).toEqual({ x: -4, colour: 'forest' });
  });
  it('drops what it does not know', () => {
    expect(parsed({ colour: 'pink' })).toBeUndefined();
    expect(parsed({ x: 500, colour: 'navy' })).toEqual({ colour: 'navy' });
    expect(parsed({})).toBeUndefined();
  });
  it('moving keeps the colour and colouring keeps the place', () => {
    const doc = withRibbon(withRibbon(parseBookDocument(''), { x: 20 }), { colour: 'navy' });
    expect(doc.ribbon).toEqual({ x: 20, colour: 'navy' });
    expect(withRibbon(doc, { x: 20 })).toBe(doc);
    expect(parseBookDocument(serializeBookDocument(doc)).ribbon).toEqual({ x: 20, colour: 'navy' });
  });
});

it('a ribbon saved on another edge hangs from the top, near the side it was on', () => {
  const read = (edge: string, offset: number) => sanitizeMarkers([{ id: 'r', kind: 'ribbon', edge, offset, colour: 'navy', anchor: { frontMatter: 'cover' } }])[0];
  expect(read('bottom', 30)).toMatchObject({ edge: 'top', offset: 30 });
  expect(read('left', 70).offset).toBeLessThan(20);
  expect(read('right', 70).offset).toBeGreaterThan(80);
});
