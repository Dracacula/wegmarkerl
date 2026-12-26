import { X } from 'lucide-react';

export function BannerDismiss({ label, onDismiss }: { label: string; onDismiss: () => void }) {
  return (
    <button
      type="button"
      onClick={onDismiss}
      aria-label={label}
      className="relative h-9 w-9 -ms-2 -me-1.5 inline-flex items-center justify-center rounded-[var(--radius-control)] text-[var(--ink-muted)] atlas-interactive cursor-pointer shrink-0 after:absolute after:-inset-1"
    >
      <X className="h-3.5 w-3.5" aria-hidden="true" />
    </button>
  );
}
