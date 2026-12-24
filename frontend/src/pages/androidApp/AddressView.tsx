import { useEffect, useRef, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { PageHeading } from '@/components/androidApp/PageHeading';
import { Alert, Button, Input, Label } from '@/components/ui';
import { androidApp, type AppState } from '@/lib/androidApp';
import { CHECK_ERROR_KEYS } from './serverCheck';
import { FoundCard } from './FoundCard';
import { useReturnToPlace } from './places';
import { useAddressCheck } from './useAddressCheck';

const REFOCUS_FIELD = new Set(['notReachable', 'notWegmarkerl', 'certificateNotTrusted', 'notEncrypted']);

export function AddressView({ state, initialAddress }: { state: AppState; initialAddress: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const returnToPlace = useReturnToPlace(state);
  const { address, phase, change, check, useHttps } = useAddressCheck(initialAddress);
  const field = useRef<HTMLInputElement>(null);
  const submit = useRef<HTMLButtonElement>(null);
  const checking = phase.kind === 'checking';

  useEffect(() => {
    if (phase.kind === 'found') submit.current?.focus();
    if (phase.kind === 'error' && REFOCUS_FIELD.has(phase.outcome)) {
      field.current?.focus();
      if (phase.outcome === 'notReachable') field.current?.select();
    }
  }, [phase]);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (phase.kind === 'found') androidApp.openServer(phase.origin).catch(console.error);
    else if (!checking) void check(address);
  };

  const cancel = () => (location.key === 'default' ? returnToPlace() : navigate(-1));

  return (
    <>
      <PageHeading title={t('androidApp.connect.title')}>{t('androidApp.connect.subtitle')}</PageHeading>
      <form className="mt-5 space-y-4" onSubmit={onSubmit} noValidate>
        <div className="space-y-1">
          <Label htmlFor="server-address">{t('androidApp.connect.addressLabel')}</Label>
          {/* Not `errorMessage`: it wraps the field only while there is an error, which remounts it and drops the focus. */}
          <Input
            ref={field}
            id="server-address"
            name="server-address"
            type="text"
            inputMode="url"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            autoComplete="url"
            enterKeyHint="go"
            placeholder="wegmarkerl.example.com"
            className="coarse:h-11"
            autoFocus
            readOnly={checking}
            invalid={phase.kind === 'error'}
            aria-describedby={
              phase.kind === 'idle' ? 'server-address-hint' : phase.kind === 'error' ? 'server-address-error' : undefined
            }
            value={address}
            onChange={(event) => change(event.target.value)}
          />
          {phase.kind === 'idle' && (
            <p id="server-address-hint" className="text-xs text-[var(--ink-muted)]">
              {t('androidApp.connect.addressHint')}
            </p>
          )}
          {phase.kind === 'error' && (
            <p id="server-address-error" role="alert" className="text-xs text-[var(--danger-ink)]">
              {t(CHECK_ERROR_KEYS[phase.outcome], { host: phase.host })}
            </p>
          )}
          {phase.kind === 'error' && phase.outcome === 'notEncrypted' && (
            <Button variant="secondary" size="sm" className="coarse:h-11 mt-2" onClick={() => useHttps(phase.host)}>
              {t('androidApp.connect.useHttps')}
            </Button>
          )}
          <div role="status">
            {checking && (
              <p className="text-xs font-medium text-[var(--ink-secondary)] atlas-text-shimmer">
                {t('androidApp.connect.checking', { host: phase.host })}
              </p>
            )}
            {phase.kind === 'found' && <FoundCard host={phase.host} version={phase.version} />}
          </div>
          {phase.kind === 'found' && !phase.encrypted && (
            <Alert
              tone="warning"
              className="mt-3"
              title={t('androidApp.connect.httpNoteTitle')}
              description={t('androidApp.connect.httpNoteText')}
            />
          )}
        </div>
        <Button ref={submit} type="submit" variant="primary" size="lg" className="w-full" loading={checking}>
          {t(phase.kind === 'found' ? 'androidApp.connect.continue' : 'androidApp.connect.submit')}
        </Button>
      </form>
      <Button variant="ghost" size="lg" className="w-full mt-2" onClick={cancel}>
        {t('app.cancel')}
      </Button>
    </>
  );
}
