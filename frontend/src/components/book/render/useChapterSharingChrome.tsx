import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { chapterTitle } from '../domain/bookNavigation';
import type { BookLeaf } from '../domain/bookSequence';
import { chapterSharing, sharingFactsOf } from '../domain/chapterSharing';
import type { BookMode } from '../domain/stageScale';
import { useChapterLinks } from '../state/useChapterLinks';
import { useChapterMembership } from '../state/useChapterMembership';
import type { UseBookResult } from '../state/useBook';
import type { ChapterSurfaceName } from './ChapterSurfaceName';
import { chapterDeskActions } from './chapterDeskActions';
import { ChapterSheets } from './ChapterSheets';
import type { DeskAction } from './DeskActions';
import { tripHref as tripHrefOf } from './OpenTripLink';
import { OptInBanner } from './OptInBanner';
import type { ShareSettings } from './ShareChapterPopover';
import { focusBook } from '../selectors';

interface Inputs {
  book: UseBookResult;
  leaves: readonly (BookLeaf | undefined)[];
  mode: BookMode;
  design: boolean;
  openFillMode(tripId: string, returnFocusTo: HTMLElement | null): void;
}

export function useChapterSharingChrome({ book, leaves, mode, design, openFillMode }: Inputs) {
  const { t } = useTranslation();
  const [surface, setSurface] = useState<ChapterSurfaceName | null>(null);
  const membership = useChapterMembership(book.chapter);

  const tripOf = (leaf: BookLeaf | undefined) => (leaf?.tripId ? book.trips.find((candidate) => candidate.tripId === leaf.tripId) : undefined);
  const leaf = leaves.find((candidate) => sharingFactsOf(tripOf(candidate), candidate?.kind).onChapterPage);
  const trip = tripOf(leaf);
  const sharing = chapterSharing(sharingFactsOf(trip, leaf?.kind));
  const tripId = trip?.tripId ?? '';
  const tripHref = trip ? tripHrefOf(trip.tripId) : undefined;

  useEffect(() => setSurface(null), [tripId]);
  const open: ChapterSurfaceName | null = surface === 'share' && sharing.share !== 'none' ? 'share' : surface === 'settings' && sharing.hasSettings ? 'settings' : null;

  const links = useChapterLinks({ tripId, enabled: open === 'share' && sharing.share === 'create', untitled: t('book.share.untitled') });

  if (!trip) return { deskItems: [] as DeskAction[], banner: undefined, phoneMenu: undefined, phoneDesignAction: undefined, sheets: undefined };

  const chapterName = chapterTitle(trip, book.book.doc);
  const fillMode = book.chapter(tripId)?.doc.fillMode ?? 'autopilot';
  const desk = mode === 'spread';

  const settings: ShareSettings = { ...membership, sharing, fillMode, onOpenFill: (returnFocusTo) => openFillMode(tripId, returnFocusTo) };
  const chapter = { trip, chapterName, today: book.today, links, settings, open, setSurface };
  const deskItems = desk ? chapterDeskActions({ ...chapter, design, tripHref }) : [];

  const banner: ReactNode = sharing.optIn ? (
    <OptInBanner trip={trip} layout={desk ? 'pill' : 'card'} chooseMembership={membership.chooseMembership} onChosen={focusBook} />
  ) : undefined;

  const onOpen = (name: ChapterSurfaceName) => setSurface(name);

  return {
    deskItems,
    banner,
    phoneChapter: desk ? undefined : { share: sharing.share !== 'none', settings: sharing.hasSettings, tripHref, onOpen },
    sheets: desk ? undefined : <ChapterSheets {...chapter} />,
  };
}
