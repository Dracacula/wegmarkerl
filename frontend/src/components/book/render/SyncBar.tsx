import { TriangleAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Popover } from '@/components/ui';
import type { UseBookResult } from '../state/useBook';
import { SyncNotice } from './SyncNotice';

export interface SyncBarEntry {
  tripId: string;
  title: string;
}

interface Props {
  book: Pick<UseBookResult, 'chapter'>;
  /** The chapters whose pages are on screen. */
  chapters: readonly SyncBarEntry[];
  iconOnly?: boolean;
}

function failingChapters({ book, chapters }: Pick<Props, 'book' | 'chapters'>) {
  return chapters.flatMap((entry) => {
    const doc = book.chapter(entry.tripId);
    return doc && (doc.status === 'conflict' || doc.status === 'error') ? [{ entry, doc }] : [];
  });
}

/** What went wrong with each chapter that did not save, and what can be done about it. */
export function SyncFailures({ book, chapters }: Pick<Props, 'book' | 'chapters'>) {
  const failing = failingChapters({ book, chapters });
  return (
    <div className="flex flex-col gap-3">
      {failing.map(({ entry, doc }) => (
        <div key={entry.tripId} data-testid={`sync-chapter-${entry.tripId}`} className="flex flex-col gap-1.5">
          {failing.length > 1 && <b className="text-[13px]" style={{ fontFamily: 'var(--font-serif)' }}>{entry.title}</b>}
          <SyncNotice doc={doc} />
        </div>
      ))}
    </div>
  );
}

/** The save-problem surface: shown in both modes and at every width, so a rejected save is never silent. */
export function SyncBar({ book, chapters, iconOnly = false }: Props) {
  const { t } = useTranslation();
  if (failingChapters({ book, chapters }).length === 0) return null;

  return (
    <Popover
      align="end"
      className="w-72"
      trigger={
        <button
          type="button"
          data-testid="sync-bar"
          aria-label={t('book.tray.sync.trigger')}
          title={t('book.tray.sync.trigger')}
          className={`inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full border-0 text-sm font-semibold whitespace-nowrap outline-offset-2 focus-visible:outline-2 focus-visible:outline-[var(--book-focus)] ${iconOnly ? 'w-9 p-0' : 'px-3'}`}
          style={{ background: 'var(--book-pop)', color: 'var(--book-danger-ink)', boxShadow: '0 0 0 1.5px var(--book-danger-ink), 0 4px 10px -3px rgb(40 30 10/.35)' }}
        >
          <TriangleAlert aria-hidden="true" width={16} height={16} />
          {!iconOnly && <span className="max-sm:sr-only">{t('book.tray.sync.trigger')}</span>}
        </button>
      }
    >
      <SyncFailures book={book} chapters={chapters} />
    </Popover>
  );
}
