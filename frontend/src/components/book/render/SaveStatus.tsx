import { Check, LoaderCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { HEADER_FOLD } from '../config/headerFold';
import type { UseBookResult } from '../state/useBook';
import { saveState } from './saveState';
import { SyncBar, type SyncBarEntry } from './SyncBar';

interface Props {
  book: Pick<UseBookResult, 'chapter'>;
  chapters: readonly SyncBarEntry[];
  /** The header folds the word away; the state keeps its name. */
  iconOnly: boolean;
}

/** Saved, Saving… or, when a chapter's save was refused, the sync problem button with its popover. */
export function SaveStatus({ book, chapters, iconOnly }: Props) {
  const { t } = useTranslation();
  const state = saveState(book, chapters.map((entry) => entry.tripId));
  if (state === 'failing') return <SyncBar book={book} chapters={chapters} iconOnly={iconOnly} />;

  const saving = state === 'saving';
  const label = t(saving ? 'book.saveStatus.saving' : 'book.saveStatus.saved');
  const Icon = saving ? LoaderCircle : Check;
  return (
    <span
      role="status"
      data-testid="save-status"
      data-state={saving ? 'saving' : 'saved'}
      aria-label={label}
      title={label}
      className="inline-flex h-[22px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap text-[12.5px] font-medium text-[var(--book-desk-muted)]"
      style={iconOnly ? { width: HEADER_FOLD.iconPx.status } : undefined}
    >
      <Icon aria-hidden="true" width={15} height={15} className={saving ? 'animate-spin text-[var(--book-brass-ink)] motion-reduce:animate-none' : 'text-[var(--book-green-ink)]'} />
      {!iconOnly && <span aria-hidden="true">{label}</span>}
    </span>
  );
}
