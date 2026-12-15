import type { TripDetailDto } from '@/lib/types';
import { ShareDialog } from './ShareDialog';

export interface ShareModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trip: TripDetailDto;
}

export function ShareModal({ open, onOpenChange, trip }: ShareModalProps) {
  return (
    <ShareDialog
      open={open}
      onOpenChange={onOpenChange}
      tripId={trip.id}
      tripTitle={trip.title}
      trip={trip}
      members={trip.members}
      isOwner={trip.role === 'Owner'}
      defaultTab="public"
    />
  );
}
