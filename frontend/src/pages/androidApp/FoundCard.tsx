import { useTranslation } from 'react-i18next';
import { Check } from 'lucide-react';
import { PlaceChip } from '@/components/androidApp/PlaceChip';

export function FoundCard({ host, version }: { host: string; version: string }) {
  const { t } = useTranslation();
  return (
    <div className="mt-2 flex items-center gap-2.5 rounded-[var(--radius-control)] border border-[var(--border-subtle)] px-3 py-2.5 transition-[opacity,translate] duration-[var(--dur-pop)] ease-[var(--ease-out)] starting:opacity-0 starting:translate-y-1 motion-reduce:starting:translate-y-0">
      <PlaceChip place="server" active />
      <div className="min-w-0 flex-1" aria-hidden="true">
        <div className="text-sm font-semibold truncate">{host}</div>
        <div className="text-xs text-[var(--ink-muted)] tabular-nums">Wegmarkerl {version}</div>
      </div>
      <Check className="h-4 w-4 text-[var(--route-ink)]" aria-hidden="true" />
      <span className="sr-only">{t('androidApp.connect.found', { host, version })}</span>
    </div>
  );
}
