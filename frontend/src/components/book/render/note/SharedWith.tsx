import { useTranslation } from 'react-i18next';
import type { JournalTripDto } from '@/lib/types';
import { FOCUS } from '../../config/shell';
import { useBookActions } from '../BookActionsContext';
import { listNames } from './noteModel';

/** "with Lena and Jonas" on the chapter's first page. Share links offer no Together, so they never show it. */
export function SharedWith({ trip }: { trip: JournalTripDto }) {
  const { t } = useTranslation();
  const openTogether = useBookActions()?.openTogether;
  const sharing = trip.sharing;
  if (!openTogether || !sharing?.inSharedChapter || sharing.sharedWith.length === 0) return null;
  const names = listNames(t, sharing.sharedWith);
  return (
    <button
      type="button"
      data-testid="book-shared-with"
      aria-label={t('book.note.withOpen', { names })}
      onClick={() => openTogether()}
      className={`relative min-w-0 border-0 bg-transparent p-0 text-[14px] leading-[1.2] text-[var(--book-ink-2)] underline decoration-dotted decoration-1 underline-offset-[3px] after:absolute after:-inset-x-2 after:-inset-y-3 ${FOCUS}`}
      style={{ fontFamily: 'var(--font-hand)' }}
    >
      <span className="block truncate">{t('book.note.with', { names })}</span>
    </button>
  );
}
