import type { Blocker } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Button, Dialog } from '@/components/ui';
import { WithoutBackLayers } from '@/lib/backLayers';

export function UnsavedDialog({ blocker }: { blocker: Blocker }) {
  const { t } = useTranslation();
  return (
    <WithoutBackLayers>
      <Dialog
        open={blocker.state === 'blocked'}
        onOpenChange={(open) => !open && blocker.state === 'blocked' && blocker.reset()}
        title={t('book.guard.title')}
        description={t('book.guard.body')}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => blocker.state === 'blocked' && blocker.reset()}>
              {t('book.guard.stay')}
            </Button>
            <Button variant="danger" onClick={() => blocker.state === 'blocked' && blocker.proceed()}>
              {t('book.guard.leave')}
            </Button>
          </>
        }
      >
        {null}
      </Dialog>
    </WithoutBackLayers>
  );
}
