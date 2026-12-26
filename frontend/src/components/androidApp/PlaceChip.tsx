import { Server, Smartphone } from 'lucide-react';

export function PlaceChip({ place, active }: { place: 'device' | 'server'; active: boolean }) {
  const Icon = place === 'device' ? Smartphone : Server;
  return (
    <span
      className={`h-8 w-8 rounded-full inline-flex items-center justify-center shrink-0 ${
        active ? 'bg-[var(--route-primary-soft)] text-[var(--route-ink)]' : 'bg-[var(--surface-inset)] text-[var(--ink-secondary)]'
      }`}
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
    </span>
  );
}
