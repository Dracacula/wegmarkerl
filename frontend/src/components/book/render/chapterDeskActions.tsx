import type { JournalTripDto } from '@/lib/types';
import type { useChapterLinks } from '../state/useChapterLinks';
import type { ChapterSharing } from '../domain/chapterSharing';
import type { ChapterSurfaceName } from './ChapterSurfaceName';
import { ChapterSettingsPopover } from './ChapterSettingsPopover';
import type { DeskAction } from './DeskActions';
import { ShareChapterPopover, type ShareSettings } from './ShareChapterPopover';
import { TogetherPopover } from './together/TogetherPopover';
import type { TogetherProps } from './together/useTogetherPanel';

interface Inputs {
  trip: JournalTripDto;
  chapterName: string;
  design: boolean;
  today: string;
  tripHref: string | undefined;
  links: ReturnType<typeof useChapterLinks>;
  sharing: ChapterSharing;
  settings: ShareSettings;
  together: TogetherProps;
  initials: readonly string[];
  open: ChapterSurfaceName | null;
  setSurface(next: ChapterSurfaceName | null): void;
}

function togetherAction({ design, initials, together, open, setSurface }: Inputs): DeskAction {
  return {
    id: 'together',
    render: (folded) => (
      <TogetherPopover {...together} initials={initials} design={design} iconOnly={folded} open={open === 'together'} onOpenChange={(next) => setSurface(next ? 'together' : null)} />
    ),
  };
}

/** A chapter has one button for share and settings: share where it can be shared, else its settings. */
function shareOrSettingsActions({ trip, chapterName, design, today, tripHref, links, sharing, settings, open, setSurface }: Inputs): DeskAction[] {
  const access = sharing.share;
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
            settings={sharing.hasSettings ? settings : undefined}
            tripHref={tripHref}
          />
        ),
      },
    ];
  }
  if (!sharing.hasSettings) return [];
  return [
    {
      id: 'chapterSettings',
      render: () => (
        <ChapterSettingsPopover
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

export function chapterDeskActions(inputs: Inputs): DeskAction[] {
  return [...(inputs.sharing.together ? [togetherAction(inputs)] : []), ...shareOrSettingsActions(inputs)];
}
