import type { ReactNode } from 'react';

interface Props {
  icon: ReactNode;
  title: string;
  children: ReactNode;
  actions?: ReactNode;
}

export function AppBanner({ icon, title, children, actions }: Props) {
  return (
    <div
      role="status"
      aria-live="polite"
      style={{ bottom: 'calc(var(--chrome-bottom, 0px) + 12px + var(--safe-bottom))' }}
      className="fixed inset-x-3 sm:inset-x-auto sm:start-4 z-[95] w-auto sm:w-full max-w-[380px] mx-auto sm:mx-0 atlas-popover px-3.5 py-2.5 flex items-center gap-3 text-sm"
    >
      {icon}
      <div className="min-w-0 flex-1">
        <div className="font-semibold text-[var(--ink-primary)] leading-snug">{title}</div>
        {children}
      </div>
      {actions}
    </div>
  );
}
