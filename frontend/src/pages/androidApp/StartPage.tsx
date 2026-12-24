import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { Smartphone, WifiOff } from 'lucide-react';
import { PageHeading } from '@/components/androidApp/PageHeading';
import { AuthLayout } from '@/components/layout/AuthLayout';
import { Button } from '@/components/ui';
import { androidApp } from '@/lib/androidApp';
import { useShowDeviceTrips } from './places';

const FACTS = [
  { Icon: Smartphone, key: 'androidApp.start.factLocal' },
  { Icon: WifiOff, key: 'androidApp.start.factOnline' },
];

export function StartPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const showDeviceTrips = useShowDeviceTrips();
  const [switching, setSwitching] = useState(false);

  const start = async () => {
    setSwitching(true);
    try {
      await androidApp.usePhone();
      await showDeviceTrips();
    } catch (error) {
      console.error(error);
      setSwitching(false);
    }
  };

  return (
    <AuthLayout
      mainClassName="[@media(orientation:landscape)_and_(max-height:480px)]:justify-start [@media(orientation:landscape)_and_(max-height:480px)]:items-center [@media(orientation:landscape)_and_(max-height:480px)]:px-6 [@media(orientation:landscape)_and_(max-height:480px)]:py-3"
      boxClassName="[@media(orientation:landscape)_and_(max-height:480px)]:max-w-[720px] [@media(orientation:landscape)_and_(max-height:480px)]:p-6 [@media(orientation:landscape)_and_(max-height:480px)]:grid [@media(orientation:landscape)_and_(max-height:480px)]:grid-cols-2 [@media(orientation:landscape)_and_(max-height:480px)]:gap-x-8 [@media(orientation:landscape)_and_(max-height:480px)]:items-start"
    >
      <div>
        <PageHeading title={t('androidApp.start.title')}>{t('androidApp.start.subtitle')}</PageHeading>
        <ul className="mt-5 space-y-2.5">
          {FACTS.map(({ Icon, key }) => (
            <li key={key} className="flex gap-3 text-sm text-[var(--ink-secondary)]">
              <Icon className="h-4 w-4 mt-0.5 shrink-0 text-[var(--route-ink)]" aria-hidden="true" />
              {t(key)}
            </li>
          ))}
        </ul>
      </div>
      <div>
        <Button
          variant="primary"
          size="lg"
          className="w-full mt-5 [@media(orientation:landscape)_and_(max-height:480px)]:mt-0"
          loading={switching}
          onClick={start}
        >
          {t('androidApp.start.useDevice')}
        </Button>
        <div className="relative my-5 [@media(orientation:landscape)_and_(max-height:480px)]:my-4 text-center">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-[var(--border-subtle)]" />
          </div>
          <span className="relative px-2.5 text-xs text-[var(--ink-muted)] bg-[var(--surface)]">
            {t('auth.orContinueWith')}
          </span>
        </div>
        <p className="text-[13px] text-[var(--ink-muted)]">{t('androidApp.start.serverText')}</p>
        <Button
          variant="secondary"
          size="lg"
          className="w-full mt-3"
          disabled={switching}
          onClick={() => navigate('/app/connect?view=address')}
        >
          {t('androidApp.start.connect')}
        </Button>
        <p className="text-xs text-[var(--ink-muted)] mt-4">{t('androidApp.start.changeLater')}</p>
      </div>
    </AuthLayout>
  );
}
