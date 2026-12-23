import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { Lock, X } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { JOURNAL_QUERY_KEY } from '@/lib/atlasCache';
import type { JournalArchivedChapterDto, JournalTripDto } from '@/lib/types';
import { JOURNAL_ARCHIVE_KEY } from '../../config/membership';
import { TOUCH_HIT } from '../../config/shell';
import type { JournalBookDocument } from '../../domain/bookDocument';
import type { BookMode } from '../../domain/stageScale';
import type { BookHeaderChrome } from '../../JournalBook';
import { useArchivedChapter } from '../../state/useJournalArchive';
import type { BookActions } from '../BookActionsContext';
import type { BookAppChrome } from '../BookAppChrome';
import { PhoneViewerHeader } from '../PhoneHeader';
import { PILL, PILL_OUTLINE } from '../sharingStyles';
import { SingleChapterBook } from '../SingleChapterBook';
import { archiveLabel } from './archiveLabel';

interface Props {
  chapter: JournalArchivedChapterDto;
  trip: JournalTripDto | undefined;
  book: JournalBookDocument;
  displayName: string;
  today: string;
  mode: BookMode;
  landscapePhone: boolean;
  renderHeader?(chrome: BookHeaderChrome): React.ReactNode;
  app?: BookAppChrome;
  openCountry: BookActions['openCountry'];
  onClose(): void;
}

export function ArchivedChapterView({ chapter, trip, book, displayName, today, mode, landscapePhone, renderHeader, app, openCountry, onClose }: Props) {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const { data, error, refetch } = useArchivedChapter(chapter);
  const gone = error instanceof ApiError && error.status === 404;
  const close = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => close.current?.focus({ preventScroll: true }), []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      onCloseRef.current();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!gone) return;
    // Exact: the chapter's own query key sits below the list's and would be asked again for ever.
    void queryClient.invalidateQueries({ queryKey: JOURNAL_ARCHIVE_KEY, exact: true });
    void queryClient.invalidateQueries({ queryKey: JOURNAL_QUERY_KEY });
  }, [gone, queryClient]);

  const label = (
    <span className="flex min-w-0 items-center gap-1.5 text-[13px] font-semibold leading-tight text-[var(--book-desk-ink)]">
      <Lock aria-hidden="true" width={14} height={14} className="shrink-0" />
      <span className="min-w-0">{t('book.archive.readOnly', { label: archiveLabel(t, i18n.language, chapter) })}</span>
    </span>
  );
  const closeButton = (
    <button ref={close} type="button" className={`${PILL(false)} ${TOUCH_HIT} mx-1`} style={PILL_OUTLINE} onClick={onClose}>
      <X aria-hidden="true" width={14} height={14} />
      {t('book.archive.close')}
    </button>
  );
  const phone = mode === 'single';
  const phoneBar = phone ? <PhoneViewerHeader logo={app?.logo} label={label} end={closeButton} /> : undefined;
  const failed = gone || (error !== null && !data) || !trip;

  return (
    <>
      {!phone && (
        <div className="contents">
          {renderHeader?.({
            center: <div className="absolute left-1/2 top-1/2 max-w-[50%] -translate-x-1/2 -translate-y-1/2">{label}</div>,
            actions: closeButton,
          })}
        </div>
      )}
      <main className="flex min-h-0 flex-1 flex-col overflow-hidden" style={data && !failed ? undefined : { background: 'var(--book-weave), var(--book-desk)' }}>
        {data && !failed ? (
          <SingleChapterBook
            trip={trip}
            documentJson={data.documentJson}
            today={today}
            book={book}
            displayName={displayName}
            mode={mode}
            landscapePhone={landscapePhone}
            skipCover
            title={chapter.tripTitle}
            header={phone ? () => phoneBar : undefined}
            openCountry={openCountry}
          />
        ) : (
          <>
            {phoneBar}
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-4 text-center text-[var(--book-desk-muted)]">
              {failed ? (
                <div role="alert">
                  <p>{t(gone ? 'book.archive.gone' : 'book.archive.openFailed')}</p>
                  {!gone && trip && (
                    <button type="button" className={`${PILL(false)} mt-3`} style={PILL_OUTLINE} onClick={() => void refetch()}>
                      {t('book.archive.retry')}
                    </button>
                  )}
                </div>
              ) : (
                <p role="status">{t('book.archive.opening')}</p>
              )}
            </div>
          </>
        )}
      </main>
    </>
  );
}
