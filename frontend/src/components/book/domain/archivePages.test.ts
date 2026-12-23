import { describe, expect, it } from 'vitest';
import type { JournalArchivedChapterDto } from '@/lib/types';
import type { BookLeaf } from './bookSequence';
import { archivePageOf, paginateArchive, withArchivePages, type ArchiveRoom } from './archivePages';
import { leafIndexOf, spreadAt } from './bookSequence';

const chapter = (chapterId: string, tripId = 'a', archivedAt = '2026-12-23T10:00:00Z'): JournalArchivedChapterDto => ({
  chapterId, tripId, tripTitle: `Trip ${tripId}`, archivedAt, createdAt: archivedAt, isUntakenCopy: false, pageCount: 3, shareLinkCount: 0,
});
const many = (count: number, tripId = 'a') => Array.from({ length: count }, (_, i) => chapter(`${tripId}${i}`, tripId));

/** First page: 100 high, later ones 140. A one-line title takes 20 and 10 above it unless it starts the page, a line 20. */
const room: ArchiveRoom = { first: 100, later: 140, line: 20, titleLine: 20, titleGap: 0, groupGap: 10 };
const oneLine = () => 1;
const shape = (pages: ReturnType<typeof paginateArchive>) =>
  pages.map((page) => page.map((group) => `${group.tripId}${group.continued ? '+' : ''}:${group.chapters.map((c) => c.chapterId).join(',')}`));

describe('paginateArchive', () => {
  it('has no pages without chapters', () => expect(paginateArchive([], room, oneLine)).toEqual([]));

  it('names each trip once, in the order of its first chapter, and keeps the order inside', () => {
    const pages = paginateArchive([chapter('1', 'b'), chapter('2', 'a'), chapter('3', 'b')], { ...room, first: 500 }, oneLine);
    expect(shape(pages)).toEqual([['b:1,3', 'a:2']]);
  });

  it('fills a page to the last line that fits and repeats the title on the next', () => {
    expect(shape(paginateArchive(many(4), room, oneLine))).toEqual([['a:a0,a1,a2,a3']]);
    expect(shape(paginateArchive(many(11), room, oneLine))).toEqual([['a:a0,a1,a2,a3'], ['a+:a4,a5,a6,a7,a8,a9'], ['a+:a10']]);
  });

  it('never leaves a title alone at the bottom of a page', () => {
    expect(shape(paginateArchive([...many(2), ...many(1, 'b')], room, oneLine))).toEqual([['a:a0,a1'], ['b:b0']]);
  });

  it('gives a title that wraps the room it takes', () => {
    const wraps = (title: string) => (title === 'Trip a' ? 3 : 1);
    expect(shape(paginateArchive(many(4), room, wraps))[0]).toEqual(['a:a0,a1']);
  });

  it('puts at least one chapter on a page, however small it is', () => {
    expect(paginateArchive(many(3), { ...room, first: 5, later: 5 }, oneLine)).toHaveLength(3);
  });

  it('loses no chapter', () => {
    const all = [...many(23), ...many(9, 'b'), ...many(1, 'c')];
    const shown = paginateArchive(all, room, oneLine).flatMap((page) => page.flatMap((group) => group.chapters));
    expect(shown.map((c) => c.chapterId)).toEqual(all.map((c) => c.chapterId));
  });

  it('knows the page of a chapter', () => {
    const pages = paginateArchive(many(11), room, oneLine);
    expect(archivePageOf(pages, 'a0')).toBe(0);
    expect(archivePageOf(pages, 'a10')).toBe(2);
    expect(archivePageOf(pages, 'gone')).toBe(-1);
  });
});

describe('withArchivePages', () => {
  const leaf = (key: string, kind: BookLeaf['kind'], number: number | null): BookLeaf => ({ key, kind, number, upcoming: false });
  const book = [leaf('cover', 'cover', null), leaf('inside-cover', 'inside-cover', null), leaf('contents-0', 'contents', 1), leaf('t:op', 'opener', 2), leaf('t:d1', 'day', 3)];

  const shapeOf = (seq: readonly BookLeaf[]) => seq.map((l) => [l.key, l.kind, l.number]);
  const endsRight = book;
  const endsLeft = book.slice(0, 4);

  it.each(['spread', 'single'] as const)('leaves the book alone without an archive (%s)', (mode) => expect(withArchivePages(book, 0, mode)).toBe(book));

  it('takes the free right side when the last chapter ends on the left', () => {
    const seq = withArchivePages(endsLeft, 1, 'spread');
    expect(shapeOf(seq.slice(4))).toEqual([['archive-0', 'archive', 3]]);
    expect(spreadAt(seq, 3, 'spread')).toMatchObject({ left: { key: 't:op' }, right: { key: 'archive-0' } });
  });

  it('starts on the left when the last chapter ends on the right, and closes the open book with a blank page without a number', () => {
    const seq = withArchivePages(endsRight, 1, 'spread');
    expect(shapeOf(seq.slice(5))).toEqual([['archive-0', 'archive', 4], ['padding-archive', 'padding', null]]);
    expect(spreadAt(seq, 5, 'spread')).toMatchObject({ left: { key: 'archive-0' }, right: { kind: 'padding' } });
  });

  it.each([1, 2, 3, 4])('always ends on an open book with both sides (%i pages)', (count) => {
    for (const start of [endsLeft, endsRight]) {
      const seq = withArchivePages(start, count, 'spread');
      expect(seq.length % 2).toBe(1);
      expect(seq.slice(start.length, start.length + count).map((l) => l.number)).toEqual(Array.from({ length: count }, (_, i) => start.at(-1)!.number! + 1 + i));
    }
  });

  it('adds no blank page where one page shows at a time', () => {
    for (const start of [endsLeft, endsRight]) expect(withArchivePages(start, 1, 'single').slice(start.length).map((l) => l.key)).toEqual(['archive-0']);
  });

  it('moves to the last archive page when the open one is gone, and to the contents when all are', () => {
    expect(leafIndexOf(withArchivePages(book, 1, 'spread'), 'archive-3')).toBe(5);
    expect(leafIndexOf(withArchivePages(book, 0, 'spread'), 'archive-0')).toBe(2);
  });
});
