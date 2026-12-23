import type { JournalCopyReason, JournalSharingDto, JournalTripDto } from '@/lib/types';

export type MineBlock =
  | { kind: 'invitation' | 'joined' | 'declined' | 'copyWaits' | 'ownChapter' | 'notShared' | 'return' | 'needsInvite' | 'ownerKeeps' }
  | { kind: 'copyOffer'; why: Exclude<JournalCopyReason, 'Left'> };

const NOT_SHARED: JournalSharingDto = { enabled: false, state: 'None', stateChangedAt: null, inSharedChapter: false, sharedWith: [], waitingCopy: null, archivedChapterCount: 0 };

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

export const initialOf = (name: string): string => (Array.from(name.trim())[0] ?? '?').toUpperCase();

export function togetherInitials(trip: JournalTripDto, userName: string | undefined): string[] {
  const { enabled, sharedWith, inSharedChapter } = sharingOf(trip);
  if (!enabled) return [];
  const names = [...sharedWith];
  if (inSharedChapter) names.splice(trip.role === 'Owner' ? 0 : names.length, 0, userName ?? '');
  return names.map(initialOf);
}
