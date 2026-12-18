import { useTranslation } from 'react-i18next';
import type { RevisionedStatus } from '../state/revisionedDocumentController';

const BUTTON = 'h-8 rounded-lg border-0 px-2.5 text-[12.5px] font-semibold outline-offset-1 focus-visible:outline-2 focus-visible:outline-[var(--book-focus)]';

interface Props {
  doc: { status: RevisionedStatus; loadLatest(): void; overwrite(): void };
}

/** A save that did not go through is never silent: a conflict offers the other version or this one, a failure says so. */
export function SyncNotice({ doc }: Props) {
  const { t } = useTranslation();
  if (doc.status === 'conflict') {
    return (
      <div role="alert" data-testid="sync-conflict" className="flex flex-col gap-1.5 text-[12.5px] text-[var(--book-danger-ink)]">
        <span>{t('book.tray.quick.conflict')}</span>
        <span className="flex flex-wrap gap-1.5">
          <button type="button" data-testid="sync-load-latest" onClick={doc.loadLatest} className={BUTTON} style={{ background: 'var(--book-brass-soft)', color: 'var(--book-ink)' }}>
            {t('book.tray.quick.loadLatest')}
          </button>
          <button type="button" data-testid="sync-overwrite" onClick={doc.overwrite} className={BUTTON} style={{ background: 'var(--book-danger-ink)', color: 'var(--book-paper)' }}>
            {t('book.tray.quick.overwrite')}
          </button>
        </span>
      </div>
    );
  }
  if (doc.status === 'error') {
    return (
      <p role="alert" data-testid="sync-error" className="m-0 text-[12.5px] text-[var(--book-danger-ink)]">
        {t('book.tray.quick.saveFailed')}
      </p>
    );
  }
  return null;
}
