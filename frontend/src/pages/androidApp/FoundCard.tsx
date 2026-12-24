import { useTranslation } from 'react-i18next';
import { Check, Server } from 'lucide-react';

export function FoundCard({ host, version }: { host: string; version: string }) {
  const { t } = useTranslation();
  return (
    <div className="mt-2 flex items-center gap-2.5 rounded-[var(--radius-control)] border border-[var(--border-subtle)] px-3 py-2.5 transition-[opacity,translate] duration-[var(--dur-pop)] ease-[var(--ease-out)] starting:opacity-0 starting:translate-y-1 motion-reduce:starting:translate-y-0">
      <span className="h-8 w-8 rounded-full inline-flex items-center justify-center shrink-0 bg-[var(--route-primary-soft)] text-[var(--route-ink)]">
        <Server className="h-4 w-4" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1" aria-hidden="true">
        <div className="text-sm font-semibold truncate">{host}</div>
        <div className="text-xs text-[var(--ink-muted)] tabular-nums">Wegmarkerl {version}</div>
      </div>
      <Check className="h-4 w-4 text-[var(--route-ink)]" aria-hidden="true" />
      <span className="sr-only">{t('androidApp.connect.found', { host, version })}</span>
    </div>
  );
}
