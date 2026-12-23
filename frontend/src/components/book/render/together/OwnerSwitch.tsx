import { LoaderCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Switch } from '@/components/ui';
import type { JournalTripDto } from '@/lib/types';
import type { ChapterMembership } from '../../state/useChapterMembership';
import { SUBTLE } from '../sharingStyles';
import { ActionButton, Actions, Box, Failure, type Size } from './parts';
import { sharingOf } from './togetherModel';
import type { Step } from './useStep';

interface Props extends Size {
  trip: JournalTripDto;
  membership: ChapterMembership;
  step: Step;
  confirming: boolean;
  setConfirming(next: boolean): void;
}

const AT = 'switch';

export function OwnerSwitch({ trip, membership, step, confirming, setConfirming, sheet }: Props) {
  const { t, i18n } = useTranslation();
  const { enabled, sharedWith } = sharingOf(trip);
  const { busy, pending } = step;
  const change = (key: string, next: boolean) => step.run(key, AT, () => membership.setSharing(trip.tripId, next));
  const turnOff = async () => {
    if (await change('off', false)) setConfirming(false);
  };

  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <span className="min-w-0">
          <b id="together-switch-label" className="block text-[13px] font-semibold text-[var(--book-ink)]">
            {t('book.together.switch')}
          </b>
          <span className={SUBTLE}>{t('book.together.switchHint')}</span>
        </span>
        {pending === 'on' && <LoaderCircle aria-hidden="true" width={16} height={16} className="ml-auto mt-0.5 shrink-0 animate-spin text-[var(--book-ink-3)] motion-reduce:animate-none" />}
        <Switch
          data-testid="together-switch"
          data-focus="switch"
          aria-labelledby="together-switch-label"
          aria-busy={pending === 'on' || undefined}
          checked={enabled}
          disabled={busy}
          onCheckedChange={(next) => {
            step.clear();
            if (next) void change('on', true);
            else setConfirming(true);
          }}
          className={`mt-0.5 data-[state=checked]:bg-[var(--book-green)] disabled:opacity-60 ${sheet ? "before:absolute before:-inset-x-1 before:-inset-y-3 before:content-['']" : ''}`}
        />
      </div>
      {confirming && enabled && (
        <div className="mt-3">
          <Box title={t('book.together.offTitle')} plain busy={busy}>
            <p className="m-0">
              {t('book.together.offBody', { count: sharedWith.length, names: new Intl.ListFormat(i18n.language, { type: 'conjunction' }).format(sharedWith) })}
            </p>
            <Actions>
              <ActionButton sheet={sheet} focusKey="off-yes" green disabled={busy} busyText={pending === 'off' && t('book.together.busy.off')} onClick={() => void turnOff()}>
                {t('book.together.offConfirm')}
              </ActionButton>
              <ActionButton sheet={sheet} focusKey="off-no" disabled={busy} onClick={() => setConfirming(false)}>
                {t('book.together.offKeep')}
              </ActionButton>
            </Actions>
          </Box>
        </div>
      )}
      <Failure problem={step.problemAt(AT)} />
    </>
  );
}
