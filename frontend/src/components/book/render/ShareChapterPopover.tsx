import { Share2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { JournalTripDto } from '@/lib/types';
import { FOCUS } from '../config/shell';
import type { ShareSurfaceAccess } from '../domain/chapterSharing';
import type { ChapterLinks } from '../state/useChapterLinks';
import { ChapterPopover } from './ChapterSurface';
import { ShareChapterBody } from './ShareChapterBody';
import { useSurfaceOffset } from './useSurfaceOffset';

interface Props {
  trip: JournalTripDto;
  access: ShareSurfaceAccess;
  links: ChapterLinks;
  today: string;
  chapterName: string;
  design: boolean;
  iconOnly: boolean;
  open: boolean;
  onOpenChange(open: boolean): void;
  onOpenSettings(): void;
}

export function ShareChapterPopover({ trip, access, links, today, chapterName, design, iconOnly, open, onOpenChange, onOpenSettings }: Props) {
  const { t } = useTranslation();
  const { trigger, offset, measure } = useSurfaceOffset(design);
  const label = t('book.share.button');
  return (
    <ChapterPopover
      open={open}
      onOpenChange={(next) => {
        if (next) measure();
        onOpenChange(next);
      }}
      sideOffset={offset}
      onEscapeKeyDown={(event) => {
        if (links.confirmingId === null) return;
        event.preventDefault();
        links.keep();
      }}
      title={t('book.share.title')}
      subtitle={chapterName}
      testId="share-popover"
      trigger={
        <button
          ref={trigger}
          type="button"
          data-testid="share-open"
          aria-label={label}
          title={label}
          className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-full border-0 text-sm font-semibold ${iconOnly ? 'w-8 p-0' : 'px-3.5'} ${FOCUS}`}
          style={{ background: 'var(--book-pop)', color: 'var(--book-ink)', boxShadow: open ? '0 0 0 1.5px var(--book-brass)' : '0 0 0 1px var(--book-rule-strong)' }}
        >
          <Share2 aria-hidden="true" width={16} height={16} className="shrink-0 text-[var(--book-brass-ink)]" />
          {!iconOnly && <span className="min-w-0 truncate whitespace-nowrap">{label}</span>}
        </button>
      }
    >
      <ShareChapterBody trip={trip} access={access} links={links} today={today} sheet={false} onOpenSettings={onOpenSettings} />
    </ChapterPopover>
  );
}
