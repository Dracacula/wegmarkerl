import { Check, LoaderCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { UseBookResult } from '../state/useBook';
import { saveState } from './saveState';
import { SyncBar, type SyncBarEntry } from './SyncBar';

interface Props {
  book: Pick<UseBookResult, 'chapter'>;
  chapters: readonly SyncBarEntry[];
  iconOnly: boolean;
  /** Read mode says nothing while all is saved. */
  design: boolean;
}

export function SaveStatus({ book, chapters, iconOnly, design }: Props) {
  const { t } = useTranslation();
  const state = saveState(book, chapters.map((entry) => entry.tripId));
  if (state === 'failing') return <SyncBar book={book} chapters={chapters} iconOnly={iconOnly} />;
  if (state === 'saved' && !design) return null;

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
      <Icon aria-hidden="true" width={15} height={15} className={saving ? 'animate-spin text-[var(--book-brass-ink)] motion-reduce:animate-none' : 'text-[var(--book-green-ink)]'} />
      <span className={iconOnly ? 'sr-only' : ''}>{label}</span>
    </span>
  );
}
