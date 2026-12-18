import { useTranslation } from 'react-i18next';
import { Button, Dialog } from '@/components/ui';
import type { JournalTripDto } from '@/lib/types';
import type { JournalPageDocV2 } from '../domain/chapterTypes';

export interface MoveTarget {
  page: JournalPageDocV2;
  number: number | null;
}

export function pageTitle(page: JournalPageDocV2, trip: JournalTripDto, t: (key: string, opts?: Record<string, unknown>) => string): string {
  if (page.kind === 'opener') return trip.title;
  if (page.kind === 'custom') return t('book.design.move.custom');
  const day = (trip.days ?? []).find((d) => d.dayId === page.dayId);
  return day?.title.trim() || t('book.page.day', { number: page.dayNumber ?? day?.dayNumber ?? '' });
}

interface Props {
  open: boolean;
  trip: JournalTripDto | undefined;
  targets: readonly MoveTarget[];
  currentPageId: string | null;
  onChoose(pageId: string): void;
  onClose(): void;
}

/** Keyboard and screen-reader route across pages: same chapter only, the current page is shown but not choosable. */
export function MoveToPageDialog({ open, trip, targets, currentPageId, onChoose, onClose }: Props) {
  const { t } = useTranslation();
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !next && onClose()}
      title={t('book.design.move.title')}
      size="sm"
      footer={
        <Button variant="secondary" onClick={onClose}>
          {t('book.design.move.cancel')}
        </Button>
      }
    >
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {trip &&
          targets.map(({ page, number }) => {
            const here = page.id === currentPageId;
            return (
              <li key={page.id}>
                <button
                  type="button"
                  data-testid={`move-target-${page.id}`}
                  disabled={here}
                  onClick={() => onChoose(page.id)}
                  className="flex w-full min-w-0 items-baseline gap-2 rounded-md border-0 bg-transparent px-3 py-2 text-left text-sm hover:bg-[var(--book-brass-soft)] disabled:opacity-60"
                >
                  <b className="shrink-0 font-semibold tabular-nums">{number ?? '–'}</b>
                  <span className="min-w-0 flex-1 break-words">{pageTitle(page, trip, t)}</span>
                  {here && <span className="shrink-0 text-xs">{t('book.design.move.here')}</span>}
                </button>
              </li>
            );
          })}
      </ul>
    </Dialog>
  );
}
