import { getInitials } from '@/lib/formatters';

export function AccountHeader({ user }: { user: { displayName: string; email: string } }) {
  return (
    <div className="px-2.5 py-2 flex items-center gap-2.5 min-w-0">
      <span className="h-8 w-8 rounded-full bg-[var(--route-primary-soft)] text-[var(--route-ink)] text-xs font-semibold inline-flex items-center justify-center shrink-0">
        {getInitials(user.displayName)}
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold text-[var(--ink-primary)] truncate">{user.displayName}</div>
        <div className="text-xs text-[var(--ink-muted)] truncate">{user.email}</div>
      </div>
    </div>
  );
}
