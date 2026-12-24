import type { RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import type { JournalTripDto } from '@/lib/types';
import type { ChapterSharing } from '../domain/chapterSharing';
import type { useChapterLinks } from '../state/useChapterLinks';
import { ChapterSettingsBody, chapterSettingsSubtitle } from './ChapterSettingsBody';
import { ChapterSheet } from './ChapterSurface';
import type { ChapterSurfaceName } from './ChapterSurfaceName';
import { keepOnEscape, ShareChapterBody } from './ShareChapterBody';
import type { ShareSettings } from './ShareChapterPopover';
import { TogetherSheet } from './together/TogetherSheet';
import type { TogetherProps } from './together/useTogetherPanel';

interface Props {
  trip: JournalTripDto;
  chapterName: string;
  today: string;
  links: ReturnType<typeof useChapterLinks>;
  sharing: ChapterSharing;
  settings: ShareSettings;
  together: TogetherProps;
  open: ChapterSurfaceName | null;
  setSurface(next: ChapterSurfaceName | null, returnFocusTo?: HTMLElement | null): void;
  returnFocus: RefObject<HTMLElement | null>;
}

export function ChapterSheets({ trip, chapterName, today, links, sharing, settings, together, open, setSurface, returnFocus }: Props) {
  const { t } = useTranslation();
  const access = sharing.share;
  const close = () => setSurface(null, returnFocus.current);
  const giveBackFocus = (event: Event) => {
    if (!returnFocus.current?.isConnected) return;
    event.preventDefault();
    returnFocus.current.focus();
  };
  return (
    <>
      {access !== 'none' && (
        <ChapterSheet
          open={open === 'share'}
          onOpenChange={(next) => !next && close()}
          title={t('book.share.title')}
          subtitle={chapterName}
          testId="share-sheet"
          onEscapeKeyDown={keepOnEscape(links)}
          onCloseAutoFocus={giveBackFocus}
        >
          <ShareChapterBody trip={trip} access={access} links={links} today={today} sheet />
        </ChapterSheet>
      )}
      {sharing.hasSettings && (
        <ChapterSheet
          open={open === 'settings'}
          onOpenChange={(next) => !next && close()}
          title={t('book.chapterSettings.title')}
          subtitle={chapterSettingsSubtitle(t, settings.ownChapter, chapterName)}
          testId="chapter-settings-sheet"
          onCloseAutoFocus={giveBackFocus}
        >
          <ChapterSettingsBody
            fillMode={settings.fillMode}
            onOpenFill={() => {
              close();
              settings.onOpenFill(null);
            }}
          />
        </ChapterSheet>
      )}
      {sharing.together && <TogetherSheet {...together} open={open === 'together'} onOpenChange={(next) => !next && close()} onCloseAutoFocus={giveBackFocus} />}
    </>
  );
}
