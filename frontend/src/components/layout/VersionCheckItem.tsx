import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { checkForPwaUpdate, type PwaCheckResult } from '@/lib/pwaUpdate';

const MIN_SPINNER_MS = 450;
export const FOUND_CLOSE_MS = 900;
const RESULT_RESET_MS = 2400;

export type UpdateCheckState = 'idle' | 'checking' | PwaCheckResult;

export function useUpdateCheck(onUpdateFound: () => void) {
  const [state, setState] = useState<UpdateCheckState>('idle');
  const resetTimerRef = useRef<number | null>(null);

  const clearResetTimer = () => {
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
  };

  useEffect(() => clearResetTimer, []);

  const reset = () => {
    clearResetTimer();
    setState('idle');
  };

  const check = async () => {
    if (state === 'checking') return;
    clearResetTimer();
    setState('checking');
    const startedAt = Date.now();
    const result = await checkForPwaUpdate();
    const elapsed = Date.now() - startedAt;
    if (elapsed < MIN_SPINNER_MS) {
      await new Promise((resolve) => window.setTimeout(resolve, MIN_SPINNER_MS - elapsed));
    }
    setState(result);
    const found = result === 'update-found';
    resetTimerRef.current = window.setTimeout(
      () => {
        if (found) onUpdateFound();
        setState('idle');
      },
      found ? FOUND_CLOSE_MS : RESULT_RESET_MS
    );
  };

  return { state, check, reset };
}

const MUTED = 'text-[var(--ink-muted)]';

const VIEW: Record<UpdateCheckState, { labelKey: string; className: string; labelClassName?: string }> = {
  idle: { labelKey: 'app.version', className: MUTED },
  checking: { labelKey: 'app.checkingUpdate', className: MUTED, labelClassName: 'atlas-text-shimmer font-medium' },
  'update-found': { labelKey: 'app.updateAvailable', className: 'text-[var(--route-ink)] font-medium' },
  'up-to-date': { labelKey: 'app.upToDate', className: 'text-[var(--ink-secondary)]' },
  offline: { labelKey: 'app.updateOffline', className: MUTED },
  unavailable: { labelKey: 'app.updateUnavailable', className: MUTED },
};

export function VersionCheckItem({
  state,
  onCheck,
  version = __APP_VERSION__,
}: {
  state: UpdateCheckState;
  onCheck: () => Promise<void>;
  version?: string;
}) {
  const { t } = useTranslation();
  const { labelKey, className, labelClassName } = VIEW[state];
  const label = t(labelKey, { version });

  return (
    <button
      type="button"
      onClick={() => void onCheck()}
      disabled={state === 'checking'}
      title={t('app.checkForUpdates')}
      aria-live="polite"
      className={`w-full text-start px-2.5 py-1.5 coarse:py-2.5 rounded-[var(--radius-control)] text-[11px] tabular-nums atlas-interactive cursor-pointer disabled:cursor-default transition-colors ${className}`}
      data-testid="app-version"
    >
      {labelClassName ? <span className={labelClassName}>{label}</span> : label}
    </button>
  );
}
