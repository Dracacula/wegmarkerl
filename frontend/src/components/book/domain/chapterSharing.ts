import type { JournalTripDto, TripRole } from '@/lib/types';
import type { BookLeafKind } from './bookSequence';
import { parseIsoDay } from './isoDay';

export interface SharingFacts {
  role: TripRole | undefined;
  sharedJournalEnabled: boolean;
  useSharedJournal: boolean | null;
  canEdit: boolean;
  onChapterPage: boolean;
}

export type ShareAccess = 'none' | 'create' | 'explain' | 'choose';
export type ShareSurfaceAccess = Exclude<ShareAccess, 'none'>;

export interface ChapterSharing {
  share: ShareAccess;
  settings: { sharedSwitch: boolean; membershipChoice: boolean; fillRow: boolean };
  hasSettings: boolean;
  optIn: boolean;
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

export function addDays(iso: string, days: number): string {
  const parts = parseIsoDay(iso);
  if (!parts) return iso;
  const date = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day) + days));
  return date.toISOString().slice(0, 10);
}
