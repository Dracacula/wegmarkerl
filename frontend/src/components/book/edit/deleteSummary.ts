import type { JournalTripDto } from '@/lib/types';
import { USER_ADDED_TYPES, type UserAddedType } from '../config/pageDelete';
import type { JournalPageDocV2 } from '../domain/chapterTypes';
import { imagesForScope, stopsForScope } from '../domain/dayScope';
import { pageContents } from '../domain/pageOps';

export interface DeleteSummary {
  removed: { type: UserAddedType; count: number }[];
  photos: number;
  stops: number;
}

export function deleteSummary(page: JournalPageDocV2, trip: JournalTripDto): DeleteSummary {
  const contents = pageContents(page);
  const removed = USER_ADDED_TYPES.flatMap((type) => (contents[type] ? [{ type, count: contents[type]! }] : []));
  if (page.kind === 'day') {
    return {
      removed,
      photos: imagesForScope(trip, 'day', page.dayId, page.dayNumber).length,
      stops: stopsForScope(trip, 'day', page.dayId, page.dayNumber).length,
    };
  }
  const attachments = new Set<string>();
  for (const element of page.elements) {
    if (element.type === 'photo') attachments.add(element.attachmentId);
    else if (element.type === 'photo-strip') element.attachmentIds.forEach((id) => attachments.add(id));
  }
  return { removed, photos: attachments.size, stops: 0 };
}
