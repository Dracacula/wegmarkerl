import type { TFunction } from 'i18next';
import type { JournalTripDto } from '@/lib/types';
import { ARCHIVE_LIMIT_PER_TRIP } from '../../config/membership';
import type { BookLeaf } from '../../domain/bookSequence';
import { FULL_NAME_CHARS } from './config';
import { chapterSharing, sharingFactsOf } from '../../domain/chapterSharing';

export interface Note {
  kind: 'invitation' | 'removed' | 'off';
  /** Differs for every new invitation and every new copy. */
  key: string;
}

/** A copy the person chose to take later (`Left`) asks nothing. */
export function noteOf(trip: JournalTripDto | undefined, leafKind: BookLeaf['kind'] | undefined): Note | null {
  const asked = chapterSharing(sharingFactsOf(trip, leafKind)).note;
  if (!trip?.sharing || !asked) return null;
  if (asked === 'invitation') return { kind: 'invitation', key: `invitation:${trip.tripId}:${trip.sharing.stateChangedAt}` };
  const copy = trip.sharing.waitingCopy;
  if (!copy || copy.reason === 'Left') return null;
  return { kind: copy.reason === 'Removed' ? 'removed' : 'off', key: `copy:${copy.chapterId}` };
}

/** Accepting puts the own chapter or the waiting copy into the archive, which has a limit. */
export function archiveFull(trip: JournalTripDto): boolean {
  const sharing = trip.sharing;
  if (!sharing || !(trip.activeChapter || sharing.waitingCopy)) return false;
  return sharing.archivedChapterCount >= ARCHIVE_LIMIT_PER_TRIP;
}

export function shortName(name: string): string {
  const parts = name.trim().split(/\s+/);
  return name.length > FULL_NAME_CHARS && parts.length > 1 ? `${parts[0]} ${[...parts.at(-1)!][0]}.` : name;
}

/** A sentence that ends in a shortened name already has its full stop. */
export const oneFullStop = (sentence: string): string => sentence.replace(/\.\.$/, '.');

export function listNames(t: TFunction, names: readonly string[]): string {
  const [first = '', second] = names;
  if (second === undefined) return first;
  if (names.length === 2) return t('book.note.names.two', { first, second });
  return t('book.note.names.more', { first, second, count: names.length - 2 });
}
