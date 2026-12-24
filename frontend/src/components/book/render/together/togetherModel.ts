import type { JournalDocumentV2 } from '../../domain/chapterDocument';
import type { JournalCopyReason, JournalSharingDto, JournalTripDto } from '@/lib/types';

export type MineBlock =
  | { kind: 'invitation' | 'joined' | 'declined' | 'copyWaits' | 'ownChapter' | 'notShared' | 'return' | 'needsInvite' | 'ownerKeeps' }
  | { kind: 'copyOffer'; why: Exclude<JournalCopyReason, 'Left'> };

const NOT_SHARED: JournalSharingDto = { oldPrivateNote: null, enabled: false, state: 'None', stateChangedAt: null, inSharedChapter: false, sharedWith: [], waitingCopy: null, archivedChapterCount: 0 };

export const sharingOf = (trip: JournalTripDto): JournalSharingDto => trip.sharing ?? NOT_SHARED;

export const hasOwnChapter = (trip: JournalTripDto): boolean => Boolean(trip.activeChapter) && !sharingOf(trip).inSharedChapter;

/** The person's own part of Together, top to bottom. */
export function minePlan(trip: JournalTripDto, dismissed: boolean): MineBlock[] {
  const { enabled, state, inSharedChapter, waitingCopy } = sharingOf(trip);
  // A copy with reason `Left` was put off by the person when leaving.
  const copyOffer: MineBlock[] = waitingCopy ? [dismissed || waitingCopy.reason === 'Left' ? { kind: 'copyWaits' } : { kind: 'copyOffer', why: waitingCopy.reason }] : [];
  if (trip.role === 'Viewer') return copyOffer;
  if (inSharedChapter) return [{ kind: 'joined' }];
  if (enabled && state === 'Invited') return [{ kind: 'invitation' }, ...(waitingCopy ? [{ kind: 'copyWaits' } as const] : [])];

  const declined = enabled && state === 'Declined';
  const blocks: MineBlock[] = [];
  if (declined) blocks.push({ kind: 'declined' }, ...(waitingCopy ? [{ kind: 'copyWaits' } as const] : []));
  else if (waitingCopy) blocks.push(...copyOffer);
  else blocks.push({ kind: enabled ? 'ownChapter' : 'notShared' });
  if (enabled && state === 'Left') blocks.push({ kind: 'return' });
  if (enabled && state === 'Removed') blocks.push({ kind: 'needsInvite' });
  if (!enabled && waitingCopy?.reason === 'SharingOff') blocks.push({ kind: 'ownerKeeps' });
  return blocks;
}

const noteElements = (doc: JournalDocumentV2 | undefined) => (doc?.pages ?? []).flatMap((page) => page.elements).filter((element) => element.type === 'note');

const unixLines = (text: string) => text.replace(/\r\n/g, '\n').trim();

/** The old private note as far as the chapter holds it, edited or not. */
export const privateNoteIn = (doc: JournalDocumentV2 | undefined): string =>
  noteElements(doc)
    .filter((note) => note.legacyNote || note.legacyNoteEdited)
    .map((note) => note.text.trim())
    .filter(Boolean)
    .join(' ');

/** A kept note the chapter no longer holds. A long one is split over several note elements, so they count together. */
export function keptPrivateNote(sharing: JournalSharingDto, doc: JournalDocumentV2 | undefined): string | null {
  const kept = sharing.oldPrivateNote;
  if (!kept?.trim()) return null;
  const inChapter = noteElements(doc)
    .map((note) => unixLines(note.text))
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
  const rest = inChapter.reduce((left, text) => left.replace(text, ''), unixLines(kept));
  return rest.trim() ? kept : null;
}

export const initialOf = (name: string): string => (Array.from(name.trim())[0] ?? '?').toUpperCase();

export function togetherInitials(trip: JournalTripDto, userName: string | undefined): string[] {
  const { enabled, sharedWith, inSharedChapter } = sharingOf(trip);
  if (!enabled) return [];
  const names = [...sharedWith];
  if (inSharedChapter) names.splice(trip.role === 'Owner' ? 0 : names.length, 0, userName ?? '');
  return names.map(initialOf);
}
