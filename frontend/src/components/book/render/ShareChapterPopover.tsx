import { Share2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { JournalTripDto } from '@/lib/types';
import { DESK_BUTTON, FOCUS } from '../config/shell';
import type { ChapterSharing, ShareSurfaceAccess } from '../domain/chapterSharing';
import type { FillMode } from '../domain/chapterTypes';
import type { useChapterMembership } from '../state/useChapterMembership';
import type { ChapterLinks } from '../state/useChapterLinks';
import { ChapterSettingsBody, chapterSettingsSubtitle } from './ChapterSettingsBody';
import { ChapterPopover } from './ChapterSurface';
import { keepOnEscape, ShareChapterBody } from './ShareChapterBody';
import { chromeButtonStyle } from './chromeButtonStyle';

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
  const label = t('book.share.button');
  return (
    <ChapterPopover
      open={open}
      onOpenChange={onOpenChange}
      design={design}
      tripHref={tripHref}
      onEscapeKeyDown={keepOnEscape(links)}
      title={t('book.share.title')}
      subtitle={chapterName}
      testId="share-popover"
      trigger={
        <button
          type="button"
          data-testid="share-open"
          aria-label={label}
          title={label}
          className={`${DESK_BUTTON} ${iconOnly ? 'w-8 p-0' : 'px-3.5'} ${FOCUS}`}
          style={chromeButtonStyle({ open })}
        >
          <Share2 aria-hidden="true" width={16} height={16} className="shrink-0 text-[var(--book-brass-ink)]" />
          {!iconOnly && <span className="min-w-0 truncate whitespace-nowrap">{label}</span>}
        </button>
      }
    >
      {(leaveFor) => (
        <>
          <ShareChapterBody trip={trip} access={access} links={links} today={today} sheet={false} />
          {settings && (
            <section data-testid="share-chapter-settings" aria-labelledby="share-settings-heading" className="mt-4 border-t border-[var(--book-rule)] pt-3.5">
              <h3 id="share-settings-heading" className="m-0 text-base font-semibold text-[var(--book-ink)]">
                {t('book.chapterSettings.title')}
              </h3>
              <p className="m-0 mb-3 mt-0.5 text-[13px] leading-snug text-[var(--book-ink-3)]">{chapterSettingsSubtitle(t, settings.sharing, chapterName)}</p>
              <ChapterSettingsBody {...settings} trip={trip} onOpenFill={() => leaveFor(settings.onOpenFill)} />
            </section>
          )}
        </>
      )}
    </ChapterPopover>
  );
}
