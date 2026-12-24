import { keepsTripsOnPhone } from '@/lib/androidApp';
import type { JournalTripDto } from '@/lib/types';
import { daysUntilStart } from '../domain/bookNavigation';
import type { BookLeaf } from '../domain/bookSequence';
import { upcomingSlips, type SlipSpec } from '../domain/upcomingSlips';
import { UpcomingSlip } from './UpcomingSlip';

/** The slips above each side for chapters that have not started. */
export function upcomingSlipNodes(view: { left?: BookLeaf; right?: BookLeaf }, tripById: ReadonlyMap<string, JournalTripDto>, today: string, interactive: boolean) {
  const chapterOf = (leaf: BookLeaf | undefined) => {
    const trip = leaf?.tripId && leaf.kind !== 'padding' ? tripById.get(leaf.tripId) : undefined;
    const days = trip ? daysUntilStart(trip, today) : null;
    return trip && days !== null ? { tripId: trip.tripId, title: trip.title, days } : undefined;
  };
  const slips = upcomingSlips({ left: chapterOf(view.left), right: chapterOf(view.right) }, !keepsTripsOnPhone());
  const nodes = (specs: SlipSpec[] | undefined) => specs?.map((spec) => <UpcomingSlip key={spec.kind} {...spec} interactive={interactive} />);
  return { left: nodes(slips.left), right: nodes(slips.right) };
}
