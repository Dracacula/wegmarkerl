import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { chapterTitle } from '../domain/bookNavigation';
import type { BookLeaf } from '../domain/bookSequence';
import { chapterSharing, sharingFactsOf } from '../domain/chapterSharing';
import type { BookMode } from '../domain/stageScale';
import { useChapterLinks } from '../state/useChapterLinks';
import { useChapterMembership } from '../state/useChapterMembership';
import type { UseBookResult } from '../state/useBook';
import { ChapterMenu, type ChapterSurfaceName } from './ChapterMenu';
import { ChapterSettingsBody } from './ChapterSettingsBody';
import { chapterSettingsSubtitle, ChapterSettingsPopover } from './ChapterSettingsPopover';
import { ChapterSheet } from './ChapterSurface';
import type { DeskAction } from './DeskActions';
import { OptInBanner } from './OptInBanner';
import { PhoneDesignAction } from './PhoneDesignAction';
import { ShareChapterBody } from './ShareChapterBody';
import { ShareChapterPopover, type ShareSettings } from './ShareChapterPopover';

interface Inputs {
  book: UseBookResult;
  /** The leaves in view; only a chapter page carries these controls, so front matter and padding leaves are passed over. */
  leaves: readonly (BookLeaf | undefined)[];
  mode: BookMode;
  design: boolean;
  openFillMode(tripId: string, returnFocusTo: HTMLElement | null): void;
}

const focusBook = () => document.querySelector<HTMLElement>('[data-testid="book"]')?.focus({ preventScroll: true });

/** Share, chapter settings and the editor's opt-in for the chapter in view: on the desk the Share menu (with the settings inside; a role without Share gets a settings button) and a banner, on the phone a menu (an icon while designing) and bottom sheets. */
export function useChapterSharingChrome({ book, leaves, mode, design, openFillMode }: Inputs) {
  const { t } = useTranslation();
  const [surface, setSurface] = useState<ChapterSurfaceName | null>(null);
  const membership = useChapterMembership(book.chapter);

  const tripOf = (leaf: BookLeaf | undefined) => (leaf?.tripId ? book.trips.find((candidate) => candidate.tripId === leaf.tripId) : undefined);
  const leaf = leaves.find((candidate) => sharingFactsOf(tripOf(candidate), candidate?.kind).onChapterPage);
  const trip = tripOf(leaf);
  const sharing = chapterSharing(sharingFactsOf(trip, leaf?.kind));
  const tripId = trip?.tripId ?? '';

  useEffect(() => setSurface(null), [tripId]);
  const open = surface === 'share' && sharing.share !== 'none' ? 'share' : surface === 'settings' && sharing.hasSettings ? 'settings' : null;
  const close = () => setSurface(null);

  const links = useChapterLinks({ tripId, enabled: open === 'share' && sharing.share === 'create', untitled: t('book.share.untitled') });

  if (!trip) return { deskItems: [] as DeskAction[], banner: undefined, phoneMenu: undefined, phoneDesignAction: undefined, sheets: undefined };

  const chapterName = chapterTitle(trip, book.book.doc);
  const fillMode = book.chapter(tripId)?.doc.fillMode ?? 'autopilot';
  const desk = mode === 'spread';

  const access = sharing.share;
  const deskSettings: ShareSettings | undefined = sharing.hasSettings ? { ...membership, sharing, fillMode, onOpenFill: (returnFocusTo) => openFillMode(tripId, returnFocusTo) } : undefined;
  const shareAction: DeskAction[] =
    desk && access !== 'none'
      ? [
          {
            id: 'share',
            render: (folded) => (
              <ShareChapterPopover
                trip={trip}
                access={access}
                links={links}
                today={book.today}
                chapterName={chapterName}
                design={design}
                iconOnly={folded}
                open={open === 'share'}
                onOpenChange={(next) => setSurface(next ? 'share' : null)}
                settings={deskSettings}
              />
            ),
          },
        ]
      : [];
  const settingsAction: DeskAction[] =
    desk && access === 'none' && sharing.hasSettings
      ? [
          {
            id: 'chapterSettings',
            render: () => (
              <ChapterSettingsPopover
                trip={trip}
                sharing={sharing}
                fillMode={fillMode}
                chapterName={chapterName}
                design={design}
                open={open === 'settings'}
                onOpenChange={(next) => setSurface(next ? 'settings' : null)}
                onOpenFill={(returnFocusTo) => openFillMode(tripId, returnFocusTo)}
                {...membership}
              />
            ),
          },
        ]
      : [];
  const deskItems = [...shareAction, ...settingsAction];

  const banner: ReactNode = sharing.optIn ? (
    <OptInBanner trip={trip} layout={desk ? 'pill' : 'card'} chooseMembership={membership.chooseMembership} onChosen={focusBook} />
  ) : undefined;

  const hasMenu = !desk && (sharing.share !== 'none' || sharing.hasSettings);
  const onOpen = (name: ChapterSurfaceName) => setSurface(name);

  const sheets: ReactNode = desk ? undefined : (
    <>
      {access !== 'none' && (
        <ChapterSheet open={open === 'share'} onOpenChange={(next) => !next && close()} title={t('book.share.title')} subtitle={chapterName} testId="share-sheet" onEscapeKeyDown={(event) => {
          if (links.confirmingId === null) return;
          event.preventDefault();
          links.keep();
        }}>
          <ShareChapterBody trip={trip} access={access} links={links} today={book.today} sheet onOpenSettings={() => setSurface('settings')} />
        </ChapterSheet>
      )}
      {sharing.hasSettings && (
        <ChapterSheet open={open === 'settings'} onOpenChange={(next) => !next && close()} title={t('book.chapterSettings.title')} subtitle={chapterSettingsSubtitle(t, sharing, chapterName)} testId="chapter-settings-sheet">
          <ChapterSettingsBody
            trip={trip}
            sharing={sharing}
            fillMode={fillMode}
            setSharedEnabled={membership.setSharedEnabled}
            chooseMembership={membership.chooseMembership}
            onOpenFill={() => {
              close();
              openFillMode(tripId, null);
            }}
          />
        </ChapterSheet>
      )}
    </>
  );

  return {
    deskItems,
    banner,
    phoneMenu: hasMenu && !design ? <ChapterMenu sharing={sharing} onOpen={onOpen} /> : undefined,
    phoneDesignAction: hasMenu && design ? <PhoneDesignAction surface={access !== 'none' ? 'share' : 'settings'} onOpen={onOpen} /> : undefined,
    sheets,
  };
}
