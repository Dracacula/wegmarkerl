import { describe, expect, it } from 'vitest';
import i18next from 'i18next';
import '@/i18n';
import type { JournalArchivedChapterDto } from '@/lib/types';
import { archiveLabel } from './archiveLabel';

const at = (day: number, hour: number) => new Date(2026, 11, day, hour, 5).toISOString();
const own = (chapterId: string, archivedAt: string, tripId = 't'): JournalArchivedChapterDto => ({ chapterId, tripId, tripTitle: 'Vienna', archivedAt, createdAt: at(1, 9), isUntakenCopy: false, pageCount: 1, shareLinkCount: 0 });
const copy = (chapterId: string, createdAt: string): JournalArchivedChapterDto => ({ ...own(chapterId, at(28, 9)), createdAt, isUntakenCopy: true });
const label = (chapter: JournalArchivedChapterDto, all: JournalArchivedChapterDto[], short = false) => archiveLabel(i18next.getFixedT('en'), 'en', chapter, all, short);

describe('archiveLabel', () => {
  it('names an own chapter and an untaken copy by their day', () => {
    const all = [own('a', at(23, 14)), copy('b', at(15, 8))];
    expect(all.map((chapter) => label(chapter, all))).toEqual(['Your chapter until Dec 23', 'Copy from Dec 15']);
  });

  it('adds the time to chapters of one trip from the same day, and only to those', () => {
    const all = [own('a', at(23, 14)), copy('b', at(23, 8)), own('c', at(22, 8)), own('d', at(23, 9), 'other')];
    expect(label(all[0], all)).toMatch(/^Your chapter until Dec 23, 14:05$/);
    expect(label(all[1], all)).toMatch(/^Copy from Dec 23, 08:05$/);
    expect(label(all[2], all)).toBe('Your chapter until Dec 22');
    expect(label(all[3], all)).toBe('Your chapter until Dec 23');
  });

  it('has a short wording for narrow pages', () => {
    const all = [own('a', at(23, 14))];
    expect(label(all[0], all, true)).toBe('Yours until Dec 23');
  });
});
