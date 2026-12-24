import { describe, expect, it } from 'vitest';
import {
  buildShareRequest,
  hasScopeSelection,
  isSoleOwner,
  resolveShareTarget,
  type ShareFormValues,
} from './shareRules';
import type { MemberDto, TripDetailDto } from '@/lib/types';

const form: ShareFormValues = {
  label: '  ',
  scopeType: 'FullTrip',
  selectedDayIds: ['d1'],
  selectedStopIds: ['s1'],
  includePrivateNotes: true,
  includeTickets: true,
  includeJournal: true,
  expiresAt: '',
};

describe('buildShareRequest', () => {
  it('sends only what the chosen scope allows', () => {
    expect(buildShareRequest(form, 'Alps')).toMatchObject({
      label: 'Alps',
      scopedDayIds: [],
      scopedStopIds: [],
      includeJournal: true,
      expiresAt: null,
    });
    expect(buildShareRequest({ ...form, scopeType: 'Days' }, 'Alps')).toMatchObject({
      scopedDayIds: ['d1'],
      scopedStopIds: [],
      includeJournal: false,
    });
    expect(buildShareRequest({ ...form, scopeType: 'Journal' }, 'Alps')).toMatchObject({
      includePrivateNotes: false,
      includeTickets: false,
      includeJournal: false,
    });
  });

  it('expires at the end of the chosen day', () => {
    expect(buildShareRequest({ ...form, expiresAt: '2027-03-01' }, 'x').expiresAt).toBe(
      '2027-03-01T23:59:59.000Z'
    );
  });
});

describe('hasScopeSelection', () => {
  it('requires a selection for day and stop scopes only', () => {
    const empty = { ...form, selectedDayIds: [], selectedStopIds: [] };
    expect(hasScopeSelection({ ...empty, scopeType: 'Days' })).toBe(false);
    expect(hasScopeSelection({ ...empty, scopeType: 'Stops' })).toBe(false);
    expect(hasScopeSelection({ ...empty, scopeType: 'FullTrip' })).toBe(true);
    expect(hasScopeSelection({ ...empty, scopeType: 'Journal' })).toBe(true);
  });
});

describe('members', () => {
  const owner = { userId: 'a', role: 'Owner' } as MemberDto;
  const second = { userId: 'b', role: 'Owner' } as MemberDto;

  it('protects the last owner', () => {
    expect(isSoleOwner(owner, [owner])).toBe(true);
    expect(isSoleOwner(owner, [owner, second])).toBe(false);
  });

  it('treats an unknown trip as not owned and explicit props as winning', () => {
    expect(resolveShareTarget({}).isOwner).toBe(false);
    const trip = { role: 'Owner', title: 'T', members: [owner] } as unknown as TripDetailDto;
    expect(resolveShareTarget({ trip }).isOwner).toBe(true);
    expect(resolveShareTarget({ trip, isOwner: false }).isOwner).toBe(false);
  });
});
