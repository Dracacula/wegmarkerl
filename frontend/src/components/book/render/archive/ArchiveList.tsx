import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Archive, BookOpen, ChevronLeft, Link2, Trash2 } from 'lucide-react';
import type { JournalArchivedChapterDto } from '@/lib/types';
import { FOCUS, FINGER_HIT } from '../../config/shell';
import { useJournalArchive } from '../../state/useJournalArchive';
import { PILL, PILL_DANGER, PILL_OUTLINE, SUBTLE } from '../sharingStyles';
import { archiveLabel } from './archiveLabel';
import { DeleteArchivedConfirm } from './DeleteArchivedConfirm';

export interface ArchiveListProps {
  /** Only this trip's chapters; without it those of all trips. */
  tripId?: string;
  backLabel: string;
  onBack(): void;
  onRead(chapter: JournalArchivedChapterDto): void;
  /** Gets the focus on its Read button, for coming back from reading it. */
  focusChapterId?: string;
}

const BACK = '[data-archive-back]';
const PILL_CLASS = `${PILL(false)} ${FINGER_HIT} disabled:opacity-60`;

export function ArchiveList({ tripId, backLabel, onBack, onRead, focusChapterId }: ArchiveListProps) {
  const { t, i18n } = useTranslation();
  const { chapters, isError, reload, remove } = useJournalArchive({ enabled: true, tripId });
  const [asking, setAsking] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [failed, setFailed] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const wanted = useRef<string | null>(focusChapterId ? `[data-archive-read="${focusChapterId}"]` : BACK);
  const loaded = chapters !== undefined;

  useEffect(() => {
    if (!wanted.current) return;
    const target = root.current?.querySelector<HTMLElement>(wanted.current) ?? (loaded ? root.current?.querySelector<HTMLElement>(BACK) : null);
    if (!target) return;
    target.focus({ preventScroll: true });
    wanted.current = null;
  });

  const ask = (chapterId: string) => {
    setFailed(false);
    setAsking(chapterId);
  };

  const keep = (chapterId: string) => {
    wanted.current = `[data-archive-delete="${chapterId}"]`;
    setAsking(null);
  };

  const confirm = async (chapter: JournalArchivedChapterDto) => {
    setDeleting(true);
    setFailed(false);
    const done = await remove(chapter);
    setDeleting(false);
    if (!done) return setFailed(true);
    wanted.current = BACK;
    setAsking(null);
  };

  const row = (chapter: JournalArchivedChapterDto) => {
    const label = archiveLabel(t, i18n.language, chapter);
    if (asking === chapter.chapterId) {
      return (
        <DeleteArchivedConfirm
          links={chapter.shareLinkCount}
          busy={deleting}
          failed={failed}
          onKeep={() => keep(chapter.chapterId)}
          onDelete={() => void confirm(chapter)}
          className={PILL_CLASS}
          styles={{ keep: PILL_OUTLINE, delete: PILL_DANGER }}
        />
      );
    }
    return (
      <div className="flex gap-2.5">
        <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-[var(--book-brass-soft)]">
          <Archive width={15} height={15} />
        </span>
        <span className="min-w-0 flex-1 text-[13px] leading-[1.4] [overflow-wrap:anywhere]">
          <b className="block font-semibold">{chapter.tripTitle}</b>
          <small className={`block ${SUBTLE}`}>{`${label}, ${t('book.archive.pages', { count: chapter.pageCount })}`}</small>
          {chapter.shareLinkCount > 0 && (
            <small className={`flex items-center gap-1 ${SUBTLE}`}>
              <Link2 aria-hidden="true" width={12} height={12} />
              {t('book.archive.linksOpen', { count: chapter.shareLinkCount })}
            </small>
          )}
          <span className="mt-2 flex items-center justify-between gap-2">
            <button type="button" data-archive-read={chapter.chapterId} className={PILL_CLASS} style={PILL_OUTLINE} onClick={() => onRead(chapter)}>
              <BookOpen aria-hidden="true" width={14} height={14} />
              {t('book.archive.read')}
            </button>
            <button
              type="button"
              data-archive-delete={chapter.chapterId}
              aria-label={t('book.archive.delete', { label })}
              title={t('book.archive.delete', { label })}
              className={`${FINGER_HIT} grid size-8 shrink-0 place-items-center rounded-full border-0 bg-transparent p-0 text-[var(--book-danger-ink)] disabled:opacity-60 ${FOCUS}`}
              disabled={deleting}
              onClick={() => ask(chapter.chapterId)}
            >
              <Trash2 aria-hidden="true" width={16} height={16} />
            </button>
          </span>
        </span>
      </div>
    );
  };

  const body = () => {
    if (chapters === undefined) {
      if (!isError) return <p role="status" className={SUBTLE}>{t('book.archive.loading')}</p>;
      return (
        <div role="alert" className="text-[13px] text-[var(--book-danger-ink)]">
          <p className="mb-2">{t('book.archive.loadFailed')}</p>
          <button type="button" className={PILL_CLASS} style={PILL_OUTLINE} onClick={reload}>
            {t('book.archive.retry')}
          </button>
        </div>
      );
    }
    if (chapters.length === 0) {
      return (
        <div className="flex flex-col items-center gap-1.5 text-center">
          <Archive aria-hidden="true" width={22} height={22} />
          <b className="text-[13px]">{t('book.archive.emptyTitle')}</b>
          <p className={SUBTLE}>{t('book.archive.emptyText')}</p>
        </div>
      );
    }
    return (
      <ul className="flex flex-col gap-3">
        {chapters.map((chapter) => (
          <li key={chapter.chapterId}>{row(chapter)}</li>
        ))}
      </ul>
    );
  };

  return (
    <div ref={root} data-testid="archive-list" className="text-[var(--book-ink)]" style={{ fontFamily: 'var(--font-sans)' }}>
      {body()}
      <button type="button" data-archive-back="" className={`${PILL_CLASS} mt-3`} style={PILL_OUTLINE} onClick={onBack}>
        <ChevronLeft aria-hidden="true" width={14} height={14} />
        {backLabel}
      </button>
    </div>
  );
}
