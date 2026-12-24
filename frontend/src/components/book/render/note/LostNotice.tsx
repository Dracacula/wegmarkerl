import { useTranslation } from 'react-i18next';
import type { Note } from './noteModel';
import { useDismissed } from './noteStore';

/** Above the book while the card is open; without the card the waiting page says it. */
export function LostNotice({ note }: { note: Note }) {
  const { t } = useTranslation();
  if (useDismissed(note.key)) return null;
  return (
    <p
      role="alert"
      data-testid="lost-notice"
      className="absolute inset-x-3 top-1.5 z-[4] m-0 mx-auto w-fit max-w-[420px] rounded-lg bg-[var(--book-danger-soft)] px-3 py-2 font-sans text-[12.5px] font-semibold leading-[1.4] text-[var(--book-danger-ink)]"
    >
      {t('book.note.lost')}
    </p>
  );
}
