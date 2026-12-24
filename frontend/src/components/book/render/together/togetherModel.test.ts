import { describe, expect, it } from 'vitest';
import type { JournalTripDto, JournalSharingDto, TripRole } from '@/lib/types';
import { ARCHIVE_LIMIT_PER_TRIP } from '../../config/membership';
import { archiveFull } from '../note/noteModel';
import { sharingDto, waitingCopyDto } from '../../membership.testutil';
import { minePlan, togetherInitials } from './togetherModel';

const trip = (sharing: Partial<JournalSharingDto> = {}, role: TripRole = 'Editor', own = true) =>
  ({ tripId: 't', role, sharing: sharingDto(sharing), activeChapter: own ? { id: 'c' } : null }) as JournalTripDto;
const kinds = (value: JournalTripDto, dismissed = false) => minePlan(value, dismissed).map((block) => block.kind);

describe('minePlan', () => {
  it.each([
    ['invited', { state: 'Invited' }, ['invitation']],
    ['invited again while a copy waits', { state: 'Invited', waitingCopy: waitingCopyDto() }, ['invitation', 'copyWaits']],
    ['joined', { state: 'Joined', inSharedChapter: true }, ['joined']],
    ['declined', { state: 'Declined' }, ['declined']],
    ['left with a chapter', { state: 'Left' }, ['ownChapter', 'return']],
    ['left, copy later', { state: 'Left', waitingCopy: waitingCopyDto({ reason: 'Left' }) }, ['copyWaits', 'return']],
    ['removed', { state: 'Removed', waitingCopy: waitingCopyDto() }, ['copyOffer', 'needsInvite']],
    ['removed, copy taken', { state: 'Removed' }, ['ownChapter', 'needsInvite']],
    ['sharing off with a copy', { enabled: false, waitingCopy: waitingCopyDto({ reason: 'SharingOff' }) }, ['copyOffer', 'ownerKeeps']],
    ['sharing off', { enabled: false }, ['notShared']],
    ['invitation withdrawn', { state: 'None' }, ['ownChapter']],
  ] as const)('%s', (_, sharing, expected) => {
    expect(kinds(trip(sharing))).toEqual(expected);
  });

  it('a dismissed copy stays reachable as a row', () => {
    expect(kinds(trip({ state: 'Removed', waitingCopy: waitingCopyDto() }), true)).toEqual(['copyWaits', 'needsInvite']);
  });

  it('a viewer is only ever offered a waiting copy', () => {
    expect(kinds(trip({}, 'Viewer'))).toEqual([]);
    expect(kinds(trip({ waitingCopy: waitingCopyDto() }, 'Viewer', false))).toEqual(['copyOffer']);
  });
});

describe('archiveFull, as Together uses it', () => {
  const full = { archivedChapterCount: ARCHIVE_LIMIT_PER_TRIP };

  it('blocks only when the archive is full and something would go into it', () => {
    expect(archiveFull(trip(full))).toBe(true);
    expect(archiveFull(trip({ ...full, waitingCopy: waitingCopyDto() }, 'Editor', false))).toBe(true);
    expect(archiveFull(trip(full, 'Editor', false))).toBe(false);
    expect(archiveFull(trip({ archivedChapterCount: ARCHIVE_LIMIT_PER_TRIP - 1 }))).toBe(false);
  });
});

describe('togetherInitials', () => {
  it('lists the people in the chapter, the person included only when in it', () => {
    expect(togetherInitials(trip({ sharedWith: ['lena', 'Jonas'] }), 'Sami')).toEqual(['L', 'J']);
    expect(togetherInitials(trip({ sharedWith: ['Lena'], inSharedChapter: true }), 'Sami')).toEqual(['L', 'S']);
    expect(togetherInitials(trip({ sharedWith: ['Jonas'], inSharedChapter: true }, 'Owner'), 'Lena')).toEqual(['L', 'J']);
  });

  it('is empty while the chapter is not shared', () => {
    expect(togetherInitials(trip({ enabled: false }, 'Owner'), 'Lena')).toEqual([]);
  });
});
