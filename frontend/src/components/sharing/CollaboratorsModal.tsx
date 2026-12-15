import type { MemberDto } from '@/lib/types';
import { ShareDialog } from './ShareDialog';

export interface CollaboratorsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tripId: string;
  members: MemberDto[];
  isOwner: boolean;
  onChanged: () => void;
}

export function CollaboratorsModal({
  open,
  onOpenChange,
  tripId,
  members,
  isOwner,
  onChanged,
}: CollaboratorsModalProps) {
  return (
    <ShareDialog
      open={open}
      onOpenChange={onOpenChange}
      tripId={tripId}
      members={members}
      isOwner={isOwner}
      onChanged={onChanged}
      defaultTab="people"
    />
  );
}
