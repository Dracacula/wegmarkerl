import { useTranslation } from 'react-i18next';
import { AlertCircle, Check, Loader2, type LucideIcon } from 'lucide-react';
import type { CopyRow, RowStatus } from './copyRun';

const LOOKS: Record<RowStatus, { key: string; color: string; Icon?: LucideIcon; spin?: boolean }> = {
  waiting: { key: 'rowWaiting', color: 'text-[var(--ink-muted)]' },
  copying: { key: 'rowCopying', color: 'text-[var(--ink-muted)]', Icon: Loader2, spin: true },
  done: { key: 'rowDone', color: 'text-[var(--route-ink)]', Icon: Check },
  failed: { key: 'rowFailed', color: 'text-[var(--ink-muted)]' },
  tooLarge: { key: 'rowTooLarge', color: 'text-[var(--danger-ink)]', Icon: AlertCircle },
  refused: { key: 'rowRefused', color: 'text-[var(--danger-ink)]', Icon: AlertCircle },
};

export function CopyRows({ rows }: { rows: CopyRow[] }) {
  const { t } = useTranslation();
  return (
    <ul className="mt-3">
      {rows.map(({ id, title, status }) => {
        const { key, color, Icon, spin } = LOOKS[status];
        return (
          <li key={id} className="min-h-11 flex items-center justify-between gap-3">
            <span className="min-w-0 truncate text-sm font-medium">{title}</span>
            <span className={`text-xs inline-flex items-center gap-1.5 shrink-0 ${color}`}>
              {Icon && <Icon className={`h-3.5 w-3.5 ${spin ? 'animate-spin' : ''}`} aria-hidden="true" />}
              {t(`androidApp.copy.${key}`)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
