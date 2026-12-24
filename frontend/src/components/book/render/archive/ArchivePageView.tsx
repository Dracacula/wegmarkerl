import { useTranslation } from 'react-i18next';
import { Archive, ChevronLeft, Link2 } from 'lucide-react';
import type { JournalArchivedChapterDto } from '@/lib/types';
import { ARCHIVE_PAGE } from '../../config/archivePages';
import { FINGER_HIT, FOCUS } from '../../config/shell';
import type { BookLeaf } from '../../domain/bookSequence';
import { PILL, PILL_OUTLINE } from '../sharingStyles';
import { archiveStyles } from './archiveStyles';
import type { ArchivePages } from './useArchivePages';

export interface ArchiveInBook {
  /** Archived chapters of all trips. */
  count: number;
  /** Printed on its first page. */
  pageNumber: number | null;
  view: ArchivePages;
  onOpen(): void;
  onContents(): void;
  onRead(chapter: JournalArchivedChapterDto): void;
}

/** One of the last pages of the book: archived chapters listed under their trip. */
export function ArchivePageView({ leaf, archive }: { leaf: BookLeaf; archive: ArchiveInBook }) {
  const { t } = useTranslation();
  const { view } = archive;
  const { sizes } = view;
  const styles = archiveStyles(sizes);
  const index = leaf.pageIndex ?? 0;
  const page = view.pages[index];
  const first = index === 0;
  const numberOnRight = (leaf.number ?? 1) % 2 === 1;
  const footSide = Math.max(ARCHIVE_PAGE.side, sizes.px(ARCHIVE_PAGE.footSidePx));
  const notice = { fontFamily: 'var(--font-sans)', fontSize: sizes.px(ARCHIVE_PAGE.noticePx), lineHeight: 1.4 };

  const state = () => {
    if (view.status === 'loading') return <p role="status" className="m-0 text-[var(--book-ink-3)]" style={notice}>{t('book.archive.loading')}</p>;
    if (view.status === 'failed') {
      const button = sizes.px(32);
      return (
        <div role="alert" className="text-[var(--book-danger-ink)]" style={notice}>
          <p className="m-0">{t('book.archive.loadFailed')}</p>
          <button type="button" className={`${PILL(false)} ${FINGER_HIT} mt-2`} style={{ ...PILL_OUTLINE, height: button, fontSize: notice.fontSize, padding: `0 ${sizes.px(14)}px` }} onClick={view.reload}>
            {t('book.archive.retry')}
          </button>
        </div>
      );
    }
    return (
      <div className="flex flex-col items-center gap-1.5 pt-2 text-center" style={notice}>
        <Archive aria-hidden="true" width={sizes.px(22)} height={sizes.px(22)} />
        <b>{t('book.archive.emptyTitle')}</b>
        <p className="m-0 text-[var(--book-ink-3)]">{t('book.archive.emptyText')}</p>
      </div>
    );
  };

  return (
    <div data-testid="book-archive" className="absolute inset-0 text-[var(--book-ink)]">
      <div className="absolute" style={{ left: ARCHIVE_PAGE.side, right: ARCHIVE_PAGE.side, top: ARCHIVE_PAGE.top, bottom: sizes.foot }}>
        {first && (
          <header>
            <h3 className="m-0 font-medium" style={{ fontFamily: 'var(--font-serif)', fontSize: sizes.heading, lineHeight: 1, letterSpacing: '-0.025em' }}>
              {t('book.archive.title')}
            </h3>
            <p className="m-0 text-[var(--book-ink-2)]" style={{ ...styles.subtitle, marginTop: sizes.subtitleGap, marginBottom: sizes.listGap }}>
              {t('book.archive.subtitle')}
            </p>
          </header>
        )}
        {view.status !== 'ready'
          ? state()
          : page?.map((group, at) => (
              <section key={group.tripId} aria-label={group.title} style={{ marginTop: at === 0 ? 0 : sizes.groupGap }}>
                <h4 className="m-0" style={styles.title}>
                  {group.title}
                  {group.continued && (
                    <span className="text-[var(--book-ink-3)]" style={styles.aside}>
                      {t('book.archive.continued')}
                    </span>
                  )}
                </h4>
                <ul className="m-0 list-none p-0">
                  {group.chapters.map((chapter) => {
                    const line = view.lineOf(chapter, page);
                    return (
                      <li key={chapter.chapterId}>
                        <button
                          type="button"
                          data-archive-line={chapter.chapterId}
                          aria-label={line.name}
                          className={`flex items-baseline overflow-hidden rounded border-0 bg-transparent text-left text-[var(--book-ink-2)] hover:bg-[var(--book-brass-soft)] ${FOCUS}`}
                          style={{
                            width: `calc(100% + ${2 * ARCHIVE_PAGE.bleed}px)`,
                            height: sizes.line,
                            margin: `0 -${ARCHIVE_PAGE.bleed}px`,
                            padding: `0 ${ARCHIVE_PAGE.bleed}px`,
                            gap: ARCHIVE_PAGE.gap,
                            lineHeight: `${sizes.line}px`,
                          }}
                          onClick={() => archive.onRead(chapter)}
                        >
                          <span className="shrink-0" style={styles.label}>{line.label}</span>
                          <i aria-hidden="true" className="flex-1 -translate-y-[3px] border-b-[1.5px] border-dotted border-[var(--book-rule-strong)]" />
                          <span className="flex shrink-0 items-baseline text-[var(--book-ink-3)]" style={{ ...styles.number, gap: ARCHIVE_PAGE.gap }}>
                            {chapter.shareLinkCount > 0 && (
                              <span className="inline-flex items-center gap-[2px] self-center">
                                <Link2 aria-hidden="true" width={sizes.px(ARCHIVE_PAGE.linkIconPx)} height={sizes.px(ARCHIVE_PAGE.linkIconPx)} />
                                {chapter.shareLinkCount}
                              </span>
                            )}
                            {line.pages}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
      </div>
      <button
        type="button"
        data-archive-back=""
        className={`${FINGER_HIT} absolute inline-flex items-center border-0 bg-transparent p-0 font-semibold text-[var(--book-ink-2)] ${FOCUS} rounded-full`}
        style={{ position: 'absolute', [numberOnRight ? 'left' : 'right']: footSide, bottom: 0, height: sizes.foot, gap: 4, fontFamily: 'var(--font-sans)', fontSize: sizes.px(ARCHIVE_PAGE.footTextPx) }}
        onClick={archive.onContents}
      >
        <ChevronLeft aria-hidden="true" width={sizes.px(14)} height={sizes.px(14)} />
        {t('book.tabs.contents')}
      </button>
    </div>
  );
}
