import { Copy } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { JournalTripDto } from '@/lib/types';
import { BOOK_SCALE_VAR } from '../../config/shell';
import type { BookLeaf } from '../../domain/bookSequence';
import type { UseBookResult } from '../../state/useBook';
import { COPY_DATE_FORMAT, PAGE_BUTTON_PX } from './config';
import { NoteAlert, NoteButton } from './NoteButton';
import { noteOf } from './noteModel';
import { useDismissed } from './noteStore';
import { useNoteAction } from './useNoteAction';

interface Props {
  trip: JournalTripDto;
  leafKind: BookLeaf['kind'];
  title: string;
  chapterOf: UseBookResult['chapter'];
  lost: boolean;
}

/** What a chapter shows while only a copy waits. An open card takes its place. */
export function WaitingPage({ trip, leafKind, title, chapterOf, lost }: Props) {
  const { t, i18n } = useTranslation();
  const note = noteOf(trip, leafKind);
  const dismissed = useDismissed(note?.key ?? null);
  const { busy, run, error } = useNoteAction(chapterOf, trip.tripId);
  const createdAt = trip.sharing?.waitingCopy?.createdAt;
  if ((note && !dismissed) || !createdAt) return null;

  return (
    <div data-testid="waiting-page" className="absolute inset-0 flex flex-col items-center px-12 pt-12 text-center [overflow-wrap:anywhere]">
      <h2 className="m-0 w-full text-left text-[31px] font-medium leading-[34px]">{title}</h2>
      <div className="m-auto flex flex-col items-center gap-3">
        <p className="m-0 text-[24px]" style={{ fontFamily: 'var(--font-hand)' }}>
          {t('book.note.empty')}
        </p>
        <p className="m-0 font-sans text-[15px] text-[var(--book-ink-2)]">
          {t('book.note.waits', { at: new Intl.DateTimeFormat(i18n.language, COPY_DATE_FORMAT).format(new Date(createdAt)) })}
        </p>
        <NoteButton
          tone="green"
          height={`max(32px, calc(${PAGE_BUTTON_PX}px / var(${BOOK_SCALE_VAR}, 1)))`}
          pending={busy !== null}
          disabled={busy !== null}
          icon={<Copy aria-hidden="true" width={14} height={14} />}
          onClick={() => void run('Copy')}
        >
          {busy ? t('book.note.copying') : t('book.note.makeCopy')}
        </NoteButton>
        {lost && <NoteAlert>{t('book.note.lost')}</NoteAlert>}
        {error && <NoteAlert>{error}</NoteAlert>}
      </div>
    </div>
  );
}
