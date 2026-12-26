import type { ReactNode } from 'react';
import { WifiOff } from 'lucide-react';

export function OfflineHint({ title, text }: { title: string; text: string }) {
  return (
    <div role="status" className="flex items-start gap-2.5 p-3">
      <WifiOff className="h-4 w-4 mt-0.5 shrink-0 text-[var(--ink-muted)]" aria-hidden="true" />
      <div className="min-w-0">
        <p className="text-sm font-semibold text-[var(--ink-primary)]">{title}</p>
        <p className="text-xs text-[var(--ink-muted)] mt-0.5">{text}</p>
      </div>
    </div>
  );
}

export function OfflineLine({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-[var(--ink-muted)]">
      <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </span>
  );
}

export function MapOfflinePill({ belowSearch, children }: { belowSearch: boolean; children: ReactNode }) {
  return (
    <div
      role="status"
      className={`absolute ${belowSearch ? 'top-16' : 'top-3'} left-1/2 -translate-x-1/2 translate-y-[var(--map-top,0px)] z-10 atlas-popover rounded-[var(--radius-pill)] min-h-8 px-3 py-1.5 inline-flex items-center gap-1.5 text-xs text-[var(--ink-secondary)] whitespace-nowrap pointer-events-none`}
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </div>
  );
}
