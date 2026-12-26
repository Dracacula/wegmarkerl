import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeading } from '@/components/androidApp/PageHeading';
import { Alert, Button } from '@/components/ui';
import { androidApp } from '@/lib/androidApp';
import { CopyRows } from './CopyRows';
import { isRemaining, type CopyRow, type RunEnd } from './copyRun';

export function CopyResult({
  rows,
  end,
  host,
  serverOrigin,
  onContinue,
  onBack,
}: {
  rows: CopyRow[];
  end: RunEnd;
  host: string;
  serverOrigin: string | null;
  onContinue: () => void;
  onBack: () => void;
}) {
  const { t } = useTranslation();
  const primary = useRef<HTMLButtonElement>(null);
  const done = rows.filter((row) => row.status === 'done').length;
  const allCopied = done === rows.length;
  const tooLarge = rows.filter((row) => row.status === 'tooLarge');
  const refused = rows.filter((row) => row.status === 'refused');
  const signedOut = !allCopied && end === 'signedOut';
  const canContinue = !signedOut && rows.some(isRemaining);

  useEffect(() => {
    primary.current?.focus();
  }, []);

  const action = signedOut
    ? { label: 'signInAgain', run: () => void (serverOrigin && androidApp.openServer(serverOrigin).catch(console.error)) }
    : canContinue
      ? { label: 'continue', run: onContinue }
      : { label: 'done', run: onBack };

  return (
    <>
      <PageHeading
        title={
          allCopied
            ? t('androidApp.copy.doneTitle', { count: done })
            : t('androidApp.copy.failedTitle', { done, count: rows.length })
        }
      >
        {allCopied
          ? t('androidApp.copy.doneText', { host })
          : end === 'stopped' && t('androidApp.copy.failedHint')}
      </PageHeading>
      {end === 'notReachable' && (
        <Alert tone="danger" className="mt-3" title={t('androidApp.copy.lostTitle')} description={t('androidApp.copy.lostText')} />
      )}
      {end === 'signedOut' && (
        <Alert
          tone="danger"
          className="mt-3"
          title={t('androidApp.copy.signedOutTitle')}
          description={t('androidApp.copy.signedOutText')}
        />
      )}
      {tooLarge.length > 0 && (
        <Alert
          tone="danger"
          className="mt-3"
          title={t('androidApp.copy.tooLargeTitle', { count: tooLarge.length, title: tooLarge[0].title })}
          description={t('androidApp.copy.tooLargeText', { count: tooLarge.length })}
        />
      )}
      {refused.length > 0 && (
        <Alert
          tone="danger"
          className="mt-3"
          title={t('androidApp.copy.refusedTitle', { count: refused.length, title: refused[0].title })}
          description={t('androidApp.copy.refusedText', { count: refused.length })}
        />
      )}
      <CopyRows rows={rows} />
      <Button ref={primary} variant="primary" size="lg" className="w-full mt-5" onClick={action.run}>
        {t(`androidApp.copy.${action.label}`)}
      </Button>
      {canContinue && (
        <Button variant="ghost" size="lg" className="w-full mt-2" onClick={onBack}>
          {t('androidApp.back')}
        </Button>
      )}
    </>
  );
}
