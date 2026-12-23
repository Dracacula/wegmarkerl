import type { JournalArchivedChapterDto } from '@/lib/types';
import type { BookLeaf } from './bookSequence';
import type { BookMode } from './stageScale';

/** Heights in page units. */
export interface ArchiveRoom {
  first: number;
  later: number;
  line: number;
  titleLine: number;
  /** Between a title and its first line. */
  titleGap: number;
  /** Above a title that does not start the page. */
  groupGap: number;
}

export interface ArchiveGroup {
  tripId: string;
  title: string;
  continued: boolean;
  chapters: JournalArchivedChapterDto[];
}

export type ArchivePage = ArchiveGroup[];

export function paginateArchive(chapters: readonly JournalArchivedChapterDto[], room: ArchiveRoom, titleLines: (title: string, continued: boolean) => number): ArchivePage[] {
  const trips = new Map<string, JournalArchivedChapterDto[]>();
  for (const chapter of chapters) trips.set(chapter.tripId, [...(trips.get(chapter.tripId) ?? []), chapter]);

  const pages: ArchivePage[] = [];
  let left = 0;
  const turn = () => {
    left = pages.length === 0 ? room.first : room.later;
    pages.push([]);
  };
  const titleHeight = (title: string, continued: boolean) => titleLines(title, continued) * room.titleLine + room.titleGap;

  for (const [tripId, own] of trips) {
    const title = own[0].tripTitle;
    let group: ArchiveGroup | null = null;
    const open = (continued: boolean) => {
      const height = titleHeight(title, continued);
      const page = pages.at(-1);
      const gap = page && page.length > 0 ? room.groupGap : 0;
      if (!page || (page.length > 0 && gap + height + room.line > left)) {
        turn();
        left -= height;
      } else left -= gap + height;
      group = { tripId, title, continued, chapters: [] };
      pages.at(-1)!.push(group);
      return group;
    };
    for (const chapter of own) {
      let target: ArchiveGroup = group ?? open(false);
      if (target.chapters.length > 0 && left < room.line) {
        turn();
        target = open(true);
      }
      target.chapters.push(chapter);
      left -= room.line;
    }
  }
  return pages;
}

export const archivePageOf = (pages: readonly ArchivePage[], chapterId: string): number =>
  pages.findIndex((page) => page.some((group) => group.chapters.some((chapter) => chapter.chapterId === chapterId)));

export const archiveLeafKey = (pageIndex: number): string => `archive-${pageIndex}`;

/** The archive follows the last page on whichever side is free. An open book has two sides, so a blank page closes it when the archive ends on the left. */
export function withArchivePages(sequence: readonly BookLeaf[], pageCount: number, mode: BookMode): readonly BookLeaf[] {
  if (pageCount === 0) return sequence;
  const last = sequence.at(-1)?.number ?? 0;
  const pages = Array.from({ length: pageCount }, (_, pageIndex): BookLeaf => ({ key: archiveLeafKey(pageIndex), kind: 'archive', pageIndex, number: last + pageIndex + 1, upcoming: false }));
  const whole = [...sequence, ...pages];
  const endsLeft = mode === 'spread' && whole.length % 2 === 0;
  return endsLeft ? [...whole, { key: 'padding-archive', kind: 'padding', number: null, upcoming: false }] : whole;
}

/** The chapter that takes the place of a deleted one: the next, or the one before the last. */
export function neighbourOf(chapters: readonly JournalArchivedChapterDto[], chapterId: string): string | undefined {
  const at = chapters.findIndex((chapter) => chapter.chapterId === chapterId);
  return at < 0 ? undefined : (chapters[at + 1] ?? chapters[at - 1])?.chapterId;
}
