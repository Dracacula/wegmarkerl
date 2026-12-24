import { describe, expect, it } from 'vitest';
import { defaultBookDocument, isHiddenChapter } from './bookDocument';
import { parseRecord } from './values';

describe('parseRecord', () => {
  it('returns the object of a JSON object', () => {
    expect(parseRecord('{"a":1}')).toEqual({ a: 1 });
  });

  it.each(['', '{', 'null', '1', '"a"', '[]'])('rejects %j', (json) => {
    expect(parseRecord(json)).toBeNull();
  });
});

describe('isHiddenChapter', () => {
  it('is true only for a chapter stored as hidden', () => {
    const book = defaultBookDocument();
    book.contents.chapters = { a: { hidden: true }, b: {} };
    expect(['a', 'b', 'c'].map((id) => isHiddenChapter(book, id))).toEqual([true, false, false]);
  });
});
