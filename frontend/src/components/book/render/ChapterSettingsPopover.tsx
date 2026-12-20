import { SlidersHorizontal } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { JournalTripDto } from '@/lib/types';
import { FOCUS } from '../config/shell';
import type { ChapterSharing } from '../domain/chapterSharing';
import type { FillMode } from '../domain/chapterTypes';
import type { useChapterMembership } from '../state/useChapterMembership';
import { ChapterSettingsBody } from './ChapterSettingsBody';
import { OpenTripLink } from './OpenTripLink';
import { ChapterPopover } from './ChapterSurface';
import { useSurfaceOffset } from './useSurfaceOffset';

type Membership = ReturnType<typeof useChapterMembership>;

interface Props extends Membership {
  trip: JournalTripDto;
  sharing: ChapterSharing;
  fillMode: FillMode;
  chapterName: string;
  design: boolean;
  open: boolean;
  onOpenChange(open: boolean): void;
  onOpenFill(returnFocusTo: HTMLElement | null): void;
  tripHref?: string;
}

export function chapterSettingsSubtitle(t: (key: string, options?: Record<string, unknown>) => string, sharing: ChapterSharing, chapterName: string): string {
  const { sharedSwitch, membershipChoice } = sharing.settings;
  return sharedSwitch || membershipChoice ? chapterName : t('book.chapterSettings.yourChapter', { title: chapterName });
}

export function ChapterSettingsPopover({ trip, sharing, fillMode, chapterName, design, open, onOpenChange, onOpenFill, setSharedEnabled, chooseMembership, tripHref }: Props) {
  const { t } = useTranslation();
  const { trigger, offset, measure } = useSurfaceOffset(design);
  const label = t('book.chapterSettings.button');
  return (
    <ChapterPopover
      open={open}
      onOpenChange={(next) => {
        if (next) measure();
        onOpenChange(next);
      }}
      sideOffset={offset}
      title={t('book.chapterSettings.title')}
      subtitle={chapterSettingsSubtitle(t, sharing, chapterName)}
      testId="chapter-settings-popover"
      trigger={
        <button
          ref={trigger}
          type="button"
          data-testid="chapter-settings-open"
          aria-label={label}
          title={label}
          className={`inline-flex size-8 items-center justify-center rounded-full border-0 p-0 ${FOCUS}`}
          style={{ background: 'var(--book-pop)', color: 'var(--book-ink)', boxShadow: open ? '0 0 0 1.5px var(--book-brass)' : '0 0 0 1px var(--book-rule-strong)' }}
        >
          <SlidersHorizontal aria-hidden="true" width={16} height={16} className="text-[var(--book-brass-ink)]" />
        </button>
      }
    >
      <ChapterSettingsBody
        trip={trip}
        sharing={sharing}
        fillMode={fillMode}
        setSharedEnabled={setSharedEnabled}
        chooseMembership={chooseMembership}
        onOpenFill={() => {
          onOpenChange(false);
          onOpenFill(trigger.current);
        }}
      />
      {tripHref && (
        <div className="mt-3 border-0 border-t border-solid border-[var(--book-rule)] pt-2">
          <OpenTripLink href={tripHref} testId="open-trip" onNavigate={() => onOpenChange(false)} />
        </div>
      )}
    </ChapterPopover>
  );
}
