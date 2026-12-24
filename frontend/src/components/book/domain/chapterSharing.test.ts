import { describe, expect, it } from 'vitest';
import type { JournalSharingDto, JournalTripDto } from '@/lib/types';
import { sharingDto, waitingCopyDto } from '../membership.testutil';
import { addDays, chapterSharing, sharingFactsOf, type SharingFacts } from './chapterSharing';

const of = (role: SharingFacts['role'], sharing: Partial<JournalSharingDto> = {}, facts: Partial<SharingFacts> = {}) =>
  chapterSharing({ role, sharing: sharingDto(sharing), canEdit: true, onChapterPage: true, ...facts });

describe('chapterSharing', () => {
  it.each([
    ['an owner', of('Owner', { inSharedChapter: true }), { share: 'create', together: true, note: null }],
    ['an owner while sharing is off', of('Owner', { enabled: false }), { share: 'create', together: true, note: null }],
    ['an invited editor', of('Editor', { state: 'Invited' }), { share: 'create', together: true, note: 'invitation' }],
    ['a joined editor', of('Editor', { state: 'Joined', inSharedChapter: true }), { share: 'explain', together: true, note: null }],
    ['an editor who declined', of('Editor', { state: 'Declined' }), { share: 'create', together: true, note: null }],
    ['a removed editor', of('Editor', { state: 'Removed', waitingCopy: waitingCopyDto() }, { canEdit: false }), { share: 'copyFirst', together: true, note: 'copy', hasSettings: false }],
    ['an editor invited again while a copy waits', of('Editor', { state: 'Invited', waitingCopy: waitingCopyDto() }), { share: 'copyFirst', note: 'invitation' }],
    ['an editor while sharing is off', of('Editor', { enabled: false }), { share: 'create', together: false, note: null }],
    ['an editor with only an archive', of('Editor', { enabled: false, archivedChapterCount: 1 }), { together: true }],
    ['a viewer', of('Viewer'), { share: 'none', together: false, note: null, hasSettings: true }],
    ['a viewer with an archive', of('Viewer', { archivedChapterCount: 2 }), { share: 'none', together: true }],
    ['a former editor with a copy waiting', of('Viewer', { waitingCopy: waitingCopyDto() }), { share: 'none', together: true, note: 'copy' }],
  ])('%s', (_, view, expected) => expect(view).toMatchObject(expected));

  it.each(['Owner', 'Editor', 'Viewer'] as const)('shows nothing for %s off a chapter page', (role) => {
    expect(of(role, { state: 'Invited', archivedChapterCount: 1 }, { onChapterPage: false })).toEqual({ share: 'none', hasSettings: false, together: false, note: null });
  });

  it('shows nothing when the role is unknown', () => {
    expect(of(undefined).share).toBe('none');
  });
});

describe('sharingFactsOf', () => {
  const trip = { role: 'Editor', sharing: sharingDto(), activeChapter: { canEdit: true } } as unknown as JournalTripDto;

  it('counts only pages of the chapter', () => {
    expect(sharingFactsOf(trip, 'day')).toMatchObject({ role: 'Editor', canEdit: true, onChapterPage: true });
    for (const kind of ['contents', 'cover', 'padding'] as const) expect(sharingFactsOf(trip, kind).onChapterPage).toBe(false);
    expect(sharingFactsOf(undefined, 'day').onChapterPage).toBe(false);
  });

  it('counts the empty page of a chapter whose copy waits', () => {
    expect(sharingFactsOf({ ...trip, activeChapter: null }, 'opener').onChapterPage).toBe(false);
    expect(sharingFactsOf({ ...trip, activeChapter: null, sharing: sharingDto({ waitingCopy: waitingCopyDto() }) }, 'opener').onChapterPage).toBe(true);
  });
});

describe('addDays', () => {
  it('adds days to a server date without the browser time zone', () => {
    expect(addDays('2026-12-18', 1)).toBe('2026-12-19');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
  });
});
