import type { JournalTripDto, TripRole } from '@/lib/types';
import type { BookLeafKind } from './bookSequence';

export interface SharingFacts {
  role: TripRole | undefined;
  sharedJournalEnabled: boolean;
  useSharedJournal: boolean | null;
  canEdit: boolean;
  onChapterPage: boolean;
}

/** `explain`: joined the shared chapter. `choose`: has not chosen yet, and the server lets only a personal chapter be shared. */
export type ShareAccess = 'none' | 'create' | 'explain' | 'choose';
export type ShareSurfaceAccess = Exclude<ShareAccess, 'none'>;

export interface ChapterSharing {
  share: ShareAccess;
  settings: { sharedSwitch: boolean; membershipChoice: boolean; fillRow: boolean };
  hasSettings: boolean;
  optIn: boolean;
  /** Which chapter an editor works in; an editor who has not chosen works in a personal one. */
  membership: 'shared' | 'personal';
}

const CHAPTER_PAGE_KINDS: ReadonlySet<BookLeafKind> = new Set(['opener', 'day', 'custom']);
const NOTHING: ChapterSharing = {
  share: 'none',
  settings: { sharedSwitch: false, membershipChoice: false, fillRow: false },
  hasSettings: false,
  optIn: false,
  membership: 'personal',
};

export function sharingFactsOf(trip: JournalTripDto | undefined, leafKind: BookLeafKind | undefined): SharingFacts {
  return {
    role: trip?.role,
    sharedJournalEnabled: trip?.sharedJournalEnabled === true,
    useSharedJournal: trip?.useSharedJournal ?? null,
    canEdit: trip?.activeChapter?.canEdit === true,
    onChapterPage: Boolean(trip?.activeChapter) && leafKind !== undefined && CHAPTER_PAGE_KINDS.has(leafKind),
  };
}

export function chapterSharing(facts: SharingFacts): ChapterSharing {
  const { role, sharedJournalEnabled, useSharedJournal, canEdit, onChapterPage } = facts;
  if (!onChapterPage || !role) return NOTHING;

  const editor = role === 'Editor';
  const joined = editor && sharedJournalEnabled && useSharedJournal === true;
  const settings = {
    sharedSwitch: role === 'Owner',
    membershipChoice: editor && sharedJournalEnabled,
    fillRow: canEdit,
  };
  const undecided = editor && sharedJournalEnabled && useSharedJournal === null;
  return {
    share: role === 'Viewer' ? 'none' : joined ? 'explain' : undecided ? 'choose' : 'create',
    settings,
    hasSettings: settings.sharedSwitch || settings.membershipChoice || settings.fillRow,
    optIn: undecided,
    membership: joined ? 'shared' : 'personal',
  };
}

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})/;

export function addDays(iso: string, days: number): string {
  const match = ISO_DAY.exec(iso);
  if (!match) return iso;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + days));
  return date.toISOString().slice(0, 10);
}
