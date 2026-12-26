import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';

export function OrDivider({ className }: { className?: string }) {
  const { t } = useTranslation();
  return (
    <div className={cn('relative text-center', className)}>
      <div className="absolute inset-0 flex items-center">
        <div className="w-full border-t border-[var(--border-subtle)]" />
      </div>
      <span className="relative px-2.5 text-xs text-[var(--ink-muted)] bg-[var(--surface)]">{t('auth.orContinueWith')}</span>
    </div>
  );
}
