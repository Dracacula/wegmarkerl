import { forwardRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { JournalArchivedChapterDto } from '@/lib/types';
import { CONTENTS_STYLE } from '../../config/frontMatter';
import { FOCUS } from '../../config/shell';
import { ArchiveList } from './ArchiveList';

export interface ContentsArchiveProps {
  /** Archived chapters of all trips. */
  count: number;
  open: boolean;
  readChapterId?: string;
  onOpen(): void;
  onClose(): void;
  onRead(chapter: JournalArchivedChapterDto): void;
}

export const ContentsArchiveLine = forwardRef<HTMLButtonElement, { count: number; onOpen(): void }>(function ContentsArchiveLine({ count, onOpen }, ref) {
  const { t } = useTranslation();
  return (
    <button
      ref={ref}
      type="button"
      data-turn-through="true"
      className={`flex w-full shrink-0 items-center justify-between gap-2 border-0 border-b border-dotted border-[var(--book-rule-strong)] bg-transparent px-2 text-left font-medium hover:bg-[var(--book-brass-soft)] ${FOCUS}`}
      style={{ height: CONTENTS_STYLE.archiveH, marginTop: CONTENTS_STYLE.archiveGap, fontSize: CONTENTS_STYLE.numberSize }}
      onClick={onOpen}
    >
      {t('book.archive.title')}
      <span className="font-numeric text-[var(--book-ink-3)]" style={{ fontSize: CONTENTS_STYLE.chapterDateSize }}>
        {t('book.archive.chapters', { count })}
      </span>
    </button>
  );
});

export function ContentsArchiveList({ readChapterId, onClose, onRead }: Pick<ContentsArchiveProps, 'readChapterId' | 'onClose' | 'onRead'>) {
  const { t } = useTranslation();
  return (
    <div
      data-testid="book-contents-archive"
      className="absolute flex flex-col text-[var(--book-ink)]"
      style={{ left: CONTENTS_STYLE.left, right: CONTENTS_STYLE.right, top: CONTENTS_STYLE.top, bottom: CONTENTS_STYLE.listBottom, fontFamily: 'var(--font-serif)' }}
    >
      <h3 className="shrink-0 font-medium" style={{ fontSize: CONTENTS_STYLE.headingSize, lineHeight: 1, letterSpacing: '-0.025em' }}>
        {t('book.archive.title')}
      </h3>
      <p className="shrink-0 text-[var(--book-ink-2)]" style={{ marginTop: CONTENTS_STYLE.dedicationGap, fontFamily: 'var(--font-hand)', fontSize: CONTENTS_STYLE.daySize }}>
        {t('book.archive.subtitle')}
      </p>
      <div data-no-book-swipe="true" className="min-h-0 flex-1 overflow-y-auto p-1" style={{ marginTop: CONTENTS_STYLE.listTop }}>
        <ArchiveList backLabel={t('book.tabs.contents')} onBack={onClose} onRead={onRead} focusChapterId={readChapterId} />
      </div>
    </div>
  );
}
