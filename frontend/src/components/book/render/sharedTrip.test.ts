import { describe, expect, it } from 'vitest';
import type { SharedJournalDto } from '@/lib/types';
import { sharedTripOf } from './sharedTrip';

describe('sharedTripOf', () => {
  it('carries no note and allows no uploads', () => {
    const trip = sharedTripOf({ tripId: 't', title: 'Lisbon', images: [{ id: 'a' }] } as unknown as SharedJournalDto);
    expect(trip).toMatchObject({ tripId: 't', title: 'Lisbon', note: '', canUploadPhotos: false, imageAttachmentIds: ['a'] });
  });
});
