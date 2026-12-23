import { LoaderCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Switch } from '@/components/ui';
import type { JournalTripDto } from '@/lib/types';
import type { ChapterMembership } from '../../state/useChapterMembership';
import { SUBTLE } from '../sharingStyles';
import { ActionButton, Actions, Box, Failure, type Size } from './parts';
import { PrivateNoteQuestion } from './PrivateNoteQuestion';
import { privateNoteIn, sharingOf } from './togetherModel';
import type { Step } from './useStep';

interface Props extends Size {
  trip: JournalTripDto;
  membership: ChapterMembership;
  step: Step;
  question: OwnerQuestion | null;
  ask(next: OwnerQuestion | null): void;
  aim(focusKey: string): void;
}

export type OwnerQuestion = { kind: 'off' } | { kind: 'note'; excerpt: string };

const AT = 'switch';

export function OwnerSwitch({ trip, membership, step, question, ask, aim, sheet }: Props) {
  const { t, i18n } = useTranslation();
  const { enabled, sharedWith } = sharingOf(trip);
  const { busy, pending } = step;
  const change = (key: string, next: boolean) => step.run(key, AT, () => membership.setSharing(trip.tripId, next));
  const turnOff = async () => {
    if (await change('off', false)) ask(null);
  };
  const turnOn = () => {
    const excerpt = privateNoteIn(membership.docOf(trip.tripId));
    if (excerpt) ask({ kind: 'note', excerpt });
    else void change('on', true);
  };
  const answer = async (key: string, sharePrivateNote: boolean) => {
    aim(key);
    if (await step.run(key, AT, () => membership.setSharing(trip.tripId, true, sharePrivateNote))) ask(null);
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
            if (next) turnOn();
            else ask({ kind: 'off' });
          }}
          className={`mt-0.5 data-[state=checked]:bg-[var(--book-green)] disabled:opacity-60 ${sheet ? "before:absolute before:-inset-x-1 before:-inset-y-3 before:content-['']" : ''}`}
        />
      </div>
      {question?.kind === 'note' && !enabled && (
        <div className="mt-3">
          <PrivateNoteQuestion excerpt={question.excerpt} step={step} onAnswer={(key, share) => void answer(key, share)} onCancel={() => ask(null)} sheet={sheet} />
        </div>
      )}
      {question?.kind === 'off' && enabled && (
        <div className="mt-3">
          <Box title={t('book.together.offTitle')} plain busy={busy}>
            <p className="m-0">
              {t('book.together.offBody', { count: sharedWith.length, names: new Intl.ListFormat(i18n.language, { type: 'conjunction' }).format(sharedWith) })}
            </p>
            <Actions>
              <ActionButton sheet={sheet} focusKey="off-yes" green disabled={busy} busyText={pending === 'off' && t('book.together.busy.off')} onClick={() => void turnOff()}>
                {t('book.together.offConfirm')}
              </ActionButton>
              <ActionButton sheet={sheet} focusKey="off-no" disabled={busy} onClick={() => ask(null)}>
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
