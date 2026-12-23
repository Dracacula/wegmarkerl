import { useTranslation } from 'react-i18next';
import type { JournalTripDto } from '@/lib/types';
import type { useChapterLinks } from '../state/useChapterLinks';
import { ChapterSettingsBody, chapterSettingsSubtitle } from './ChapterSettingsBody';
import { ChapterSheet } from './ChapterSurface';
import type { ChapterSurfaceName } from './ChapterSurfaceName';
import { keepOnEscape, ShareChapterBody } from './ShareChapterBody';
import type { ShareSettings } from './ShareChapterPopover';

interface Props {
  trip: JournalTripDto;
  chapterName: string;
  today: string;
  links: ReturnType<typeof useChapterLinks>;
  settings: ShareSettings;
  open: ChapterSurfaceName | null;
  setSurface(next: ChapterSurfaceName | null): void;
}

export function ChapterSheets({ trip, chapterName, today, links, settings, open, setSurface }: Props) {
  const { t } = useTranslation();
  const { sharing } = settings;
  const access = sharing.share;
  const close = () => setSurface(null);
  return (
    <>
      {access !== 'none' && (
        <ChapterSheet open={open === 'share'} onOpenChange={(next) => !next && close()} title={t('book.share.title')} subtitle={chapterName} testId="share-sheet" onEscapeKeyDown={keepOnEscape(links)}>
          <ShareChapterBody trip={trip} access={access} links={links} today={today} sheet onOpenSettings={() => setSurface('settings')} />
        </ChapterSheet>
      )}
      {sharing.hasSettings && (
        <ChapterSheet open={open === 'settings'} onOpenChange={(next) => !next && close()} title={t('book.chapterSettings.title')} subtitle={chapterSettingsSubtitle(t, sharing, chapterName)} testId="chapter-settings-sheet">
          <ChapterSettingsBody
            {...settings}
            trip={trip}
            onOpenFill={() => {
              close();
              settings.onOpenFill(null);
            }}
          />
        </ChapterSheet>
      )}
    </>
  );
}
