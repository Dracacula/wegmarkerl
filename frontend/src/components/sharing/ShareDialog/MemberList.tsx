import { useTranslation } from 'react-i18next';
import { Trash2 } from 'lucide-react';
import type { MemberDto, TripRole } from '@/lib/types';
import { getInitials } from '@/lib/formatters';
import { Badge, IconButton, InsetPanel, Select } from '@/components/ui';
import { isSoleOwner, roleLabelKey, roleOptions } from './shareRules';
import type { useMemberActions } from './peopleSharing';

export function MemberList({
  members,
  isOwner,
  actions,
}: {
  members: MemberDto[];
  isOwner: boolean;
  actions: ReturnType<typeof useMemberActions>;
}) {
  const { t } = useTranslation();
  const { updateRoleMutation, removeMemberMutation, setPendingRemove } = actions;

  return (
    <div className="space-y-2">
      {members.map((m) => {
        const soleOwner = isSoleOwner(m, members);
        return (
          <InsetPanel
            key={m.userId}
            className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <span
                aria-hidden="true"
                className="h-8 w-8 rounded-full bg-[var(--route-primary-soft)] text-[var(--route-ink)] text-xs font-semibold inline-flex items-center justify-center shrink-0"
              >
                {getInitials(m.displayName || m.email)}
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium text-[var(--ink-primary)] truncate">
                  {m.displayName}
                </div>
                <div className="text-xs text-[var(--ink-muted)] truncate">{m.email}</div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {isOwner ? (
                <>
                  <Select
                    size="sm"
                    value={m.role}
                    onValueChange={(v) =>
                      updateRoleMutation.mutate({
                        userId: m.userId,
                        nextRole: v as TripRole,
                      })
                    }
                    disabled={soleOwner || updateRoleMutation.isPending}
                    ariaLabel={t('admin.role')}
                    className="w-28"
                    options={roleOptions(['Owner', 'Editor', 'Viewer'], t)}
                  />
                  <IconButton
                    variant="ghost"
                    className="text-[var(--danger-ink)]"
                    disabled={soleOwner || removeMemberMutation.isPending}
                    onClick={() => setPendingRemove(m)}
                    aria-label={t('app.delete')}
                    title={t('app.delete')}
                  >
                    <Trash2 className="h-4 w-4" />
                  </IconButton>
                </>
              ) : (
                <Badge tone="neutral">{t(roleLabelKey(m.role))}</Badge>
              )}
            </div>
          </InsetPanel>
        );
      })}
    </div>
  );
}
