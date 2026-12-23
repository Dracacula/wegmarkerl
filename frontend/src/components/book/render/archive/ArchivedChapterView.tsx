import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { Lock, Trash2, X } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { JOURNAL_QUERY_KEY } from '@/lib/atlasCache';
import type { JournalArchivedChapterDto, JournalTripDto } from '@/lib/types';
import { useBackLayer } from '@/lib/backLayers';
import { JOURNAL_ARCHIVE_KEY } from '../../config/membership';
import { FOCUS, TOUCH_HIT } from '../../config/shell';
import type { JournalBookDocument } from '../../domain/bookDocument';
import type { BookMode } from '../../domain/stageScale';
import type { BookHeaderChrome } from '../../JournalBook';
import { useArchivedChapter, useJournalArchive } from '../../state/useJournalArchive';
import type { BookActions } from '../BookActionsContext';
import type { BookAppChrome } from '../BookAppChrome';
import { PhoneViewerHeader } from '../PhoneHeader';
import { PILL, PILL_DANGER, PILL_OUTLINE } from '../sharingStyles';
import { SingleChapterBook } from '../SingleChapterBook';
import { archiveLabel } from './archiveLabel';
import { DeleteArchivedConfirm } from './DeleteArchivedConfirm';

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
  onDeleted(): void;
}

export function ArchivedChapterView({ chapter, trip, book, displayName, today, mode, landscapePhone, renderHeader, app, openCountry, onClose, onDeleted }: Props) {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  useBackLayer();
  const { data, error, refetch } = useArchivedChapter(chapter);
  const { chapters: siblings, remove } = useJournalArchive({ enabled: true });
  const [asking, setAsking] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteFailed, setDeleteFailed] = useState(false);
  const trash = useRef<HTMLButtonElement>(null);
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

  const name = archiveLabel(t, i18n.language, chapter, siblings);
  const keep = () => {
    setAsking(false);
    setDeleteFailed(false);
    trash.current?.focus({ preventScroll: true });
  };
  const confirm = async () => {
    setDeleting(true);
    setDeleteFailed(false);
    const done = await remove(chapter);
    setDeleting(false);
    if (done) onDeleted();
    else setDeleteFailed(true);
  };

  const label = (
    <span className="flex min-w-0 items-center gap-1.5 text-[13px] font-semibold leading-tight text-[var(--book-desk-ink)]">
      <Lock aria-hidden="true" width={14} height={14} className="shrink-0" />
      <span className="min-w-0">{t('book.archive.readOnly', { label: name })}</span>
    </span>
  );
  const buttons = (
    <>
      {!gone && (
        <button
          ref={trash}
          type="button"
          aria-label={t('book.archive.delete', { label: name })}
          title={t('book.archive.delete', { label: name })}
          aria-expanded={asking}
          className={`${TOUCH_HIT} grid size-8 shrink-0 place-items-center rounded-full border-0 bg-transparent p-0 text-[var(--book-danger-ink)] ${FOCUS}`}
          onClick={() => setAsking(true)}
        >
          <Trash2 aria-hidden="true" width={16} height={16} />
        </button>
      )}
      <button ref={close} type="button" className={`${PILL(false)} ${TOUCH_HIT} mx-1`} style={PILL_OUTLINE} onClick={onClose}>
        <X aria-hidden="true" width={14} height={14} />
        {t('book.archive.close')}
      </button>
    </>
  );
  const phone = mode === 'single';
  const phoneBar = phone ? <PhoneViewerHeader logo={app?.logo} label={label} end={buttons} /> : undefined;
  const failed = gone || (error !== null && !data) || !trip;

  return (
    <>
      {!phone && (
        <div className="contents">
          {renderHeader?.({
            center: landscapePhone ? label : <div className="absolute left-1/2 top-1/2 max-w-[50%] -translate-x-1/2 -translate-y-1/2">{label}</div>,
            actions: buttons,
          })}
        </div>
      )}
      <main className="relative flex min-h-0 flex-1 flex-col overflow-hidden" style={data && !failed ? undefined : { background: 'var(--book-weave), var(--book-desk)' }}>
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
        {asking && (
          <div
            className={`absolute z-[60] ${phone ? 'inset-x-0 bottom-0 rounded-t-[16px] bg-[var(--book-tray)] px-4 pb-[calc(20px+var(--safe-bottom))] pt-[18px] shadow-[var(--book-shadow-tray)]' : 'right-3 top-2 w-[340px] rounded-[12px] bg-[var(--book-pop)] p-3.5 shadow-[var(--book-shadow-pop)]'}`}
          >
            <DeleteArchivedConfirm
              links={chapter.shareLinkCount}
              busy={deleting}
              failed={deleteFailed}
              onKeep={keep}
              onDelete={() => void confirm()}
              framed={false}
              className={`${PILL(phone)} disabled:opacity-60`}
              styles={{ keep: PILL_OUTLINE, delete: PILL_DANGER }}
            />
          </div>
        )}
      </main>
    </>
  );
}
