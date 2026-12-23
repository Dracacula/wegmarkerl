import { useTranslation } from 'react-i18next';
import { LogOut } from 'lucide-react';
import type { MemberDto } from '@/lib/types';
import { Button } from '@/components/ui';
import { EmailInviteSection } from './EmailInviteSection';
import { InviteLinkSection } from './InviteLinkSection';
import { MemberList } from './MemberList';
import { PeopleConfirmDialogs } from './PeopleConfirmDialogs';
import {
  useEmailInvitations,
  useInviteLinks,
  useLeaveTrip,
  useMemberActions,
} from './peopleSharing';

export interface PeopleSharePanelProps {
  tripId: string;
  members: MemberDto[];
  isOwner: boolean;
  enabled: boolean;
  onChanged: () => void;
  onLeftTrip?: () => void;
}

export function PeopleSharePanel({
  tripId,
  members,
  isOwner,
  enabled,
  onChanged,
  onLeftTrip,
}: PeopleSharePanelProps) {
  const { t } = useTranslation();
  const links = useInviteLinks(tripId, enabled && isOwner);
  const invitations = useEmailInvitations(tripId, enabled && isOwner);
  const actions = useMemberActions(tripId, onChanged);
  const leave = useLeaveTrip(tripId, onLeftTrip);

  return (
    <div className="space-y-5">
      <MemberList members={members} isOwner={isOwner} actions={actions} />

      {isOwner && (
        <>
          <EmailInviteSection invitations={invitations} />
          <InviteLinkSection links={links} />
        </>
      )}

      {!isOwner && (
        <div className="pt-4 border-t border-[var(--border-subtle)] flex items-center justify-between gap-3">
          <p className="text-xs text-[var(--ink-muted)]">
            {t('sharing.leaveTripHint')}
          </p>
          <Button
            size="sm"
            variant="ghost"
            className="text-[var(--danger-ink)] hover:bg-[var(--danger-soft)] shrink-0 coarse:h-11"
            loading={leave.leaveTripMutation.isPending}
            onClick={() => leave.setConfirmOpen(true)}
          >
            <LogOut className="h-3.5 w-3.5" />
            {t('sharing.leaveTrip')}
          </Button>
        </div>
      )}

      <PeopleConfirmDialogs
        leave={leave}
        actions={actions}
        invitations={invitations}
        links={links}
      />
    </div>
  );
}
