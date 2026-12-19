import { Check, LoaderCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PHONE_SAVE_ICON } from '../config/shell';
import type { UseBookResult } from '../state/useBook';
import { saveState } from './saveState';
import { SyncBar, type SyncBarEntry } from './SyncBar';

interface Props {
  book: Pick<UseBookResult, 'chapter'>;
  chapters: readonly SyncBarEntry[];
  iconOnly: boolean;
  /** The phone design bar's quiet check: smaller, in muted ink. */
  compact?: boolean;
}

export function SaveStatus({ book, chapters, iconOnly, compact = false }: Props) {
  const { t } = useTranslation();
  const state = saveState(book, chapters.map((entry) => entry.tripId));
  if (state === 'failing') return <SyncBar book={book} chapters={chapters} iconOnly={iconOnly} touch={compact} />;

  const saving = state === 'saving';
  const label = t(saving ? 'book.saveStatus.saving' : 'book.saveStatus.saved');
  const Icon = saving ? LoaderCircle : Check;
  return (
    <span
      role="status"
      data-testid="save-status"
      data-state={state}
      title={label}
      className={`inline-flex h-[22px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap text-[12.5px] font-medium text-[var(--book-desk-muted)] ${iconOnly ? 'w-[22px]' : ''}`}
    >
      <Icon aria-hidden="true" width={compact ? PHONE_SAVE_ICON : 15} height={compact ? PHONE_SAVE_ICON : 15} className={saving ? 'animate-spin text-[var(--book-brass-ink)] motion-reduce:animate-none' : compact ? 'text-[var(--book-desk-muted)]' : 'text-[var(--book-green-ink)]'} />
      <span className={iconOnly ? 'sr-only' : ''}>{label}</span>
    </span>
  );
}
