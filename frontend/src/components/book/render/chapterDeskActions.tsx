import type { JournalTripDto } from '@/lib/types';
import type { useChapterLinks } from '../state/useChapterLinks';
import type { ChapterSurfaceName } from './ChapterSurfaceName';
import { ChapterSettingsPopover } from './ChapterSettingsPopover';
import type { DeskAction } from './DeskActions';
import { ShareChapterPopover, type ShareSettings } from './ShareChapterPopover';

interface Inputs {
  trip: JournalTripDto;
  chapterName: string;
  design: boolean;
  today: string;
  tripHref: string | undefined;
  links: ReturnType<typeof useChapterLinks>;
  settings: ShareSettings;
  open: ChapterSurfaceName | null;
  setSurface(next: ChapterSurfaceName | null): void;
}

/** A chapter has one desk button: share where it can be shared, else its settings. */
export function chapterDeskActions({ trip, chapterName, design, today, tripHref, links, settings, open, setSurface }: Inputs): DeskAction[] {
  const access = settings.sharing.share;
  if (access !== 'none') {
    return [
      {
        id: 'share',
        render: (folded) => (
          <ShareChapterPopover
            trip={trip}
            access={access}
            links={links}
            today={today}
            chapterName={chapterName}
            design={design}
            iconOnly={folded}
            open={open === 'share'}
            onOpenChange={(next) => setSurface(next ? 'share' : null)}
            settings={settings.sharing.hasSettings ? settings : undefined}
            tripHref={tripHref}
          />
        ),
      },
    ];
  }
  if (!settings.sharing.hasSettings) return [];
  return [
    {
      id: 'chapterSettings',
      render: () => (
        <ChapterSettingsPopover
          trip={trip}
          chapterName={chapterName}
          design={design}
          open={open === 'settings'}
          onOpenChange={(next) => setSurface(next ? 'settings' : null)}
          tripHref={tripHref}
          {...settings}
        />
      ),
    },
  ];
}
