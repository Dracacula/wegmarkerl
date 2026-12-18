import { describe, expect, it } from 'vitest';
import type { SharedJournalCoverDto } from '@/lib/types';
import { shareBookDocument } from './shareCover';

const cover = (extra: Partial<SharedJournalCoverDto> = {}): SharedJournalCoverDto => ({
  title: 'Lisbon notes',
  nameLine: null,
  linen: 'navy',
  foil: 'silver',
  emblem: 'wave',
  front: 'plain',
  photoAttachmentId: null,
  ...extra,
});

describe('shareBookDocument', () => {
  it('carries the owner cover', () => {
    expect(shareBookDocument(cover(), 'Lisbon').cover).toMatchObject({ title: 'Lisbon notes', linen: 'navy', foil: 'silver', emblem: 'wave', front: 'plain' });
  });

  it('falls back to the catalog defaults and the trip title without a cover', () => {
    expect(shareBookDocument(null, 'Lisbon').cover).toMatchObject({ title: 'Lisbon', linen: 'forest', foil: 'brass', emblem: 'compass', front: 'photo' });
  });

  it.each([null, '   '])('uses the trip title for a blank cover title (%j)', (title) => {
    expect(shareBookDocument(cover({ title }), 'Lisbon').cover.title).toBe('Lisbon');
  });

  it('drops an option outside the catalog', () => {
    expect(shareBookDocument(cover({ linen: 'neon' }), 'Lisbon').cover.linen).toBe('forest');
  });
});
