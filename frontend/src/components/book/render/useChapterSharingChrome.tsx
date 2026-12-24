import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useOptionalAuth } from '@/app/AuthContext';
import type { JournalArchivedChapterDto } from '@/lib/types';
import { chapterTitle } from '../domain/bookNavigation';
import type { BookLeaf } from '../domain/bookSequence';
import { chapterSharing, sharingFactsOf } from '../domain/chapterSharing';
import type { BookMode } from '../domain/stageScale';
import { focusBook } from '../selectors';
import { useChapterLinks } from '../state/useChapterLinks';
import { useChapterMembership } from '../state/useChapterMembership';
import type { UseBookResult } from '../state/useBook';
import type { ChapterSurfaceName } from './ChapterSurfaceName';
import { chapterDeskActions } from './chapterDeskActions';
import { ChapterSheets } from './ChapterSheets';
import type { DeskAction } from './DeskActions';
import { tripHref as tripHrefOf } from './OpenTripLink';
import { togetherInitials } from './together/togetherModel';
import type { TogetherView } from './together/useTogetherPanel';

interface Inputs {
  book: UseBookResult;
  leaves: readonly (BookLeaf | undefined)[];
  mode: BookMode;
  design: boolean;
  openFillMode(tripId: string, returnFocusTo: HTMLElement | null): void;
  onReadArchived(chapter: JournalArchivedChapterDto): void;
}

export function useChapterSharingChrome({ book, leaves, mode, design, openFillMode, onReadArchived }: Inputs) {
  const { t } = useTranslation();
  const [surface, setSurface] = useState<ChapterSurfaceName | null>(null);
  const [view, setView] = useState<TogetherView>('main');
  const returnFocus = useRef<HTMLElement | null>(null);
  const membership = useChapterMembership(book.chapter);
  const user = useOptionalAuth()?.user;

  const tripOf = (leaf: BookLeaf | undefined) => (leaf?.tripId ? book.trips.find((candidate) => candidate.tripId === leaf.tripId) : undefined);
  const leaf = leaves.find((candidate) => sharingFactsOf(tripOf(candidate), candidate?.kind).onChapterPage);
  const trip = tripOf(leaf);
  const sharing = chapterSharing(sharingFactsOf(trip, leaf?.kind));
  const tripId = trip?.tripId ?? '';
  const tripHref = trip ? tripHrefOf(trip.tripId) : undefined;

  useEffect(() => setSurface(null), [tripId]);
  const open: ChapterSurfaceName | null =
    (surface === 'share' && sharing.share !== 'none') || (surface === 'settings' && sharing.hasSettings) || (surface === 'together' && sharing.together) ? surface : null;

  const togetherGone = surface === 'together' && trip !== undefined && !sharing.together;
  useEffect(() => {
    if (!togetherGone) return;
    setSurface(null);
    focusBook();
  }, [togetherGone]);

  const links = useChapterLinks({ tripId, enabled: open === 'share', untitled: t('book.share.untitled') });

  const show = (next: ChapterSurfaceName | null, from: HTMLElement | null = null) => {
    returnFocus.current = from;
    setView('main');
    setSurface(next);
  };
  const openTogether = (next: TogetherView = 'main') => {
    show('together', document.activeElement as HTMLElement | null);
    setView(next);
  };

  if (!trip) return { deskItems: [] as DeskAction[], phoneChapter: undefined, sheets: undefined, openTogether };

  const chapterName = chapterTitle(trip, book.book.doc);
  const desk = mode === 'spread';
  const settings = {
    fillMode: book.chapter(tripId)?.doc.fillMode ?? 'autopilot',
    ownChapter: trip.role !== 'Owner' && !trip.sharing?.inSharedChapter,
    onOpenFill: (returnFocusTo: HTMLElement | null) => openFillMode(tripId, returnFocusTo),
  };
  const together = {
    trip,
    chapterName,
    userId: user?.id,
    membership,
    view,
    setView,
    onReadArchived: (chapter: JournalArchivedChapterDto) => {
      setSurface(null);
      onReadArchived(chapter);
    },
  };
  const initials = togetherInitials(trip, user?.displayName);
  const chapter = { trip, chapterName, today: book.today, links, sharing, settings, together, open, setSurface: show };
  const deskItems = desk ? chapterDeskActions({ ...chapter, design, tripHref, initials }) : [];

  return {
    deskItems,
    phoneChapter: desk
      ? undefined
      : { share: sharing.share !== 'none', settings: sharing.hasSettings, together: sharing.together ? { initials } : undefined, tripHref, onOpen: show },
    sheets: desk ? undefined : <ChapterSheets {...chapter} returnFocus={returnFocus} />,
    openTogether,
  };
}
