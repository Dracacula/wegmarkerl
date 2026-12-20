import { Share2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { JournalTripDto } from '@/lib/types';
import { FOCUS } from '../config/shell';
import type { ChapterSharing, ShareSurfaceAccess } from '../domain/chapterSharing';
import type { FillMode } from '../domain/chapterTypes';
import type { useChapterMembership } from '../state/useChapterMembership';
import type { ChapterLinks } from '../state/useChapterLinks';
import { ChapterSettingsBody } from './ChapterSettingsBody';
import { chapterSettingsSubtitle } from './ChapterSettingsPopover';
import { OpenTripLink } from './OpenTripLink';
import { ChapterPopover } from './ChapterSurface';
import { ShareChapterBody } from './ShareChapterBody';
import { useSurfaceOffset } from './useSurfaceOffset';

type Membership = ReturnType<typeof useChapterMembership>;

/** What the chapter settings section needs; absent for a role without settings. */
export interface ShareSettings extends Membership {
  sharing: ChapterSharing;
  fillMode: FillMode;
  onOpenFill(returnFocusTo: HTMLElement | null): void;
}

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
  settings?: ShareSettings;
  tripHref?: string;
}

export function ShareChapterPopover({ trip, access, links, today, chapterName, design, iconOnly, open, onOpenChange, settings, tripHref }: Props) {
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
      <ShareChapterBody trip={trip} access={access} links={links} today={today} sheet={false} />
      {settings && (
        <section data-testid="share-chapter-settings" aria-labelledby="share-settings-heading" className="mt-4 border-t border-[var(--book-rule)] pt-3.5">
          <h3 id="share-settings-heading" className="m-0 text-[15px] font-semibold text-[var(--book-ink)]" style={{ fontFamily: 'var(--font-serif)' }}>
            {t('book.chapterSettings.title')}
          </h3>
          <p className="m-0 mb-3 mt-0.5 text-[13px] leading-snug text-[var(--book-ink-3)]">{chapterSettingsSubtitle(t, settings.sharing, chapterName)}</p>
          <ChapterSettingsBody
            trip={trip}
            sharing={settings.sharing}
            fillMode={settings.fillMode}
            setSharedEnabled={settings.setSharedEnabled}
            chooseMembership={settings.chooseMembership}
            onOpenFill={() => {
              onOpenChange(false);
              settings.onOpenFill(trigger.current);
            }}
          />
        </section>
      )}
      {tripHref && (
        <div className="mt-3 border-0 border-t border-solid border-[var(--book-rule)] pt-2">
          <OpenTripLink href={tripHref} testId="open-trip" onNavigate={() => onOpenChange(false)} />
        </div>
      )}
    </ChapterPopover>
  );
}
