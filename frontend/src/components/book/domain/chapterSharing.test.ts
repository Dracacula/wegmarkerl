import { describe, expect, it } from 'vitest';
import type { JournalTripDto } from '@/lib/types';
import { addDays, chapterSharing, type SharingFacts } from './chapterSharing';

const base: SharingFacts = { role: 'Owner', sharedJournalEnabled: false, useSharedJournal: null, canEdit: true, onChapterPage: true };
const of = (facts: Partial<SharingFacts>) => chapterSharing({ ...base, ...facts });

describe('chapterSharing: owner', () => {
  it.each([false, true])('gets Share, the shared switch and the fill row (sharing %s)', (enabled) => {
    const view = of({ role: 'Owner', sharedJournalEnabled: enabled });
    expect(view.share).toBe('create');
    expect(view.settings).toEqual({ sharedSwitch: true, membershipChoice: false, fillRow: true });
    expect(view.hasSettings).toBe(true);
    expect(view.optIn).toBe(false);
  });
});

describe('chapterSharing: editor', () => {
  it('with sharing off has a personal chapter: Share and the fill row only', () => {
    const view = of({ role: 'Editor', sharedJournalEnabled: false, useSharedJournal: null });
    expect(view.share).toBe('create');
    expect(view.settings).toEqual({ sharedSwitch: false, membershipChoice: false, fillRow: true });
    expect(view.optIn).toBe(false);
  });

  it('with a personal chapter while sharing is on gets Share, the choice and the fill row', () => {
    const view = of({ role: 'Editor', sharedJournalEnabled: true, useSharedJournal: false });
    expect(view.share).toBe('create');
    expect(view.settings).toEqual({ sharedSwitch: false, membershipChoice: true, fillRow: true });
    expect(view.membership).toBe('personal');
    expect(view.optIn).toBe(false);
  });

  it('who joined the shared chapter gets the explanation only, the choice and the fill row', () => {
    const view = of({ role: 'Editor', sharedJournalEnabled: true, useSharedJournal: true });
    expect(view.share).toBe('explain');
    expect(view.settings).toEqual({ sharedSwitch: false, membershipChoice: true, fillRow: true });
    expect(view.membership).toBe('shared');
    expect(view.optIn).toBe(false);
  });

  it('who has not chosen while sharing is on sees the opt-in, works in a personal chapter meanwhile, and is told to choose before sharing (the server refuses links until then)', () => {
    const view = of({ role: 'Editor', sharedJournalEnabled: true, useSharedJournal: null });
    expect(view.optIn).toBe(true);
    expect(view.share).toBe('choose');
    expect(view.membership).toBe('personal');
    expect(view.settings.membershipChoice).toBe(true);
  });

  it('is not asked to choose when sharing is off, even with an old answer', () => {
    expect(of({ role: 'Editor', sharedJournalEnabled: false, useSharedJournal: true }).optIn).toBe(false);
    expect(of({ role: 'Editor', sharedJournalEnabled: false, useSharedJournal: true }).share).toBe('create');
  });
});

describe('chapterSharing: viewer', () => {
  it.each([false, true])('gets the fill row of the personal chapter and never Share (sharing %s)', (enabled) => {
    const view = of({ role: 'Viewer', sharedJournalEnabled: enabled, useSharedJournal: null });
    expect(view.share).toBe('none');
    expect(view.settings).toEqual({ sharedSwitch: false, membershipChoice: false, fillRow: true });
    expect(view.hasSettings).toBe(true);
    expect(view.optIn).toBe(false);
  });

  it('gets nothing for a chapter they cannot edit', () => {
    const view = of({ role: 'Viewer', canEdit: false });
    expect(view.hasSettings).toBe(false);
  });
});

describe('chapterSharing: where it shows', () => {
  it.each(['Owner', 'Editor', 'Viewer'] as const)('shows nothing for %s off a chapter page', (role) => {
    const view = of({ role, sharedJournalEnabled: true, useSharedJournal: null, onChapterPage: false });
    expect(view).toMatchObject({ share: 'none', hasSettings: false, optIn: false });
    expect(view.settings).toEqual({ sharedSwitch: false, membershipChoice: false, fillRow: false });
  });

  it('shows nothing when the role is unknown', () => {
    expect(of({ role: undefined }).share).toBe('none');
    expect(of({ role: undefined }).hasSettings).toBe(false);
  });

  it('hides the fill row, not the other parts, for a chapter that cannot be edited', () => {
    const view = of({ role: 'Owner', canEdit: false });
    expect(view.settings.fillRow).toBe(false);
    expect(view.settings.sharedSwitch).toBe(true);
  });
});

describe('addDays', () => {
  it('adds days to a server date without the browser time zone', () => {
    expect(addDays('2026-12-18', 1)).toBe('2026-12-19');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
  });
});

describe('chapterSharing.factsOf', () => {
  it('reads the facts off the trip and the leaf', async () => {
    const { sharingFactsOf } = await import('./chapterSharing');
    const trip = { role: 'Editor', sharedJournalEnabled: true, useSharedJournal: null, activeChapter: { canEdit: true } } as unknown as JournalTripDto;
    expect(sharingFactsOf(trip, 'day')).toEqual({ role: 'Editor', sharedJournalEnabled: true, useSharedJournal: null, canEdit: true, onChapterPage: true });
    expect(sharingFactsOf(trip, 'contents').onChapterPage).toBe(false);
    expect(sharingFactsOf(trip, 'cover').onChapterPage).toBe(false);
    expect(sharingFactsOf(trip, 'padding').onChapterPage).toBe(false);
    expect(sharingFactsOf(undefined, 'day').onChapterPage).toBe(false);
    expect(sharingFactsOf({ ...trip, activeChapter: null }, 'day').onChapterPage).toBe(false);
  });
});
