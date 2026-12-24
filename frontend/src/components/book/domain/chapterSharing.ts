import type { JournalSharingDto, JournalTripDto, TripRole } from '@/lib/types';
import type { BookLeafKind } from './bookSequence';
import { parseIsoDay } from './isoDay';

export interface SharingFacts {
  role: TripRole | undefined;
  sharing: JournalSharingDto | null;
  canEdit: boolean;
  onChapterPage: boolean;
}

/** `explain`: in the shared chapter. `copyFirst`: only a copy waits. Both have nothing of their own to share. */
export type ShareAccess = 'none' | 'create' | 'explain' | 'copyFirst';
export type ShareSurfaceAccess = Exclude<ShareAccess, 'none'>;

export type ChapterNote = 'invitation' | 'copy';

export interface ChapterSharing {
  share: ShareAccess;
  hasSettings: boolean;
  together: boolean;
  /** The question the paper card asks. */
  note: ChapterNote | null;
}

const CHAPTER_PAGE_KINDS: ReadonlySet<BookLeafKind> = new Set(['opener', 'day', 'custom']);
const NOTHING: ChapterSharing = { share: 'none', hasSettings: false, together: false, note: null };

export const copyWaits = (trip: JournalTripDto | undefined): boolean => !trip?.activeChapter && Boolean(trip?.sharing?.waitingCopy);

export function sharingFactsOf(trip: JournalTripDto | undefined, leafKind: BookLeafKind | undefined): SharingFacts {
  return {
    role: trip?.role,
    sharing: trip?.sharing ?? null,
    canEdit: trip?.activeChapter?.canEdit === true,
    onChapterPage: (Boolean(trip?.activeChapter) || copyWaits(trip)) && leafKind !== undefined && CHAPTER_PAGE_KINDS.has(leafKind),
  };
}

export function chapterSharing({ role, sharing, canEdit, onChapterPage }: SharingFacts): ChapterSharing {
  if (!onChapterPage || !role) return NOTHING;

  const editor = role === 'Editor';
  const enabled = sharing?.enabled === true;
  const waits = Boolean(sharing?.waitingCopy);
  const archived = (sharing?.archivedChapterCount ?? 0) > 0;
  return {
    share: role === 'Viewer' ? 'none' : editor && sharing?.inSharedChapter ? 'explain' : editor && waits ? 'copyFirst' : 'create',
    hasSettings: canEdit,
    together: role === 'Owner' || waits || archived || (editor && enabled),
    note: editor && enabled && sharing?.state === 'Invited' ? 'invitation' : waits ? 'copy' : null,
  };
}

/** Without a server there is nobody to share with. A chapter then keeps only its settings. */
export const withoutSharing = (sharing: ChapterSharing): ChapterSharing => ({ ...sharing, share: 'none', together: false, note: null });

export function addDays(iso: string, days: number): string {
  const parts = parseIsoDay(iso);
  if (!parts) return iso;
  const date = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day) + days));
  return date.toISOString().slice(0, 10);
}
