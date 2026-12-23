import { useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { JournalArchivedChapterDto } from '@/lib/types';
import { ARCHIVE_PAGE, ARCHIVE_TEXT_W, archiveSizes, type ArchiveSizes } from '../../config/archivePages';
import { paginateArchive, type ArchivePage } from '../../domain/archivePages';
import { useJournalArchive } from '../../state/useJournalArchive';
import { archiveLabel } from './archiveLabel';
import { archiveStyles } from './archiveStyles';
import { measureText } from './measureText';
import { useFontEpoch } from './useFontEpoch';

export interface ArchiveLine {
  label: string;
  pages: string;
  /** Read out in place of the line. */
  name: string;
}

export interface ArchivePages {
  status: 'loading' | 'failed' | 'empty' | 'ready';
  pages: readonly ArchivePage[];
  /** Pages the book gets for it, one while it loads. */
  pageCount: number;
  sizes: ArchiveSizes;
  chapters: readonly JournalArchivedChapterDto[];
  lineOf(chapter: JournalArchivedChapterDto, page: ArchivePage): ArchiveLine;
  reload(): void;
}

interface Options {
  /** From the journal itself, so the book knows its length before the list is here. */
  count: number;
  scale: number;
  touch: boolean;
}

const NONE: readonly JournalArchivedChapterDto[] = [];

export function useArchivePages({ count, scale, touch }: Options): ArchivePages {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const { chapters: loaded, isError, reload } = useJournalArchive({ enabled: count > 0 });
  const chapters = loaded ?? NONE;
  const fonts = useFontEpoch();
  const sizes = useMemo(() => archiveSizes(scale, touch), [scale, touch]);

  const asked = useRef(count);
  useEffect(() => {
    if (asked.current === count) return;
    asked.current = count;
    if (count > 0 && loaded && loaded.length !== count) reload();
  }, [count, loaded, reload]);

  const pages = useMemo(() => {
    if (chapters.length === 0) return [];
    const styles = archiveStyles(sizes);
    const wrapped = { width: ARCHIVE_TEXT_W };
    const lines = (height: number, line: number) => Math.max(1, Math.round(height / line));
    const known = new Map<string, number>();
    const titleLines = (title: string, continued: boolean) => {
      const key = `${continued} ${title}`;
      const runs = [{ text: title, style: styles.title }, ...(continued ? [{ text: t('book.archive.continued'), style: styles.aside }] : [])];
      if (!known.has(key)) known.set(key, lines(measureText(runs, { ...wrapped, ...styles.title }).height, sizes.titleLine));
      return known.get(key)!;
    };
    const subtitle = lines(measureText([{ text: t('book.archive.subtitle'), style: styles.subtitle }], { ...wrapped, ...styles.subtitle }).height, sizes.subtitleLine) * sizes.subtitleLine;
    const head = sizes.heading + sizes.subtitleGap + subtitle + sizes.listGap;
    return paginateArchive(chapters, { first: sizes.room - head, later: sizes.room, line: sizes.line, titleLine: sizes.titleLine, titleGap: 0, groupGap: sizes.groupGap }, titleLines);
  }, [chapters, sizes, t, fonts]);

  const lineOf = useMemo(() => {
    const styles = archiveStyles(sizes);
    const room = ARCHIVE_TEXT_W - 2 * ARCHIVE_PAGE.gap - ARCHIVE_PAGE.leaderMin;
    const text = (chapter: JournalArchivedChapterDto, short: { label: boolean; pages: boolean }) => ({
      label: archiveLabel(t, locale, chapter, chapters, short.label),
      pages: t(short.pages ? 'book.archive.pagesShort' : 'book.archive.pages', { count: chapter.pageCount }),
    });
    const links = (chapter: JournalArchivedChapterDto) => (chapter.shareLinkCount > 0 ? `${chapter.shareLinkCount} ` : '');
    const fits = (chapter: JournalArchivedChapterDto, short: { label: boolean; pages: boolean }) => {
      const { label, pages: count } = text(chapter, short);
      const icon = chapter.shareLinkCount > 0 ? sizes.px(ARCHIVE_PAGE.linkIconPx) + 2 * ARCHIVE_PAGE.gap : 0;
      return measureText([{ text: label, style: styles.label }, { text: `${links(chapter)}${count}`, style: styles.number }], { whiteSpace: 'nowrap' }).width + icon <= room;
    };
    const steps = [{ label: false, pages: false }, { label: true, pages: false }, { label: true, pages: true }];
    // The whole page takes the shorter wording, so its lines read alike.
    const wording = new Map(pages.map((page) => [page, steps.find((short) => page.every((group) => group.chapters.every((chapter) => fits(chapter, short)))) ?? steps[2]]));
    return (chapter: JournalArchivedChapterDto, page: ArchivePage): ArchiveLine => {
      const full = text(chapter, steps[0]);
      const linksOpen = chapter.shareLinkCount > 0 ? [t('book.archive.linksOpen', { count: chapter.shareLinkCount })] : [];
      return { ...text(chapter, wording.get(page) ?? steps[0]), name: [chapter.tripTitle, full.label, full.pages, ...linksOpen].join(', ') };
    };
  }, [pages, chapters, sizes, t, locale]);

  const status = loaded === undefined ? (isError ? 'failed' : 'loading') : loaded.length === 0 ? 'empty' : 'ready';
  return { status, pages, pageCount: count === 0 ? 0 : Math.max(1, pages.length), sizes, chapters, lineOf, reload };
}
